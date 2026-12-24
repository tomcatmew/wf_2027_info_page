/**
 * Build plan.json for the X harvester (scripts/x-browser/harvester.js).
 *
 *   npx tsx scripts/x-plan.ts --daily [--dir x-raw/2026-12-19]   (one small visit: whatever has waited longest)
 *   npx tsx scripts/x-plan.ts --full  [--dir x-raw/full]         (first run: everything since Oct 2026)
 *   npx tsx scripts/x-plan.ts --human-check                      (note that X showed a human check: the scan rests)
 * Prints the run directory, or "SKIP: <reason>" when X is to be left alone for now (lib/pace.ts).
 */
import fs from "node:fs";
import path from "node:path";
import { loadAutoArtists, trustedAutoArtists } from "./lib/artists";
import { HISTORY_SINCE, isBusy, loadBusy } from "./lib/busy";
import { DUE_HOURS, isDue, loadScanState, noteCheck, PAGE_GAP_S, pagesLastDay, SCAN_STATE_FILE, topicOf, visitBudget, VISIT_LOOKUPS, VISIT_PAGES } from "./lib/pace";
import { artistHandlesOf, curatedHandles, DATA_DIR, files, loadExhibitors, readJson, ROOT, todayJst, writeJson, xHandlesOf } from "./lib/store";
import type { CuratedInfo } from "../src/lib/types";

const args = process.argv.slice(2);
const full = args.includes("--full");
if (args.includes("--human-check")) {
  const state = noteCheck(loadScanState());
  writeJson(SCAN_STATE_FILE, state);
  console.log(`human check noted: ${visitBudget(state, 0).note}`);
  process.exit(0);
}
// How much this visit may read. A full run reads everything, at the same gentle pace.
const state = loadScanState();
const budget = full ? { pages: Infinity, note: "no page limit" } : visitBudget(state, pagesLastDay());
if (!budget.pages) {
  console.log(`SKIP: ${budget.note}`);
  process.exit(0);
}
// --skip=typeahead,hash,artist,from  (leave parts of the plan out)
const skip = new Set((args.find((a) => a.startsWith("--skip="))?.split("=")[1] ?? "").split(",").filter(Boolean));
const dirArg = args[args.indexOf("--dir") + 1];
const today = todayJst();
/** x-raw/<date>, or <date>-2 and so on for a later run that day: in the folder of a run that was stopped, runPlan() would resume it. */
function newRunDir(name: string): string {
  const base = path.join(ROOT, "x-raw", name);
  let dir = base;
  for (let n = 2; fs.existsSync(dir); n++) dir = `${base}-${n}`;
  return dir;
}
const dir = args.includes("--dir") && dirArg ? path.resolve(dirArg) : newRunDir(full ? `full-${today}` : today);
fs.mkdirSync(dir, { recursive: true });

const daysAgo = (n: number) => todayJst(new Date(Date.now() - n * 86_400_000));
const since = full ? HISTORY_SINCE : daysAgo(3);

const exhibitors = loadExhibitors().filter((e) => !e.withdrawn);
const curated = readJson<Record<string, CuratedInfo>>(files.curated, {});
const accounts = readJson<Record<string, { handle: string; confidence: string; matchedAt?: string; backfilled?: boolean }>>(path.join(DATA_DIR, "x-accounts.json"), {});
// Artists sold at an exhibitor's table (consignment, shared table, credited prototypes): their WF posts belong on its page.
const autoArtists = loadAutoArtists();
const artistHandles = (id: string) => [...artistHandlesOf(curated[id]), ...trustedAutoArtists(autoArtists[id]).map((a) => a.handle)];

const clean = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/株式会社|有限会社|合同会社|\(株\)|（株）/g, " ")
    .replace(/\s*\(\s*[^)]*\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();

// 1) Suggestion lookups for exhibitors without a confirmed account (a full run takes all of them).
// A visit takes the few that have waited longest; one with fewer pages takes fewer.
const unmatched = exhibitors.filter((e) => accounts[e.id]?.confidence !== "high" && !xHandlesOf(curated[e.id]).length);
/** Never done comes first, then the longest ago. */
const byAge = (times: Record<string, string>) => (a: string, b: string) => (times[a] ?? "").localeCompare(times[b] ?? "") || a.localeCompare(b);
const lookupOrder = byAge(state.lookups);
const window = full
  ? unmatched
  : unmatched
      .filter((e) => isDue(state.lookups[e.id], DUE_HOURS.lookups))
      .sort((a, b) => lookupOrder(a.id, b.id))
      .slice(0, Math.round((VISIT_LOOKUPS * budget.pages) / VISIT_PAGES));
const typeahead = skip.has("typeahead") ? [] : window.map((e) => ({ id: e.id, q: clean(e.name) })).filter((t) => t.q.length >= 2);

// 2) Searches: event hashtags + every known exhibitor and artist account (batched "from:" queries).
const allHandles = exhibitors
  .flatMap((e) => [accounts[e.id]?.handle, ...xHandlesOf(curated[e.id]), ...(curated[e.id]?.xUnverified ?? []), ...artistHandles(e.id)])
  .filter((h) => !!h) as string[];
// The same account may be written with different capitals in two places.
const handles = [...new Map(allHandles.map((h) => [h.toLowerCase(), h] as const)).values()].sort();
const KW = "(ワンフェス OR WF2027 OR WF OR 頒布 OR 新作 OR お品書き OR 卓番 OR 当日版権 OR 許諾 OR 予約 OR 円)";
const BATCH = 16;
/**
 * Query, most result pages to read, tag, and (daily) the time in ms up to which its posts have been read already: the
 * harvester stops there, or at a short page, since only the last page of a search for recent posts is short.
 */
type Search = [string, number, string, number?];
const hashSearches: Search[] = [
  [`#WF2027W since:${since}`, full ? 60 : 15, "hash"],
  [`#ワンフェス2027冬 since:${since}`, full ? 40 : 10, "hash"],
  [`#WF2027冬 since:${since}`, full ? 30 : 8, "hash"],
  [`ワンフェス2027冬 since:${since}`, full ? 40 : 10, "kw"],
  [`(ワンフェス OR WF2027) (頒布 OR 新作 OR 販売 OR 円 OR 価格 OR 卓番 OR お品書き) since:${since}`, full ? 40 : 12, "kw"],
];
// Consignment (委託) and shared tables (合同卓 / 間借り): a dealer naming the artists it sells, or an artist naming the
// table its works are sold at ("楠井さん(@Quthee_614)の卓で共同出展", "「左手工房@edo_lhc」より発売予定"). x-process.ts reads them.
const artistSearches: Search[] = [
  [`(委託 OR 合同卓 OR 合同出展 OR 共同出展 OR 間借り OR 卓をお借り OR 卓にお邪魔 OR ブースをお借り) (ワンフェス OR WF2027 OR #WF2027W OR WF冬) since:${since}`, full ? 20 : 4, "artist"],
  [
    `("より発売" OR "から発売" OR "の卓で" OR "の卓にて" OR "のブースで" OR "のブースにて" OR "で委託" OR "にて委託" OR "に委託") filter:mentions (ワンフェス OR WF2027 OR #WF2027W OR WF冬 OR ワンダーフェスティバル) since:${since}`,
    full ? 10 : 3,
    "artist",
  ],
];
/** Posts reach X's search a little late, so a search goes back an hour further than the last one read. */
const readUpTo = (last: string | undefined) => (last ? Date.parse(last) - 3_600_000 : 0);
const topics = [...(skip.has("hash") ? [] : hashSearches), ...(skip.has("artist") ? [] : artistSearches)];
const searches: Search[] = full
  ? topics
  : topics.filter(([q]) => isDue(state.topics[topicOf(q)], DUE_HOURS.topics)).map(([q, pages, tag]) => [q, pages, tag, readUpTo(state.topics[topicOf(q)])]);
// --exclude-handles=<file.json> (array of handles already covered by an earlier run)
const exclFile = args.find((a) => a.startsWith("--exclude-handles="))?.split("=")[1];
const excluded = new Set<string>(exclFile && fs.existsSync(exclFile) ? (JSON.parse(fs.readFileSync(exclFile, "utf8")) as string[]).map((h) => h.toLowerCase()) : []);
const fromHandles = skip.has("from") ? [] : handles.filter((h) => !excluded.has(h.toLowerCase()));
fs.writeFileSync(path.join(dir, "handles.json"), JSON.stringify(fromHandles));
// Accounts whose history has not been searched yet get a full backfill (since October); the rest only recent posts.
// Curated handles (e.g. a booth-sharer added by hand) and artists the scan found are tracked in x-backfill.json instead.
const xBackfill = readJson<Record<string, boolean>>(files.xBackfill, {});
const fresh = new Set(
  full
    ? []
    : [
        ...Object.values(accounts)
          .filter((a) => !a.backfilled)
          .map((a) => a.handle.toLowerCase()),
        ...curatedHandles(curated).filter((h) => xBackfill[h] !== true),
        ...Object.values(autoArtists)
          .flatMap((list) => trustedAutoArtists(list).map((a) => a.handle.toLowerCase()))
          .filter((h) => xBackfill[h] !== true),
      ],
);
/**
 * One "from:" search. X leaves reposts out of a search for several accounts but not out of a search for one, where they
 * can fill every page.
 */
const fromSearch = (batch: string[], from: string, pages: number, until?: number): Search => {
  const query = `(${batch.map((h) => `from:${h}`).join(" OR ")}) ${KW} since:${from}${batch.length === 1 ? " -filter:nativeretweets" : ""}`;
  return until === undefined ? [query, pages, "from"] : [query, pages, "from", until];
};
const batches = (list: string[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
// An account that fills the searches it shares is searched alone (data/x-busy.json), so it cannot crowd the others out.
// Alone it gets more pages: 6 hold two days of posts even from the busiest account, 8 reach October for most of them.
const busy = loadBusy();
const alone = (h: string) => isBusy(busy, h, full ? "history" : "nightly");
const aloneInHistory = (h: string) => isBusy(busy, h, "history");
// Recent posts: every account once a day, the longest waiting first. Neighbours in that order were last read together.
const lastRead = (h: string) => state.accounts[h.toLowerCase()];
const recent = full ? fromHandles : fromHandles.filter((h) => isDue(lastRead(h), DUE_HOURS.accounts)).sort((a, b) => (lastRead(a) ?? "").localeCompare(lastRead(b) ?? ""));
const recentBatches = [...batches(recent.filter((h) => !alone(h)), BATCH), ...recent.filter(alone).map((h) => [h])];
if (full) searches.push(...recentBatches.map((b) => fromSearch(b, since, b.length > 1 ? 4 : 8)));
else {
  const oldest = (b: string[]) => b.map((h) => lastRead(h) ?? "").sort()[0];
  recentBatches.sort((a, b) => oldest(a).localeCompare(oldest(b)));
  for (const b of recentBatches) {
    const last = oldest(b);
    // The day before the last search: "since:" takes whole days. After a long break there is more to read.
    const from = last ? new Date(Date.parse(last) - 86_400_000).toISOString().slice(0, 10) : since;
    const long = !!last && Date.now() - Date.parse(last) > 3 * 86_400_000;
    searches.push(fromSearch(b, from, (b.length > 1 ? 2 : 6) * (long ? 2 : 1), readUpTo(last)));
  }
}
// Every search takes at least a page, so those beyond the budget cannot run in this visit.
const waitingRecent = full ? 0 : searches.splice(budget.pages).length;
// History searches come last and get the pages the others leave; accounts beyond that wait for a later visit.
// First come the accounts without one, then those queued for another (x-redo.json, in its order); shared searches before
// the others, since each covers 16 accounts. A shared one may read 8 pages but usually needs 3 to 5, so 4 count here.
const redo = full ? [] : readJson<string[]>(files.xRedo, []);
const unread = fromHandles.filter((h) => fresh.has(h.toLowerCase()));
const asWritten = new Map(fromHandles.map((h) => [h.toLowerCase(), h]));
const queued = redo.filter((h) => !fresh.has(h)).flatMap((h) => asWritten.get(h) ?? []);
const historyShared: string[] = [];
const historyAlone: string[] = [];
let pagesLeft = full ? 0 : budget.pages - searches.length;
for (const list of [unread, queued]) {
  const shared = list.filter((h) => !aloneInHistory(h)).slice(0, Math.max(0, Math.floor(pagesLeft / 4)) * BATCH);
  pagesLeft -= Math.ceil(shared.length / BATCH) * 4;
  // The harvester finishes a search it has started, so the last one may go a few pages over.
  const single = list.filter(aloneInHistory).slice(0, Math.max(0, Math.floor((pagesLeft + 4) / 8)));
  pagesLeft -= single.length * 8;
  historyShared.push(...shared);
  historyAlone.push(...single);
}
const thisRun = new Set([...historyShared, ...historyAlone]);
searches.push(...batches(historyShared, BATCH).map((b) => fromSearch(b, HISTORY_SINCE, 8)), ...historyAlone.map((h) => fromSearch([h], HISTORY_SINCE, 8)));

const plan = { createdAt: new Date().toISOString(), mode: full ? "full" : "daily", since, ...(full ? {} : { budget: budget.pages }), gapMs: PAGE_GAP_S * 1000, typeahead, searches };
fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan));
console.error(`plan: ${typeahead.length} suggestion lookups, ${searches.length} searches (${full ? handles.length : recent.length} of ${handles.length} accounts due); ${budget.note}`);
if (waitingRecent) console.error(`${waitingRecent} searches for recent posts wait for the next visit`);
const waiting = unread.length + queued.length - thisRun.size;
if (thisRun.size || waiting) console.error(`history: ${thisRun.size} accounts in this visit, ${waiting} in later ones`);
console.log(dir);
