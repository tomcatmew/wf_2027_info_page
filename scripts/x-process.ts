/**
 * Turn raw X harvest data (collected in a logged-in browser by scripts/x-browser/harvester.js)
 * into committed datasets:
 *   data/x-accounts.json  exhibitor id → matched X account (confidence + evidence)
 *   data/x-artists.json   exhibitor id → artists sold at its table (consignment, shared table, credited prototypes)
 *   data/x-posts.json     exhibitor id → WF2027-related posts (text, photos, prices, quantities), its artists' included,
 *                         and candidates the check in x-extract.ts has yet to judge (lib/relevance.ts)
 * and record UPDATED events for posts that are new since the previous run. Accounts that crowded others out of a
 * search are noted in data/x-busy.json; x-plan.ts searches them alone.
 *
 * What was searched when goes into data/x-scan.json, so that x-plan.ts asks X for each post only once (lib/pace.ts).
 *
 *   npx tsx scripts/x-process.ts [rawDir]      (default: ./x-raw)
 */
import fs from "node:fs";
import path from "node:path";
import { ARTISTS_FILE, type AutoArtist, eventOf, eventRank, findArtists, loadAutoArtists, trustedAutoArtists } from "./lib/artists";
import { fromHandles, HISTORY_SINCE, isCrowded, loadBusy, noteBusy, type SearchRecord } from "./lib/busy";
import { matchKey, nameSimilarity } from "./lib/normalize";
import { byWorth, dropRejected, isRejected, isShown, loadChecks, MAX_POSTS, namesWf } from "./lib/relevance";
import { loadScanState, noteRun, SCAN_STATE_FILE } from "./lib/pace";
import { artistHandlesOf, curatedHandles, files, loadExhibitors, readJson, ROOT, writeJson, DATA_DIR, xHandlesOf } from "./lib/store";
import type { ArtistKind, CuratedInfo, ExhibitorRecord, UpdateEvent } from "../src/lib/types";

const RAW = path.resolve(process.argv[2] ?? path.join(ROOT, "x-raw"));
const ACCOUNTS_FILE = path.join(DATA_DIR, "x-accounts.json");
const POSTS_FILE = path.join(DATA_DIR, "x-posts.json");
/** X-derived UPDATED events, kept apart from exhibitors.json (owned by the official-data scanner). */
const UPDATES_FILE = path.join(DATA_DIR, "x-updates.json");
/** Posts older than this are not about WF2027 Winter. */
const SINCE = Date.parse("2026-10-01T00:00:00+09:00");
/** Artist finds may come from a dealer's earlier lineups (WF2026 Winter on), labelled with their show. */
const ARTIST_SINCE = Date.parse("2025-08-10T00:00:00+09:00");
/** Posts per exhibitor that wait for the check, on top of the MAX_POSTS judged ones… */
const MAX_WAITING = 24;
/** …of which so many may name neither WF nor a term used there: hardly any of these turn out to be about WF2027. */
const MAX_WAITING_UNNAMED = 6;
/** …and only recent ones: a history search would bring in months of shop news. */
const UNNAMED_DAYS = 14;

interface RawUser {
  id?: string;
  handle: string;
  name: string;
  bio?: string;
  avatar?: string;
  followers?: number;
}
interface RawTweet {
  id: string;
  user: RawUser | null;
  text: string;
  createdAt: string;
  media: { type: string; url: string; w?: number; h?: number }[];
  rt?: boolean;
  reply?: string | null;
  sensitive?: boolean;
  likes?: number;
  rts?: number;
  views?: string;
  quoted?: { id: string; handle?: string; text: string; media?: { url: string }[] };
}
interface TypeaheadRec {
  id: string;
  q: string;
  ok: boolean;
  users: { h: string; n: string; id: string; v?: boolean; img?: string }[];
}

export interface XAccountMatch {
  handle: string;
  name: string;
  avatar?: string;
  userId?: string;
  confidence: "high" | "medium";
  source: "typeahead" | "post" | "both" | "manual";
  score: number;
  evidence?: string;
  matchedAt: string;
  /** Posts since October 2026 have been searched for this account (full history backfill done). */
  backfilled?: boolean;
  /** Something ties the account to the figure scene: a Japanese or WF-marked display name, or posts found by
   *  the keyword searches. Unconfirmed (medium) matches are only shown on the site when this is set. */
  context?: boolean;
}

export interface XPostRecord {
  id: string;
  handle: string;
  url: string;
  createdAt: string;
  text: string;
  media: string[];
  kind: "sale" | "license" | "announce" | "other";
  prices?: string[];
  qty?: string[];
  likes?: number;
  views?: number;
  sensitive?: boolean;
  /** first seen by our harvester */
  seenAt: string;
}

// ---------- helpers ----------
/** A reply to someone else. A reply to oneself continues the author's own thread and counts as a post. */
const replyToOther = (t: RawTweet) => !!t.reply && t.reply.toLowerCase() !== t.user?.handle.toLowerCase();
/** The @addressees X puts at the start of a reply. */
const LEADING_MENTIONS = /^(?:\s*@[A-Za-z0-9_]{1,15})+\s*/;
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function readJsonl<T>(file: string): T[] {
  if (!fs.existsSync(file)) return [];
  const out: T[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line);
      if (Array.isArray(v)) out.push(...v);
      else out.push(v);
    } catch {
      /* partial line */
    }
  }
  return out;
}

const WF_MARK = /WF|ワンフェス|ワンダーフェス|wonfes|\d{1,2}-\d{1,2}-\d{2}|卓番|両日|日曜/i;
export const WF_POST = /ワンフェス|ワンダーフェスティバル|wonder\s*festival|wonfes|#?WF\s*2027|WF27|#WF2027W|WF2027冬|冬ワンフェス|ワンフェス冬|当日版権|卓番|お品書き|おしながき/i;
const SALE = /[¥￥]\s?\d|\d[\d,，]*\s?円|頒布|販売|新作|予約|限定|完成品|ガレージキット|レジンキット|キット|ソフビ|お品書き|おしながき|価格|値段|税込/;
const LICENSE = /版権(?:許諾|申請|元)|当日版権|許諾/;
/** Names Wonder Festival itself (卓番 / お品書き / 当日版権 alone are used at other shows too). */
const WF_NAMED = /ワンフェス|ワンダーフェス|wonder\s*festival|wonfes|(?<![a-z])WF\s?20\d\d|WF2[67]|#WF|WF[冬夏]|[冬夏]WF/i;
/** Other conventions: a post about them (without mentioning WF) is not about WF2027. */
const OTHER_EVENT = /コミケ|コミックマーケット|C1\d\d|トレフェス|トレジャーフェスタ|TFO|デザフェス|デザインフェスタ|となモ|コミティア|スーフェス|スーパーフェスティバル|ホビラン|ホビーラウンド|AKガーデン|AKG|キャラホビ|ホビコン|ホビーコン|博麗|例大祭|即売会|オンリー|ゲムマ|ゲームマーケット|イベント限定|通販開始|BOOTH/i;
const ANNOUNCE = /出展|当選|参加|卓番|ブース|ディーラー/;

/** Strip decorations such as 【WF2026SH W1-H6-06】 or "@WF冬 5-12-08" from an X display name. */
export function cleanDisplayName(n: string): string {
  return n
    .normalize("NFKC")
    .replace(/[【\[［(（「『〈《][^】\]］)）」』〉》]{0,40}[】\]］)）」』〉》]/g, " ")
    .replace(/[@＠].*$/, " ")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function asciiKey(s: string) {
  return s.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
}
const isAscii = (s: string) => /^[\x00-\x7f]+$/.test(s.normalize("NFKC"));
const hasJa = (s: string) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(s);
const spaced = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Does `hay` contain the exhibitor name? Latin names must match on word boundaries. */
export function containsName(hay: string, name: string): boolean {
  const n = spaced(name);
  if (!n) return false;
  if (isAscii(name)) return n.length >= 3 && ` ${spaced(hay)} `.includes(` ${n} `);
  const nk = matchKey(name);
  return nk.length >= 3 && matchKey(hay).includes(nk);
}

/** Score how well an X account matches an exhibitor name (0..~1.1). */
export function scoreCandidate(dealer: string, u: { h: string; n: string }, rank = 9): number {
  const key = matchKey(dealer);
  if (!key) return 0;
  const clean = cleanDisplayName(u.n);
  // Same name ignoring spaces/punctuation ("EnteiRyu" vs "Entei Ryu").
  const exact = matchKey(clean) === key || matchKey(u.n) === key;
  // X's own top suggestion with exactly this (distinctive) name is a strong signal.
  const topExact = exact && rank === 0 && key.length >= 8;
  // A short display name that is only a fragment of a longer exhibitor name ("28" in "モンスターメーカー 28",
  // "SP" in "あみあみホビーキャンプ SP") says nothing about whose account it is.
  const ck = matchKey(clean);
  const fragment = !exact && ck.length > 0 && ck !== key && key.includes(ck) && (ck.length <= 4 || ck.length / key.length < 0.3);
  const sim = fragment ? 0.5 : Math.max(nameSimilarity(dealer, clean), nameSimilarity(dealer, u.n) * 0.9);
  const contains = containsName(u.n, dealer);
  const ascii = isAscii(dealer);
  const ak = asciiKey(dealer);
  const hk = asciiKey(u.h);
  const handleHit = ascii && ak.length >= 4 && (hk === ak || hk.startsWith(ak) || (hk.length >= 6 && ak.startsWith(hk)));
  let score = Math.max(sim, contains || exact ? (key.length >= 6 ? 0.95 : 0.9) : 0, handleHit ? 0.88 : 0, topExact ? 0.97 : 0);
  const wf = WF_MARK.test(u.n);
  if (wf) score += 0.12;
  // Generic Latin names collide with unrelated accounts: require Japanese or WF context,
  // and a name/handle match rather than mere similarity (e.g. "Association Awake").
  if (ascii && !wf && !hasJa(u.n) && !topExact) score -= 0.1;
  if (ascii && !contains && !exact && !handleHit) score = Math.min(score, 0.8);
  if (ascii && key.length <= 3 && !wf && !hasJa(u.n)) score = 0;
  // Very short names need an exact match.
  if (key.length <= 3 && matchKey(clean) !== key && hk !== ak) score *= 0.5;
  return score;
}

export function extractPrices(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.normalize("NFKC").matchAll(/(?:[¥￥]\s?([\d,，]{3,8})|([\d,，]{3,8})\s?円)/g)) {
    const n = Number((m[1] ?? m[2]).replace(/[,，]/g, ""));
    if (n >= 100 && n <= 2_000_000) out.add(`¥${n.toLocaleString("en-US")}`);
  }
  return [...out].slice(0, 6);
}

export function extractQuantities(text: string): string[] {
  const out = new Set<string>();
  const t = text.normalize("NFKC");
  for (const m of t.matchAll(/(?:限定|頒布数|販売数|数量|個数|先着)\s*[:：]?\s*(\d{1,5})\s*(個|体|点|セット|部|枚|名|組|口)?/g)) out.add(`${m[1]}${m[2] ?? ""}`);
  for (const m of t.matchAll(/(\d{1,5})\s*(個|体|点|セット|部|枚|組)\s*(?:限定|のみ|程度|ほど|予定|用意)/g)) out.add(`${m[1]}${m[2]}`);
  return [...out].slice(0, 4);
}

function classify(text: string, hasMedia: boolean): XPostRecord["kind"] {
  if (SALE.test(text) && (hasMedia || /[¥￥]\s?\d|\d\s?円/.test(text))) return "sale";
  if (LICENSE.test(text)) return "license";
  if (ANNOUNCE.test(text)) return "announce";
  return "other";
}

function toRecord(t: RawTweet, nowIso: string): XPostRecord {
  // A thread post that answers someone starts with their @handle: not part of what the author says.
  const text = t.reply ? decode(t.text).replace(LEADING_MENTIONS, "") : decode(t.text);
  const media = t.media.filter((m) => m.type === "photo" || m.type === "video" || m.type === "animated_gif").map((m) => m.url);
  const qMedia = (t.quoted?.media ?? []).map((m) => m.url);
  const allMedia = media.length ? media : qMedia;
  return {
    id: t.id,
    handle: t.user!.handle,
    url: `https://x.com/${t.user!.handle}/status/${t.id}`,
    createdAt: new Date(t.createdAt).toISOString(),
    text,
    media: allMedia.slice(0, 4),
    kind: classify(text, allMedia.length > 0),
    prices: extractPrices(text).length ? extractPrices(text) : undefined,
    qty: extractQuantities(text).length ? extractQuantities(text) : undefined,
    likes: t.likes || undefined,
    views: t.views ? Number(t.views) || undefined : undefined,
    sensitive: t.sensitive || undefined,
    seenAt: nowIso,
  };
}

/**
 * Posts of the last three days that the scan's other runs found. A visit reads only what is new, but matching an
 * account or an artist takes the posts around it too: they are read again from disk, not from X.
 */
function recentPosts(raw: string): RawTweet[] {
  const root = path.join(ROOT, "x-raw");
  const DATED = /^\d{4}-\d\d-\d\d(?!\d)/;
  const day = path.dirname(raw) === root && path.basename(raw).match(DATED)?.[0];
  if (!day) return []; // a run made by hand stands alone
  const from = Date.parse(day) - 3 * 86_400_000;
  return fs
    .readdirSync(root)
    .filter((d) => d !== path.basename(raw) && DATED.test(d) && Date.parse(d.slice(0, 10)) >= from && d.slice(0, 10) <= day)
    .flatMap((d) => readJsonl<{ tweets?: RawTweet[] }>(path.join(root, d, "search.jsonl")))
    .flatMap((p) => p.tweets ?? [])
    .filter((t) => Date.parse(t.createdAt) >= from);
}

// ---------- main ----------
function main() {
  const nowIso = new Date().toISOString();
  const exhibitors = loadExhibitors().filter((e) => !e.withdrawn);
  const xUpdates = readJson<Record<string, UpdateEvent[]>>(UPDATES_FILE, {});
  const byId = new Map(exhibitors.map((e) => [e.id, e]));
  const accounts = readJson<Record<string, XAccountMatch>>(ACCOUNTS_FILE, {});
  const postsById = readJson<Record<string, XPostRecord[]>>(POSTS_FILE, {});
  const curated = readJson<Record<string, CuratedInfo>>(files.curated, {});

  const typeahead = readJsonl<TypeaheadRec>(path.join(RAW, "typeahead.jsonl"));
  const pages = readJsonl<{ tag: string; query: string; tweets: RawTweet[] }>(path.join(RAW, "search.jsonl"));
  const tweets = new Map<string, RawTweet>();
  const earlier = recentPosts(RAW);
  for (const t of [...earlier, ...pages.flatMap((p) => p.tweets ?? [])]) if (t?.user?.handle && !t.rt) tweets.set(t.id, t);
  console.log(`raw: ${typeahead.length} typeahead records, ${tweets.size} unique posts from ${pages.length} pages, with those of the last three days`);

  // 1) Candidates from typeahead.
  // Accounts that posted about WF2027 (in any harvested search) get a boost.
  const wfAuthors = new Set(
    [...tweets.values()].filter((t) => Date.parse(t.createdAt) >= SINCE && WF_POST.test(t.text)).map((t) => t.user!.handle.toLowerCase()),
  );
  const best = new Map<string, { handle: string; name: string; avatar?: string; userId?: string; score: number }>();
  for (const r of typeahead) {
    const e = byId.get(r.id);
    if (!e) continue;
    const scored = r.users
      .map((u, rank) => ({ u, s: scoreCandidate(e.name, u, rank) + (wfAuthors.has(u.h.toLowerCase()) ? 0.1 : 0) }))
      .sort((a, b) => b.s - a.s);
    const top = scored[0];
    if (top && top.s >= 0.82) best.set(e.id, { handle: top.u.h, name: top.u.n, avatar: top.u.img, userId: top.u.id, score: top.s });
  }

  // 2) Evidence from WF posts: the author's name or post text names the exhibitor.
  const wfPosts = [...tweets.values()].filter((t) => Date.parse(t.createdAt) >= SINCE && WF_POST.test(`${t.text} ${t.user?.name ?? ""}`));
  // Only the author's own display name counts as evidence: a dealer name inside a post's text is
  // often a licensor, a friend's booth or a shared table, not the author.
  const keyed = exhibitors.map((e) => ({ e, key: matchKey(e.name) })).filter((x) => x.key.length >= 3);
  const postEvidence = new Map<string, { handle: string; name: string; avatar?: string; userId?: string; url: string; inName: boolean; exact: boolean }>();
  // An artist sold at a table often names it in their display name ("CS3@左手工房"): that is not the dealer's account.
  const artistsBefore = loadAutoArtists();
  const artistTables = new Map<string, Set<string>>(); // artist handle (lowercase) → exhibitor ids
  const addArtist = (h: string, id: string) => artistTables.set(h.toLowerCase(), (artistTables.get(h.toLowerCase()) ?? new Set()).add(id));
  for (const [id, c] of Object.entries(curated)) for (const h of artistHandlesOf(c)) addArtist(h, id);
  for (const [id, list] of Object.entries(artistsBefore)) for (const a of list) if (a.judged !== "no") addArtist(a.handle, id);
  const seenAuthors = new Set<string>();
  for (const t of wfPosts) {
    const u = t.user!;
    if (seenAuthors.has(u.handle)) continue;
    seenAuthors.add(u.handle);
    for (const { e, key } of keyed) {
      if (key.length <= 4 && matchKey(cleanDisplayName(u.name)) !== key) continue;
      if (!containsName(u.name, e.name) || artistTables.get(u.handle.toLowerCase())?.has(e.id)) continue;
      const exact = matchKey(cleanDisplayName(u.name)) === key;
      const had = postEvidence.get(e.id);
      if (!had || (exact && !had.exact))
        postEvidence.set(e.id, { handle: u.handle, name: u.name, avatar: u.avatar, userId: u.id, url: `https://x.com/${u.handle}/status/${t.id}`, inName: true, exact });
    }
  }

  const postsByHandle = new Map<string, RawTweet[]>();
  for (const t of tweets.values()) {
    if (Date.parse(t.createdAt) < SINCE) continue;
    const h = t.user!.handle.toLowerCase();
    postsByHandle.set(h, [...(postsByHandle.get(h) ?? []), t]);
  }
  const postsByHandleEarly = (h: string) => postsByHandle.get(h.toLowerCase()) ?? [];

  // 3) Combine.
  // Exhibitors whose suggestions were looked up in this raw data (a suggestion-only match they no longer support is dropped).
  const looked = new Set(typeahead.filter((r) => r.ok && r.users?.length).map((r) => r.id));
  let added = 0;
  let dropped = 0;
  for (const e of exhibitors) {
    if (accounts[e.id]?.source === "manual") continue;
    const ta = best.get(e.id);
    const pe = postEvidence.get(e.id);
    let m: XAccountMatch | null = null;
    if (ta && pe && ta.handle.toLowerCase() === pe.handle.toLowerCase())
      m = { handle: ta.handle, name: ta.name, avatar: pe.avatar ?? ta.avatar, userId: ta.userId, confidence: "high", source: "both", score: ta.score, evidence: pe.url, matchedAt: nowIso };
    // Of two accounts with the dealer's name, the one that posts about WF is the dealer's (ユキシロ, albERich).
    else if (ta && ta.score >= 0.95 && !(pe?.exact && !wfAuthors.has(ta.handle.toLowerCase())))
      m = { handle: ta.handle, name: ta.name, avatar: ta.avatar, userId: ta.userId, confidence: "high", source: "typeahead", score: ta.score, matchedAt: nowIso };
    else if (pe && pe.inName)
      m = { handle: pe.handle, name: pe.name, avatar: pe.avatar, userId: pe.userId, confidence: "high", source: "post", score: 0.95, evidence: pe.url, matchedAt: nowIso };
    else if (ta)
      m = { handle: ta.handle, name: ta.name, avatar: ta.avatar, userId: ta.userId, confidence: "medium", source: "typeahead", score: ta.score, matchedAt: nowIso };
    const prev = accounts[e.id];
    if (!m) {
      if (prev && prev.confidence === "medium" && prev.source === "typeahead" && looked.has(e.id)) {
        delete accounts[e.id];
        dropped++;
      }
      continue;
    }
    // Keep an earlier high-confidence match unless the new one is also high-confidence.
    if (prev && prev.confidence === "high" && m.confidence !== "high") continue;
    // An account whose WF post showed it to be the dealer's stays: neither a namesake nor a second account of the
    // circle that happened to post this time replaces it.
    if (prev && (prev.source === "post" || prev.source === "both") && prev.handle.toLowerCase() !== m.handle.toLowerCase()) continue;
    if (!prev || prev.handle.toLowerCase() !== m.handle.toLowerCase() || prev.confidence !== m.confidence) added++;
    const same = prev && prev.handle === m.handle;
    accounts[e.id] = { ...m, matchedAt: same ? prev.matchedAt : nowIso, ...(same && prev.backfilled ? { backfilled: true } : {}), ...(same && prev.context ? { context: true } : {}) };
  }

  // Generic Latin names ("Robin", "HEADLONG") often match someone unrelated: note what ties each account to the scene.
  const authors = new Set([...tweets.values()].map((t) => t.user!.handle.toLowerCase()));
  for (const a of Object.values(accounts))
    if (hasJa(a.name) || WF_MARK.test(a.name) || authors.has(a.handle.toLowerCase())) a.context = true;

  // Mark accounts whose full history (since October) was searched in this raw data. Searches the harvester
  // had to cut short (background tab, rate limits: searches.jsonl) do not count, nor do shared searches that busy
  // accounts filled up; the next run repeats them.
  const searchLog = readJsonl<SearchRecord & { at?: number }>(path.join(RAW, "searches.jsonl"));
  const completed = new Set(searchLog.filter((r) => !r.stalled && !isCrowded(r)).map((r) => r.query));
  const cutShort = new Set(searchLog.filter((r) => !completed.has(r.query)).map((r) => r.query));
  const backfilledHandles = new Set<string>();
  for (const p of pages) {
    if (!p.query?.includes(`since:${HISTORY_SINCE}`) || cutShort.has(p.query)) continue;
    for (const h of fromHandles(p.query)) backfilledHandles.add(h);
  }
  for (const a of Object.values(accounts)) if (backfilledHandles.has(a.handle.toLowerCase())) a.backfilled = true;
  // Curated handles keep the same flag in x-backfill.json (they have no x-accounts.json entry of their own).
  const xBackfill = readJson<Record<string, boolean>>(files.xBackfill, {});
  const withoutEntry = [...curatedHandles(curated), ...Object.values(artistsBefore).flatMap((l) => l.map((a) => a.handle.toLowerCase()))];
  for (const h of withoutEntry) if (backfilledHandles.has(h)) xBackfill[h] = true;
  writeJson(files.xBackfill, Object.fromEntries(Object.entries(xBackfill).sort((a, b) => a[0].localeCompare(b[0]))));
  // Accounts queued for another history search leave the queue once it is done, or when they no longer match anyone.
  const redo = readJson<string[]>(files.xRedo, []);
  if (redo.length) {
    const known = new Set([...Object.values(accounts).map((a) => a.handle.toLowerCase()), ...withoutEntry]);
    const left = redo.filter((h) => known.has(h) && !backfilledHandles.has(h));
    writeJson(files.xRedo, left);
    console.log(`queue: ${left.length} of ${redo.length} accounts still to be searched again`);
  }
  const taFile = path.join(RAW, "typeahead.jsonl");
  writeJson(SCAN_STATE_FILE, noteRun(loadScanState(), searchLog, typeahead, fs.existsSync(taFile) ? fs.statSync(taFile).mtimeMs : 0));
  const busy = noteBusy(loadBusy(), searchLog, pages);
  writeJson(files.xBusy, busy);
  console.log(`searches: ${searchLog.filter(isCrowded).length} filled up by busy accounts; ${Object.keys(busy).length} accounts are searched alone`);

  // 4) Verified accounts (high confidence or curated, members included). An unverified match is confirmed by a WF post
  //    of its own that names the exhibitor.
  const verifiedHandles = (e: ExhibitorRecord) =>
    [...new Set([accounts[e.id]?.confidence === "high" ? accounts[e.id].handle : null, ...xHandlesOf(curated[e.id])].filter(Boolean).map((h) => h!.toLowerCase()))];
  for (const e of exhibitors) {
    const a = accounts[e.id];
    if (!a || a.confidence === "high") continue;
    const own = postsByHandleEarly(a.handle);
    const proof = own.find((t) => WF_POST.test(t.text) && (containsName(t.text, e.name) || containsName(t.user?.name ?? "", e.name)));
    if (proof) accounts[e.id] = { ...a, confidence: "high", source: "post", evidence: `https://x.com/${a.handle}/status/${proof.id}` };
  }
  const handlesOf = verifiedHandles;
  const owners = new Map<string, string[]>(); // verified handle (lowercase) → exhibitor ids
  for (const e of exhibitors) for (const h of handlesOf(e)) owners.set(h, [...(owners.get(h) ?? []), e.id]);

  // 5) Artists sold at an exhibitor's table: prototypes the dealer credits (原型), consignment (委託) and shared tables
  //    (合同卓 / 間借り). Either the dealer's own WF post names them, or an artist's post names the dealer's table.
  const xArtists = loadAutoArtists();
  let artistsFound = 0;
  const record = (id: string, a: Omit<AutoArtist, "foundAt">) => {
    const k = a.handle.toLowerCase();
    const e = byId.get(id);
    // The exhibitor's own accounts and artists already listed by hand need no scan find.
    if (!e || handlesOf(e).includes(k) || artistHandlesOf(curated[id]).some((h) => h.toLowerCase() === k)) return;
    const list = (xArtists[id] ??= []);
    const prev = list.find((p) => p.handle.toLowerCase() === k);
    if (!prev) {
      list.push({ ...a, foundAt: nowIso });
      artistsFound++;
      return;
    }
    // A newer show, or a plainer post about the same show, replaces the evidence. A find the nightly check rejected
    // is checked again only for a newer show.
    const newer = eventRank(a.event) > eventRank(prev.event);
    if (newer || (eventRank(a.event) === eventRank(prev.event) && prev.confidence === "medium" && a.confidence === "high")) {
      Object.assign(prev, { kind: a.kind, via: a.via, confidence: a.confidence, post: a.post, text: a.text, at: a.at, event: a.event });
      if (newer) {
        delete prev.judged;
        delete prev.works;
      }
    }
    prev.name ??= a.name;
    prev.avatar ??= a.avatar;
  };
  for (const t of tweets.values()) {
    if (Date.parse(t.createdAt) < ARTIST_SINCE) continue;
    // Replies count too ("@friend 来年はGonさん(@hibikigon)と合同卓にて…"), without their leading @addressees.
    const text = t.reply ? decode(t.text).replace(LEADING_MENTIONS, "") : decode(t.text);
    const author = t.user!;
    const authorOwners = owners.get(author.handle.toLowerCase()) ?? [];
    const wf = WF_NAMED.test(text);
    const base = { post: `https://x.com/${author.handle}/status/${t.id}`, text: text.slice(0, 400), at: new Date(t.createdAt).toISOString(), event: eventOf(text, t.createdAt) };
    for (const hit of findArtists(text, [author.handle])) {
      const mentioned = owners.get(hit.handle.toLowerCase()) ?? [];
      if (hit.role !== "host" && authorOwners.length && wf && !mentioned.some((id) => authorOwners.includes(id))) {
        // The author's table sells the mentioned artist's works. An account that is another exhibitor's needs the check.
        for (const id of authorOwners)
          record(id, { handle: hit.handle, name: hit.name, kind: hit.kind, via: "host", confidence: hit.strong && !mentioned.length ? "high" : "medium", ...base });
      } else if (hit.role !== "guest" && mentioned.length && !authorOwners.length && (wf || hit.role === "host")) {
        // The author's works are sold at the mentioned exhibitor's table ("「左手工房@edo_lhc」より発売予定").
        // Without a WF mention it may be about the dealer's shop or another show: the nightly check decides.
        for (const id of mentioned)
          record(id, {
            handle: author.handle,
            name: cleanDisplayName(author.name) || undefined,
            avatar: author.avatar,
            kind: hit.kind,
            via: "artist",
            confidence: hit.strong && wf ? "high" : "medium",
            ...base,
          });
      }
    }
  }

  // 6) WF2027 posts per exhibitor. Its own accounts: WF / sale posts. Artists sold at its table: their WF posts (a
  //    shared-table artist's sale posts too), unless the post is about another table.
  const artistsOf = (e: ExhibitorRecord) => {
    const own = new Set(handlesOf(e));
    const list: { h: string; kind: ArtistKind }[] = [
      ...(curated[e.id]?.artists ?? []).flatMap((a) => (a.x ? [{ h: a.x.replace(/^@/, "").toLowerCase(), kind: a.kind }] : [])),
      ...trustedAutoArtists(xArtists[e.id]).map((a) => ({ h: a.handle.toLowerCase(), kind: a.kind })),
    ];
    return list.filter((a, i) => !own.has(a.h) && list.findIndex((b) => b.h === a.h) === i);
  };
  const tablesOfArtist = new Map<string, number>();
  for (const e of exhibitors) for (const a of artistsOf(e)) tablesOfArtist.set(a.h, (tablesOfArtist.get(a.h) ?? 0) + 1);
  const mentionsOf = (text: string) => [...text.matchAll(/@([A-Za-z0-9_]{1,15})/g)].map((m) => m[1].toLowerCase());
  const namesTable = (text: string, e: ExhibitorRecord) => mentionsOf(text).some((h) => handlesOf(e).includes(h)) || containsName(text, e.name);
  const namesOtherTable = (text: string, e: ExhibitorRecord) => mentionsOf(text).some((h) => (owners.get(h) ?? []).some((id) => id !== e.id));

  // Posts the check found to be about something else are neither kept nor collected again.
  const checks = loadChecks();
  const rejected = dropRejected(postsById, xUpdates, checks);
  /** Candidates name WF or a term used there, or show something new or for sale. The check decides. */
  const likelyWf = (t: { text: string }) => WF_POST.test(t.text) || namesWf(t.text);
  const mayBeWf = (t: RawTweet) => likelyWf(t) || (t.media.length > 0 && SALE.test(t.text) && !OTHER_EVENT.test(t.text));

  let newPosts = 0;
  for (const e of exhibitors) {
    const hs = handlesOf(e);
    const artists = artistsOf(e);
    if (!hs.length && !artists.length) continue;
    const prev = postsById[e.id] ?? [];
    const prevIds = new Set(prev.map((p) => p.id));
    const fresh: XPostRecord[] = [];
    for (const h of hs)
      for (const t of postsByHandle.get(h) ?? []) {
        if (prevIds.has(t.id) || replyToOther(t) || isRejected(t.id, checks) || !mayBeWf(t)) continue;
        fresh.push(toRecord(t, nowIso));
      }
    for (const a of artists)
      for (const t of postsByHandle.get(a.h) ?? []) {
        if (prevIds.has(t.id) || replyToOther(t) || isRejected(t.id, checks)) continue;
        const here = namesTable(t.text, e);
        // An artist with a table of its own, or sold at several tables: only posts that name this one.
        if ((owners.has(a.h) || (tablesOfArtist.get(a.h) ?? 0) > 1) && !here) continue;
        if (!here && namesOtherTable(t.text, e)) continue;
        const ok =
          a.kind === "shared"
            ? mayBeWf(t)
            : WF_NAMED.test(t.text) && !(OTHER_EVENT.test(t.text) && !/ワンフェス|ワンダーフェス|WF\s?2027/i.test(t.text));
        if (ok) fresh.push(toRecord(t, nowIso));
      }
    if (!fresh.length) continue;
    const all = [...fresh, ...prev].filter((p, i, a) => a.findIndex((q) => q.id === p.id) === i).sort(byWorth(checks, new Set(hs)));
    // Posts not judged yet have places of their own: most will be rejected and must not push out good ones.
    const waiting = all.filter((p) => checks[p.id]?.wf === undefined).sort((a, b) => Number(isShown(b, checks)) - Number(isShown(a, checks)));
    // "新作です" can only be tied to WF2027 by another post of the exhibitor.
    const unnamed = all.some((p) => isShown(p, checks)) ? waiting.filter((p) => !likelyWf(p) && Date.now() - Date.parse(p.createdAt) < UNNAMED_DAYS * 86_400_000).slice(0, MAX_WAITING_UNNAMED) : [];
    const merged = [...all.filter((p) => checks[p.id]?.wf).slice(0, MAX_POSTS), ...[...waiting.filter(likelyWf), ...unnamed].slice(0, MAX_WAITING)].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    if (merged.length) postsById[e.id] = merged;
    else delete postsById[e.id];
    // Posts beyond the per-exhibitor cap come back as "fresh" on every run: count and label only those kept.
    const kept = new Set(merged.map((p) => p.id));
    const keptFresh = fresh.filter((p) => kept.has(p.id));
    newPosts += keptFresh.length;
    // UPDATED label: posts published in the last 7 days that we had not seen before, those naming WF first. The site
    // leaves out entries whose post does not name WF until the check accepts it; the check removes rejected ones.
    const evs = (xUpdates[e.id] ??= []);
    const recent = keptFresh.filter((p) => Date.now() - Date.parse(p.createdAt) < 7 * 86_400_000);
    for (const p of recent.sort((a, b) => Number(isShown(b, checks)) - Number(isShown(a, checks))).slice(0, 4)) {
      const snippet = p.text.replace(/\s+/g, " ").slice(0, 70);
      const label =
        p.kind === "sale"
          ? { ja: `頒布情報をXに投稿: ${snippet}`, en: `Posted items for sale on X: ${snippet}` }
          : p.kind === "license"
            ? { ja: `当日版権の許諾をXで報告: ${snippet}`, en: `Licensed item approved (X): ${snippet}` }
            : { ja: `Xで新しいWF投稿: ${snippet}`, en: `New WF post on X: ${snippet}` };
      if (!evs.some((u) => u.url === p.url)) evs.unshift({ at: p.createdAt, type: "x_post", summary: label, url: p.url });
    }
    xUpdates[e.id] = evs.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
    if (!xUpdates[e.id].length) delete xUpdates[e.id];
  }

  writeJson(UPDATES_FILE, Object.fromEntries(Object.entries(xUpdates).sort((a, b) => a[0].localeCompare(b[0]))));
  writeJson(ACCOUNTS_FILE, Object.fromEntries(Object.entries(accounts).sort((a, b) => a[0].localeCompare(b[0]))));
  writeJson(POSTS_FILE, Object.fromEntries(Object.entries(postsById).sort((a, b) => a[0].localeCompare(b[0]))));
  writeJson(ARTISTS_FILE, Object.fromEntries(Object.entries(xArtists).filter(([, l]) => l.length).sort((a, b) => a[0].localeCompare(b[0]))));
  const vals = Object.values(accounts);
  console.log(
    `accounts: ${vals.length} matched (${vals.filter((v) => v.confidence === "high").length} high, ${vals.filter((v) => v.confidence === "medium").length} medium), ${added} new/changed, ${dropped} dropped`,
  );
  console.log(`posts: ${newPosts} new candidates, ${Object.keys(postsById).length} exhibitors with posts${rejected ? `; ${rejected} rejected posts removed` : ""}`);
  const allArtists = Object.values(xArtists).flat();
  console.log(
    `artists: ${artistsFound} new finds, ${allArtists.length} in all for ${Object.keys(xArtists).length} exhibitors (${allArtists.filter((a) => !a.judged).length} not checked yet)`,
  );
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("x-process.ts")) main();
