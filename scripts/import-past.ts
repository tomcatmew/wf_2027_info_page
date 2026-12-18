/**
 * Import the official dealer search of previous Wonder Festivals (archive pages) and attach
 * each dealer's past booth, image and licensed titles to the matching WF2027W exhibitor.
 *
 *   npx tsx scripts/import-past.ts            # default: 26summer, 26winter
 *   npx tsx scripts/import-past.ts 25summer   # specific archives
 */
import path from "node:path";
import { fetchDealerSearch, type SearchEntry } from "./lib/official";
import { matchKey, nameSimilarity } from "./lib/normalize";
import { DATA_DIR, loadExhibitors, readJson, writeJson } from "./lib/store";
import type { PastAppearance, ZoneKey } from "../src/lib/types";

const EVENTS: Record<string, string> = {
  "26summer": "WF2026S",
  "26winter": "WF2026W",
  "25summer": "WF2025S",
  "25winter": "WF2025W",
};

/** WF2026W (February) comes before WF2026S (July). */
export function eventOrder(event: string): number {
  const m = event.match(/(\d{4})([WS])/);
  return m ? Number(m[1]) + (m[2] === "S" ? 0.5 : 0) : 0;
}

const archives = process.argv.slice(2).length ? process.argv.slice(2) : ["26summer", "26winter"];
const file = path.join(DATA_DIR, "past.json");
const past = readJson<Record<string, PastAppearance[]>>(file, {});
const exhibitors = loadExhibitors();
const byKey = new Map<string, typeof exhibitors>();
for (const e of exhibitors) byKey.set(matchKey(e.name), [...(byKey.get(matchKey(e.name)) ?? []), e]);

const zonesForKind: Record<SearchEntry["kind"], ZoneKey[]> = {
  general: ["general", "adult"],
  corporate: ["corporate", "ultra"],
};

for (const archive of archives) {
  const event = EVENTS[archive] ?? archive;
  const base = `https://wonfes.jp/specialsite/archive/${archive}/`;
  console.log(`crawling ${base}`);
  const entries = await fetchDealerSearch(base, 120);
  console.log(`  ${entries.length} entries`);
  let matched = 0;
  for (const entry of entries) {
    const zones = zonesForKind[entry.kind];
    let rec = (byKey.get(matchKey(entry.name)) ?? []).find((e) => zones.includes(e.zone)) ?? byKey.get(matchKey(entry.name))?.[0];
    if (!rec) {
      const best = exhibitors
        .filter((e) => zones.includes(e.zone))
        .map((e) => ({ e, s: nameSimilarity(e.name, entry.name) }))
        .sort((a, b) => b.s - a.s)[0];
      if (best && best.s >= 0.9) rec = best.e;
    }
    if (!rec) continue;
    matched++;
    const list = (past[rec.id] ??= []).filter((p) => p.event !== event);
    list.push({
      event,
      booth: entry.booth,
      image: entry.image,
      titles: entry.titles.length ? entry.titles : undefined,
      genres: entry.genres.length ? entry.genres : undefined,
      url: entry.sourceUrl,
    });
    past[rec.id] = list.sort((a, b) => eventOrder(b.event) - eventOrder(a.event));
  }
  console.log(`  matched ${matched} to WF2027W exhibitors`);
}

writeJson(file, past);
console.log(`past appearances for ${Object.keys(past).length} exhibitors written to data/past.json`);
