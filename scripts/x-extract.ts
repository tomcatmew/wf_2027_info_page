/**
 * AI extraction helpers for X sale posts.
 *
 *   npx tsx scripts/x-extract.ts prep <outDir> [chunks]   → writes chunk-N.json (posts not yet extracted)
 *   npx tsx scripts/x-extract.ts merge <outDir>           → merges result-N.json into data/x-items.json / data/x-sells.json
 *
 * A chunk lists exhibitors with their WF2027 sale/licence posts. An extractor (a Claude agent or the
 * nightly task) writes result-N.json:
 *   { "items": { "<postId>": { "items": [{ "name", "price"?, "qty"?, "note"? }], "summary": { "ja", "en" } } },
 *     "sells": { "<exhibitorId>": { "ja": "…", "en": "…" } } }
 */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, loadExhibitors, readJson, writeJson } from "./lib/store";
import type { WfPost } from "../src/lib/types";

const [cmd, outDirArg, chunksArg] = process.argv.slice(2);
const outDir = path.resolve(outDirArg ?? "x-extract");
const ITEMS = path.join(DATA_DIR, "x-items.json");
const SELLS = path.join(DATA_DIR, "x-sells.json");
const posts = readJson<Record<string, WfPost[]>>(path.join(DATA_DIR, "x-posts.json"), {});
const items = readJson<Record<string, { items?: WfPost["items"]; summary?: WfPost["summary"] }>>(ITEMS, {});
const sells = readJson<Record<string, { ja?: string; en?: string; posts?: string[] }>>(SELLS, {});

if (cmd === "prep") {
  const names = new Map(loadExhibitors().map((e) => [e.id, e.name]));
  const todo = Object.entries(posts)
    .map(([id, list]) => {
      const relevant = list.filter((p) => (p.kind === "sale" || p.kind === "license") && !items[p.id]);
      const stale = sells[id]?.posts?.join(",") !== list.map((p) => p.id).join(",");
      return relevant.length || (stale && list.some((p) => p.kind === "sale" || p.kind === "license"))
        ? {
            exhibitorId: id,
            name: names.get(id),
            posts: list
              .filter((p) => p.kind !== "other")
              .map((p) => ({ id: p.id, kind: p.kind, date: p.createdAt.slice(0, 10), text: p.text, prices: p.prices, qty: p.qty, extracted: !!items[p.id] })),
          }
        : null;
    })
    .filter(Boolean);
  const n = Math.max(1, Math.min(Number(chunksArg ?? 8), todo.length));
  fs.mkdirSync(outDir, { recursive: true });
  for (let i = 0; i < n; i++) fs.writeFileSync(path.join(outDir, `chunk-${i}.json`), JSON.stringify(todo.filter((_, j) => j % n === i), null, 1));
  console.log(`${todo.length} exhibitors to extract → ${n} chunks in ${outDir}`);
} else if (cmd === "merge") {
  let ni = 0, ns = 0;
  for (const f of fs.readdirSync(outDir).filter((f) => /^result-\d+\.json$/.test(f))) {
    const r = readJson<{ items?: typeof items; sells?: Record<string, { ja?: string; en?: string }> }>(path.join(outDir, f), {});
    for (const [pid, v] of Object.entries(r.items ?? {})) {
      if (!v || (!v.items?.length && !v.summary)) continue;
      items[pid] = {
        items: (v.items ?? []).filter((it) => it && it.name).slice(0, 12).map((it) => ({ name: String(it.name).slice(0, 80), ...(it.price ? { price: String(it.price).slice(0, 30) } : {}), ...(it.qty ? { qty: String(it.qty).slice(0, 30) } : {}), ...(it.note ? { note: String(it.note).slice(0, 80) } : {}) })),
        ...(v.summary ? { summary: { ja: v.summary.ja?.slice(0, 200), en: v.summary.en?.slice(0, 240) } } : {}),
      };
      ni++;
    }
    for (const [eid, v] of Object.entries(r.sells ?? {})) {
      if (!v || (!v.ja && !v.en)) continue;
      // Skip empty "nothing announced" summaries.
      if (/no wf details|no sales at wf|not participating|WF(?:での)?(?:販売|出展)?(?:情報)?なし|^\(?(?:no|none)\b/i.test(`${v.ja ?? ""} ${v.en ?? ""}`)) continue;
      sells[eid] = { ja: v.ja?.slice(0, 200), en: v.en?.slice(0, 240), posts: (posts[eid] ?? []).map((p) => p.id) };
      ns++;
    }
  }
  writeJson(ITEMS, items);
  writeJson(SELLS, sells);
  console.log(`merged ${ni} post extractions and ${ns} exhibitor summaries`);
} else {
  console.error("usage: x-extract.ts prep|merge <dir> [chunks]");
  process.exit(1);
}
