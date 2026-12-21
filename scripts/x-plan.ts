/**
 * Build plan.json for the X harvester (scripts/x-browser/harvester.js).
 *
 *   npx tsx scripts/x-plan.ts --daily [--dir x-raw/2026-12-19]   (nightly: recent posts only)
 *   npx tsx scripts/x-plan.ts --full  [--dir x-raw/full]         (first run: everything since Oct 2026)
 * Prints the run directory.
 */
import fs from "node:fs";
import path from "node:path";
import { loadAutoArtists, trustedAutoArtists } from "./lib/artists";
import { artistHandlesOf, curatedHandles, DATA_DIR, files, loadExhibitors, readJson, ROOT, todayJst, xHandlesOf } from "./lib/store";
import type { CuratedInfo } from "../src/lib/types";

const args = process.argv.slice(2);
const full = args.includes("--full");
// --skip=typeahead,hash,artist,from  (leave parts of the plan out)
const skip = new Set((args.find((a) => a.startsWith("--skip="))?.split("=")[1] ?? "").split(",").filter(Boolean));
const dirArg = args[args.indexOf("--dir") + 1];
const today = todayJst();
const dir = path.resolve(args.includes("--dir") && dirArg ? dirArg : path.join(ROOT, "x-raw", full ? `full-${today}` : today));
fs.mkdirSync(dir, { recursive: true });

const daysAgo = (n: number) => todayJst(new Date(Date.now() - n * 86_400_000));
const since = full ? "2026-10-01" : daysAgo(3);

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

// 1) Suggestion lookups for exhibitors without a confirmed account (rotating window for nightly runs).
const unmatched = exhibitors.filter((e) => accounts[e.id]?.confidence !== "high" && !xHandlesOf(curated[e.id]).length);
const dayIndex = Math.floor(Date.now() / 86_400_000);
const window = full ? unmatched : unmatched.filter((_, i) => i % 7 === dayIndex % 7);
const typeahead = skip.has("typeahead") ? [] : window.map((e) => ({ id: e.id, q: clean(e.name) })).filter((t) => t.q.length >= 2);

// 2) Searches: event hashtags + every known exhibitor and artist account (batched "from:" queries).
const ownHandles = [
  ...new Set(
    exhibitors
      .flatMap((e) => [accounts[e.id]?.handle, ...xHandlesOf(curated[e.id]), ...(curated[e.id]?.xUnverified ?? [])])
      .filter(Boolean) as string[],
  ),
].sort();
const ownSet = new Set(ownHandles.map((h) => h.toLowerCase()));
// Artists are searched in batches of their own. X matches the keywords against display names too, so an account
// named "…卓番F-8" or "…@次はWF" returns every post it makes; in a shared batch it would crowd the exhibitors out.
const artistOnly = [...new Set(exhibitors.flatMap((e) => artistHandles(e.id)))].filter((h) => !ownSet.has(h.toLowerCase())).sort();
const handles = [...ownHandles, ...artistOnly];
const KW = "(ワンフェス OR WF2027 OR WF OR 頒布 OR 新作 OR お品書き OR 卓番 OR 当日版権 OR 許諾 OR 予約 OR 円)";
const BATCH = 16;
const ARTIST_BATCH = 8;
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
const isFresh = (h: string) => fresh.has(h.toLowerCase());
const isArtist = (h: string) => !ownSet.has(h.toLowerCase());
const groups: [string[], string, number, number][] = [
  [fromHandles.filter((h) => !isArtist(h) && isFresh(h)), "2026-10-01", 4, BATCH],
  [fromHandles.filter((h) => !isArtist(h) && !isFresh(h)), since, full ? 4 : 2, BATCH],
  [fromHandles.filter((h) => isArtist(h) && isFresh(h)), "2026-10-01", 4, ARTIST_BATCH],
  [fromHandles.filter((h) => isArtist(h) && !isFresh(h)), since, full ? 4 : 2, ARTIST_BATCH],
];
for (const [list, from, pages, size] of groups) {
  for (let i = 0; i < list.length; i += size) {
    const group = list.slice(i, i + size).map((h) => `from:${h}`).join(" OR ");
    // X allows 50 searches / 15 min: a few pages (the most recent matching posts of the batch) is enough.
    searches.push([`(${group}) ${KW} since:${from}`, pages, "from"]);
  }
}

const plan = { createdAt: new Date().toISOString(), mode: full ? "full" : "daily", since, typeahead, searches };
fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan));
console.error(`plan: ${typeahead.length} suggestion lookups, ${searches.length} searches (${handles.length} accounts), since ${since}`);
console.log(dir);
