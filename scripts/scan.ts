/**
 * Nightly scanner.
 *
 *   npm run scan                 # official sources + websites + X (when configured)
 *   npm run scan -- --only=official
 *   npm run scan -- --skip=x,web --force
 *
 * Environment:
 *   X_BEARER_TOKEN        official X API v2 bearer token (enables X scanning through the API)
 *   X_RSS_URL_TEMPLATE    alternative: RSS feed per handle, e.g. https://rsshub.example.com/twitter/user/{handle}
 *   X_TWEET_BUDGET        max accounts whose posts are fetched per run (default 150)
 *   WEB_SCAN_LIMIT        max websites checked per run (default 400)
 */
import { syncOfficial } from "./lib/sync-official";
import { scanWebsites } from "./lib/web";
import { scanX } from "./lib/x";
import {
  files,
  loadCurated,
  loadExhibitors,
  loadMeta,
  loadNews,
  loadWebState,
  loadXState,
  todayJst,
  writeJson,
  xHandlesOf,
} from "./lib/store";

const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}`))?.split("=")[1];
const only = flag("only")?.split(",");
const skip = flag("skip")?.split(",") ?? [];
const force = args.includes("--force");
const run = (stage: string) => (!only || only.includes(stage)) && !skip.includes(stage);

const now = new Date();
const nowIso = now.toISOString();
const today = todayJst(now);
const lines: string[] = [];
const log = (msg: string) => {
  lines.push(msg);
  console.log(msg);
};

const exhibitors = loadExhibitors();
const curated = loadCurated();
const meta = loadMeta();
const news = loadNews();
const xState = loadXState();
const webState = loadWebState();
const ctx = { exhibitors, meta, today, nowIso, log };

if (run("official")) {
  log("== official sources");
  await syncOfficial({ ...ctx, news, force });
}
if (run("web")) {
  log("== exhibitor websites");
  await scanWebsites({ ...ctx, curated, state: webState });
}
if (run("x")) {
  log("== X (Twitter)");
  await scanX({ ...ctx, curated, state: xState });
}

exhibitors.sort((a, b) => sectionRank(a.section) - sectionRank(b.section) || a.order - b.order || a.name.localeCompare(b.name));
meta.lastScan = nowIso;
meta.counts = {
  total: exhibitors.filter((e) => !e.withdrawn).length,
  ...Object.fromEntries(
    ["general", "adult", "corporate", "ultra"].map((z) => [z, exhibitors.filter((e) => !e.withdrawn && e.zone === z).length]),
  ),
  sundayOnly: exhibitors.filter((e) => !e.withdrawn && e.days === "sun").length,
  withX: exhibitors.filter((e) => !e.withdrawn && xHandlesOf(curated[e.id]).length).length,
  withBooth: exhibitors.filter((e) => !e.withdrawn && e.official?.booth).length,
};

const changed = [
  writeJson(files.exhibitors, exhibitors),
  writeJson(files.news, news),
  writeJson(files.xState, xState),
  writeJson(files.webState, webState),
];
// meta.lastScan always changes; only persist meta when something else changed or on --force
if (changed.some(Boolean) || force) writeJson(files.meta, meta);

const newToday = exhibitors.filter((e) => e.updates?.some((u) => u.at === nowIso && u.type === "added")).length;
const updatedToday = exhibitors.filter((e) => e.lastUpdated === nowIso).length;
log(`== done: ${meta.counts.total} exhibitors, ${newToday} new, ${updatedToday} with new info, data changed: ${changed.some(Boolean)}`);

function sectionRank(section: string): number {
  const s = section.normalize("NFKC");
  if (s.includes("ウルトラ")) return 6;
  if (s.includes("企業")) return 5;
  if (s.includes("日曜")) return s.includes("成人") ? 4 : 3;
  if (s.includes("成人")) return 2;
  if (s.includes("一般")) return 1;
  return 7;
}
