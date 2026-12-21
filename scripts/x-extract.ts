/**
 * AI extraction helpers for X sale posts, and the check of artists the X scan found.
 *
 *   npx tsx scripts/x-extract.ts prep <outDir> [chunks]   → writes chunk-N.json (posts not yet extracted) and
 *                                                           artists.json (artist finds not yet checked)
 *   npx tsx scripts/x-extract.ts merge <outDir>           → merges result-N.json into data/x-items.json / data/x-sells.json
 *                                                           and artists-result.json into data/x-artists.json
 *
 * A chunk lists exhibitors with their WF2027 sale/licence posts. An extractor (a Claude agent or the
 * nightly task) writes result-N.json:
 *   { "items": { "<postId>": { "items": [{ "name", "price"?, "qty"?, "note"? }], "summary": { "ja", "en" } } },
 *     "sells": { "<exhibitorId>": { "ja": "…", "en": "…" } } }
 *
 * artists.json lists posts in which the scan read that an artist's works are sold at an exhibitor's table
 * (credited prototype 原型, consignment 委託, shared table 合同卓 / 間借り). The checker writes artists-result.json:
 *   { "<exhibitorId>": { "<handle>": { "ok": true | false, "kind"?: "prototype" | "consign" | "shared",
 *                                      "name"?: "…", "works"?: { "ja": "…", "en": "…" } } } }
 */
import fs from "node:fs";
import path from "node:path";
import { ARTISTS_FILE, loadAutoArtists } from "./lib/artists";
import { DATA_DIR, loadExhibitors, readJson, writeJson } from "./lib/store";
import type { ArtistKind, WfPost } from "../src/lib/types";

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
  // Artist finds not checked yet: one entry per find, with the post the scan read it from.
  const artists = Object.entries(loadAutoArtists()).flatMap(([id, list]) =>
    list
      .filter((a) => !a.judged)
      .map((a) => ({ exhibitorId: id, exhibitor: names.get(id), handle: a.handle, name: a.name, found: `${a.kind} (${a.via === "host" ? "named in the exhibitor's post" : "the artist's post names the exhibitor's table"})`, event: a.event, post: a.post, text: a.text })),
  );
  if (artists.length) fs.writeFileSync(path.join(outDir, "artists.json"), JSON.stringify(artists, null, 1));
  else fs.rmSync(path.join(outDir, "artists.json"), { force: true });
  console.log(`${todo.length} exhibitors to extract → ${n} chunks in ${outDir}; ${artists.length} artist checks${artists.length ? " → artists.json" : ""}`);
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
  // Verdicts on artist finds: "ok" confirms (kind / name / works may be corrected), anything else rejects for good.
  const verdicts = readJson<Record<string, Record<string, { ok?: boolean; kind?: ArtistKind; name?: string; works?: { ja?: string; en?: string } }>>>(
    path.join(outDir, "artists-result.json"),
    {},
  );
  const found = loadAutoArtists();
  let na = 0;
  for (const [eid, byHandle] of Object.entries(verdicts)) {
    for (const [handle, v] of Object.entries(byHandle ?? {})) {
      const a = found[eid]?.find((x) => x.handle.toLowerCase() === handle.replace(/^@/, "").toLowerCase());
      if (!a || !v || typeof v.ok !== "boolean") continue;
      a.judged = v.ok ? "yes" : "no";
      if (v.ok) {
        if (v.kind === "prototype" || v.kind === "consign" || v.kind === "shared") a.kind = v.kind;
        if (v.name) a.name = String(v.name).slice(0, 40);
        if (v.works?.ja || v.works?.en) a.works = { ja: v.works.ja?.slice(0, 120), en: v.works.en?.slice(0, 160) };
      }
      na++;
    }
  }
  if (na) writeJson(ARTISTS_FILE, found);
  console.log(`merged ${ni} post extractions, ${ns} exhibitor summaries and ${na} artist checks`);
} else {
  console.error("usage: x-extract.ts prep|merge <dir> [chunks]");
  process.exit(1);
}
