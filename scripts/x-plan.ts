/**
 * Build plan.json for the X harvester (scripts/x-browser/harvester.js).
 *
 *   npx tsx scripts/x-plan.ts --daily [--dir x-raw/2026-12-19]   (twice a day: recent posts only)
 *   npx tsx scripts/x-plan.ts --full  [--dir x-raw/full]         (first run: everything since Oct 2026)
 * Prints the run directory.
 */
import fs from "node:fs";
import path from "node:path";
import { loadAutoArtists, trustedAutoArtists } from "./lib/artists";
import { HISTORY_SINCE, isBusy, loadBusy } from "./lib/busy";
import { artistHandlesOf, curatedHandles, DATA_DIR, files, loadExhibitors, readJson, ROOT, todayJst, xHandlesOf } from "./lib/store";
import type { CuratedInfo } from "../src/lib/types";

const args = process.argv.slice(2);
const full = args.includes("--full");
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
// The scan runs every 12 hours, so 14 windows, one per half day, look each exhibitor up once a week.
const unmatched = exhibitors.filter((e) => accounts[e.id]?.confidence !== "high" && !xHandlesOf(curated[e.id]).length);
const halfDay = Math.floor(Date.now() / 43_200_000);
const window = full ? unmatched : unmatched.filter((_, i) => i % 14 === halfDay % 14);
const typeahead = skip.has("typeahead") ? [] : window.map((e) => ({ id: e.id, q: clean(e.name) })).filter((t) => t.q.length >= 2);

// 2) Searches: event hashtags + every known exhibitor and artist account (batched "from:" queries).
const allHandles = exhibitors
  .flatMap((e) => [accounts[e.id]?.handle, ...xHandlesOf(curated[e.id]), ...(curated[e.id]?.xUnverified ?? []), ...artistHandles(e.id)])
  .filter((h) => !!h) as string[];
// The same account may be written with different capitals in two places.
const handles = [...new Map(allHandles.map((h) => [h.toLowerCase(), h] as const)).values()].sort();
const KW = "(ワンフェス OR WF2027 OR WF OR 頒布 OR 新作 OR お品書き OR 卓番 OR 当日版権 OR 許諾 OR 予約 OR 円)";
const BATCH = 16;
/** History pages planned for one run: about an hour at X's limit of 50 pages / 15 min. */
const HISTORY_PAGES = 200;
const hashSearches: [string, number, string][] = [
  [`#WF2027W since:${since}`, full ? 60 : 15, "hash"],
  [`#ワンフェス2027冬 since:${since}`, full ? 40 : 10, "hash"],
  [`#WF2027冬 since:${since}`, full ? 30 : 8, "hash"],
  [`ワンフェス2027冬 since:${since}`, full ? 40 : 10, "kw"],
  [`(ワンフェス OR WF2027) (頒布 OR 新作 OR 販売 OR 円 OR 価格 OR 卓番 OR お品書き) since:${since}`, full ? 40 : 12, "kw"],
];
// Consignment (委託) and shared tables (合同卓 / 間借り): a dealer naming the artists it sells, or an artist naming the
// table its works are sold at ("楠井さん(@Quthee_614)の卓で共同出展", "「左手工房@edo_lhc」より発売予定"). x-process.ts reads them.
const artistSearches: [string, number, string][] = [
  [`(委託 OR 合同卓 OR 合同出展 OR 共同出展 OR 間借り OR 卓をお借り OR 卓にお邪魔 OR ブースをお借り) (ワンフェス OR WF2027 OR #WF2027W OR WF冬) since:${since}`, full ? 20 : 4, "artist"],
  [
    `("より発売" OR "から発売" OR "の卓で" OR "の卓にて" OR "のブースで" OR "のブースにて" OR "で委託" OR "にて委託" OR "に委託") filter:mentions (ワンフェス OR WF2027 OR #WF2027W OR WF冬 OR ワンダーフェスティバル) since:${since}`,
    full ? 10 : 3,
    "artist",
  ],
];
const searches: [string, number, string][] = [...(skip.has("hash") ? [] : hashSearches), ...(skip.has("artist") ? [] : artistSearches)];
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
// An account that fills the searches it shares is searched alone (data/x-busy.json), so it cannot crowd the others out.
// Alone it gets more pages: 4 hold two days of posts even from the busiest account, 8 reach October for most of them.
const busy = loadBusy();
const alone = (h: string) => isBusy(busy, h, full ? "history" : "nightly");
const aloneInHistory = (h: string) => isBusy(busy, h, "history");
// History searches have a limit per run; accounts beyond it get the recent search and wait for a later run.
// First come the accounts without one, then those queued for another (x-redo.json, in its order); shared searches before
// the others, since each covers 16 accounts. A shared one may read 8 pages but usually needs 3 to 5, so 4 count here.
const redo = full ? [] : readJson<string[]>(files.xRedo, []);
const unread = fromHandles.filter((h) => fresh.has(h.toLowerCase()));
const asWritten = new Map(fromHandles.map((h) => [h.toLowerCase(), h]));
const queued = redo.filter((h) => !fresh.has(h)).flatMap((h) => asWritten.get(h) ?? []);
const historyShared: string[] = [];
const historyAlone: string[] = [];
let pagesLeft = HISTORY_PAGES;
for (const list of [unread, queued]) {
  const shared = list.filter((h) => !aloneInHistory(h)).slice(0, Math.floor(pagesLeft / 4) * BATCH);
  pagesLeft -= Math.ceil(shared.length / BATCH) * 4;
  const single = list.filter(aloneInHistory).slice(0, Math.floor(pagesLeft / 8));
  pagesLeft -= single.length * 8;
  historyShared.push(...shared);
  historyAlone.push(...single);
}
const thisRun = new Set([...historyShared, ...historyAlone]);
const recent = fromHandles.filter((h) => !thisRun.has(h));
// History comes last: when a run is cut short, recent posts matter more, and the next run repeats what is missing.
const groups: [string[], string, number, number][] = [
  [recent.filter((h) => !alone(h)), since, full ? 4 : 2, BATCH],
  [recent.filter(alone), since, full ? 8 : 4, 1],
  [historyShared, HISTORY_SINCE, 8, BATCH],
  [historyAlone, HISTORY_SINCE, 8, 1],
];
for (const [list, from, pages, size] of groups) {
  for (let i = 0; i < list.length; i += size) {
    const batch = list.slice(i, i + size);
    // X leaves reposts out of a search for several accounts but not out of a search for one, where they can fill every page.
    const noReposts = batch.length === 1 ? " -filter:nativeretweets" : "";
    // X allows 50 searches / 15 min: a few pages (the most recent matching posts of the batch) is enough.
    searches.push([`(${batch.map((h) => `from:${h}`).join(" OR ")}) ${KW} since:${from}${noReposts}`, pages, "from"]);
  }
}

const plan = { createdAt: new Date().toISOString(), mode: full ? "full" : "daily", since, typeahead, searches };
fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan));
console.error(`plan: ${typeahead.length} suggestion lookups, ${searches.length} searches (${handles.length} accounts), since ${since}`);
const waiting = unread.length + queued.length - thisRun.size;
if (thisRun.size) console.error(`history: ${thisRun.size} accounts in this run, ${waiting} in later runs`);
console.log(dir);
