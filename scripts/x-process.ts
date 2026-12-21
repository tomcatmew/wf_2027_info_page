/**
 * Turn raw X harvest data (collected in a logged-in browser by scripts/x-browser/harvester.js)
 * into committed datasets:
 *   data/x-accounts.json  exhibitor id → matched X account (confidence + evidence)
 *   data/x-posts.json     exhibitor id → WF2027-related posts (text, photos, prices, quantities)
 * and record UPDATED events for posts that are new since the previous run.
 *
 *   npx tsx scripts/x-process.ts [rawDir]      (default: ./x-raw)
 */
import fs from "node:fs";
import path from "node:path";
import { matchKey, nameSimilarity } from "./lib/normalize";
import { curatedHandles, files, loadExhibitors, readJson, ROOT, writeJson, DATA_DIR, xHandlesOf } from "./lib/store";
import type { CuratedInfo, ExhibitorRecord, UpdateEvent } from "../src/lib/types";

const RAW = path.resolve(process.argv[2] ?? path.join(ROOT, "x-raw"));
const ACCOUNTS_FILE = path.join(DATA_DIR, "x-accounts.json");
const POSTS_FILE = path.join(DATA_DIR, "x-posts.json");
/** X-derived UPDATED events, kept apart from exhibitors.json (owned by the official-data scanner). */
const UPDATES_FILE = path.join(DATA_DIR, "x-updates.json");
/** Posts older than this are not about WF2027 Winter. */
const SINCE = Date.parse("2026-10-01T00:00:00+09:00");
const MAX_POSTS = 12;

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
  const text = decode(t.text);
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
  for (const p of pages) for (const t of p.tweets ?? []) if (t?.user?.handle && !t.rt) tweets.set(t.id, t);
  console.log(`raw: ${typeahead.length} typeahead records, ${tweets.size} unique posts from ${pages.length} pages`);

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
  const postEvidence = new Map<string, { handle: string; name: string; avatar?: string; userId?: string; url: string; inName: boolean }>();
  const seenAuthors = new Set<string>();
  for (const t of wfPosts) {
    const u = t.user!;
    if (seenAuthors.has(u.handle)) continue;
    seenAuthors.add(u.handle);
    for (const { e, key } of keyed) {
      if (key.length <= 4 && matchKey(cleanDisplayName(u.name)) !== key) continue;
      if (!containsName(u.name, e.name)) continue;
      if (!postEvidence.has(e.id)) postEvidence.set(e.id, { handle: u.handle, name: u.name, avatar: u.avatar, userId: u.id, url: `https://x.com/${u.handle}/status/${t.id}`, inName: true });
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
    else if (ta && ta.score >= 0.95)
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
    if (!prev || prev.handle.toLowerCase() !== m.handle.toLowerCase() || prev.confidence !== m.confidence) added++;
    const same = prev && prev.handle === m.handle;
    accounts[e.id] = { ...m, matchedAt: same ? prev.matchedAt : nowIso, ...(same && prev.backfilled ? { backfilled: true } : {}), ...(same && prev.context ? { context: true } : {}) };
  }

  // Generic Latin names ("Robin", "HEADLONG") often match someone unrelated: note what ties each account to the scene.
  const authors = new Set([...tweets.values()].map((t) => t.user!.handle.toLowerCase()));
  for (const a of Object.values(accounts))
    if (hasJa(a.name) || WF_MARK.test(a.name) || authors.has(a.handle.toLowerCase())) a.context = true;

  // Mark accounts whose full history (since October) was searched in this raw data. Searches the harvester
  // had to cut short (background tab, rate limits: searches.jsonl) do not count; the next run repeats them.
  const searchLog = readJsonl<{ query: string; stalled?: boolean }>(path.join(RAW, "searches.jsonl"));
  const completed = new Set(searchLog.filter((r) => !r.stalled).map((r) => r.query));
  const cutShort = new Set(searchLog.filter((r) => r.stalled && !completed.has(r.query)).map((r) => r.query));
  const backfilledHandles = new Set<string>();
  for (const p of pages) {
    if (!p.query?.includes("since:2026-10-01") || !p.query.includes("from:") || cutShort.has(p.query)) continue;
    for (const m of p.query.matchAll(/from:([A-Za-z0-9_]{1,15})/g)) backfilledHandles.add(m[1].toLowerCase());
  }
  for (const a of Object.values(accounts)) if (backfilledHandles.has(a.handle.toLowerCase())) a.backfilled = true;
  // Curated handles keep the same flag in x-backfill.json (they have no x-accounts.json entry of their own).
  const xBackfill = readJson<Record<string, boolean>>(files.xBackfill, {});
  for (const h of curatedHandles(curated)) if (backfilledHandles.has(h)) xBackfill[h] = true;
  writeJson(files.xBackfill, Object.fromEntries(Object.entries(xBackfill).sort((a, b) => a[0].localeCompare(b[0]))));

  // 4) WF2027 posts per exhibitor. Verified accounts (high confidence or curated, members included): WF / sale posts.
  //    Unverified accounts: only WF posts that also name the exhibitor — which confirms the account.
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

  let newPosts = 0;
  for (const e of exhibitors) {
    const hs = handlesOf(e);
    if (!hs.length) continue;
    const prev = postsById[e.id] ?? [];
    const prevIds = new Set(prev.map((p) => p.id));
    const fresh: XPostRecord[] = [];
    for (const h of hs)
      for (const t of postsByHandle.get(h) ?? []) {
        if (prevIds.has(t.id) || t.reply) continue;
        const wf = WF_POST.test(t.text);
        if (!wf && !(t.media.length && SALE.test(t.text) && !OTHER_EVENT.test(t.text))) continue;
        fresh.push(toRecord(t, nowIso));
      }
    if (!fresh.length) continue;
    const merged = [...fresh, ...prev]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((p, i, a) => a.findIndex((q) => q.id === p.id) === i)
      // keep sale / license posts first when trimming
      .sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, MAX_POSTS)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    postsById[e.id] = merged;
    // Posts beyond the per-exhibitor cap come back as "fresh" on every run: count and label only those kept.
    const kept = new Set(merged.map((p) => p.id));
    const keptFresh = fresh.filter((p) => kept.has(p.id));
    newPosts += keptFresh.length;
    // UPDATED label: posts published in the last 7 days that we had not seen before.
    const evs = (xUpdates[e.id] ??= []);
    for (const p of keptFresh.filter((p) => Date.now() - Date.parse(p.createdAt) < 7 * 86_400_000).slice(0, 2)) {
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
  const vals = Object.values(accounts);
  console.log(
    `accounts: ${vals.length} matched (${vals.filter((v) => v.confidence === "high").length} high, ${vals.filter((v) => v.confidence === "medium").length} medium), ${added} new/changed, ${dropped} dropped`,
  );
  console.log(`posts: ${newPosts} new WF posts, ${Object.keys(postsById).length} exhibitors with WF2027 posts`);
}

function rank(p: XPostRecord) {
  return p.kind === "sale" ? 0 : p.kind === "license" ? 1 : p.kind === "announce" ? 2 : 3;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("x-process.ts")) main();
