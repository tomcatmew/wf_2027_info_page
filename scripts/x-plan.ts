/**
 * Build plan.json for the X harvester (scripts/x-browser/harvester.js).
 *
 *   npx tsx scripts/x-plan.ts --daily [--dir x-raw/2026-12-19]   (nightly: recent posts only)
 *   npx tsx scripts/x-plan.ts --full  [--dir x-raw/full]         (first run: everything since Oct 2026)
 * Prints the run directory.
 */
import fs from "node:fs";
import path from "node:path";
import { curatedHandles, DATA_DIR, files, loadExhibitors, readJson, ROOT, todayJst, xHandlesOf } from "./lib/store";
import type { CuratedInfo } from "../src/lib/types";

const args = process.argv.slice(2);
const full = args.includes("--full");
// --skip=typeahead,hash,from  (leave parts of the plan out)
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

// 2) Searches: event hashtags + every known exhibitor account (batched "from:" queries).
const handles = [
  ...new Set(
    exhibitors.flatMap((e) => [accounts[e.id]?.handle, ...xHandlesOf(curated[e.id]), ...(curated[e.id]?.xUnverified ?? [])]).filter(Boolean) as string[],
  ),
].sort();
const KW = "(ワンフェス OR WF2027 OR WF OR 頒布 OR 新作 OR お品書き OR 卓番 OR 当日版権 OR 許諾 OR 予約 OR 円)";
const BATCH = 16;
const hashSearches: [string, number, string][] = [
  [`#WF2027W since:${since}`, full ? 60 : 15, "hash"],
  [`#ワンフェス2027冬 since:${since}`, full ? 40 : 10, "hash"],
  [`#WF2027冬 since:${since}`, full ? 30 : 8, "hash"],
  [`ワンフェス2027冬 since:${since}`, full ? 40 : 10, "kw"],
  [`(ワンフェス OR WF2027) (頒布 OR 新作 OR 販売 OR 円 OR 価格 OR 卓番 OR お品書き) since:${since}`, full ? 40 : 12, "kw"],
];
const searches: [string, number, string][] = skip.has("hash") ? [] : hashSearches;
// --exclude-handles=<file.json> (array of handles already covered by an earlier run)
const exclFile = args.find((a) => a.startsWith("--exclude-handles="))?.split("=")[1];
const excluded = new Set<string>(exclFile && fs.existsSync(exclFile) ? (JSON.parse(fs.readFileSync(exclFile, "utf8")) as string[]).map((h) => h.toLowerCase()) : []);
const fromHandles = skip.has("from") ? [] : handles.filter((h) => !excluded.has(h.toLowerCase()));
fs.writeFileSync(path.join(dir, "handles.json"), JSON.stringify(fromHandles));
// Accounts whose history has not been searched yet get a full backfill (since October); the rest only recent posts.
// Curated handles (e.g. a booth-sharer added by hand) are tracked in x-backfill.json instead of x-accounts.json.
const xBackfill = readJson<Record<string, boolean>>(files.xBackfill, {});
const fresh = new Set(
  full
    ? []
    : [
        ...Object.values(accounts)
          .filter((a) => !a.backfilled)
          .map((a) => a.handle.toLowerCase()),
        ...curatedHandles(curated).filter((h) => xBackfill[h] !== true),
      ],
);
const groups: [string[], string, number][] = [
  [fromHandles.filter((h) => fresh.has(h.toLowerCase())), "2026-10-01", 4],
  [fromHandles.filter((h) => !fresh.has(h.toLowerCase())), since, full ? 4 : 2],
];
for (const [list, from, pages] of groups) {
  for (let i = 0; i < list.length; i += BATCH) {
    const group = list.slice(i, i + BATCH).map((h) => `from:${h}`).join(" OR ");
    // X allows 50 searches / 15 min: a few pages (most recent matching posts per 16 accounts) is enough.
    searches.push([`(${group}) ${KW} since:${from}`, pages, "from"]);
  }
}

const plan = { createdAt: new Date().toISOString(), mode: full ? "full" : "daily", since, typeahead, searches };
fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan));
console.error(`plan: ${typeahead.length} suggestion lookups, ${searches.length} searches (${handles.length} accounts), since ${since}`);
console.log(dir);
