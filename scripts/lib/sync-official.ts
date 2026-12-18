import type { ExhibitorRecord, Meta, NewsItem, UpdateEvent, ZoneKey } from "../../src/lib/types";
import type { ParsedDealer } from "./dealer-pdf";
import { makeId, matchKey, nameSimilarity } from "./normalize";
import {
  discoverDealerPdfs,
  fetchDealerSearch,
  fetchOfficialList,
  fetchOfficialNews,
  SPECIAL_SITE,
  type SearchEntry,
} from "./official";

const MAX_UPDATES = 12;

export function pushUpdate(rec: ExhibitorRecord, ev: UpdateEvent, countsAsNews = true) {
  rec.updates = [ev, ...(rec.updates ?? [])].slice(0, MAX_UPDATES);
  if (countsAsNews && (!rec.lastUpdated || rec.lastUpdated < ev.at)) rec.lastUpdated = ev.at;
}

interface Ctx {
  exhibitors: ExhibitorRecord[];
  meta: Meta;
  today: string;
  nowIso: string;
  log: (msg: string) => void;
}

/** Merge a freshly parsed official list into the dataset. */
export function mergeParsedList(ctx: Ctx, parsed: ParsedDealer[]) {
  const { exhibitors, today, nowIso, log } = ctx;
  const initialImport = exhibitors.length === 0;
  const byId = new Map(exhibitors.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const added: ExhibitorRecord[] = [];
  const parsedIds = new Set(parsed.map((p) => makeId(p.name, p.zone)));

  for (const d of parsed) {
    let id = makeId(d.name, d.zone);
    let rec = byId.get(id);
    if (!rec) {
      // Possible rename: a record in the same zone that disappeared and has a very similar name.
      const candidates = exhibitors.filter((e) => !seen.has(e.id) && e.zone === d.zone && !parsedIds.has(e.id));
      const best = candidates
        .map((e) => ({ e, s: nameSimilarity(e.name, d.name) }))
        .sort((a, b) => b.s - a.s)[0];
      if (best && best.s >= 0.9) {
        rec = best.e;
        log(`rename detected: "${rec.name}" -> "${d.name}"`);
        id = rec.id;
      }
    }
    if (rec) {
      const before = JSON.stringify([rec.name, rec.zone, rec.days, rec.halls, rec.categories]);
      rec.name = d.name;
      rec.zone = d.zone;
      rec.days = d.days;
      rec.halls = d.halls;
      rec.categories = d.categories;
      rec.kana = d.kana;
      rec.order = d.order;
      rec.section = d.section;
      rec.lastSeen = today;
      if (rec.withdrawn) {
        rec.withdrawn = false;
        pushUpdate(rec, { at: nowIso, type: "official", summary: { ja: "出展者リストに再掲載", en: "Back on the official list" } });
      }
      const after = JSON.stringify([rec.name, rec.zone, rec.days, rec.halls, rec.categories]);
      if (before !== after && !initialImport) {
        pushUpdate(rec, { at: nowIso, type: "official", summary: { ja: "公式リストの情報が更新", en: "Official list details changed" } });
      }
    } else {
      rec = {
        id,
        name: d.name,
        zone: d.zone,
        days: d.days,
        halls: d.halls,
        categories: d.categories,
        kana: d.kana,
        order: d.order,
        section: d.section,
        firstSeen: today,
        lastSeen: today,
        updates: [],
      };
      if (!initialImport) {
        pushUpdate(rec, { at: nowIso, type: "added", summary: { ja: "新しく出展者リストに追加", en: "Newly added to the exhibitor list" } });
        added.push(rec);
      }
      exhibitors.push(rec);
      byId.set(id, rec);
    }
    if (d.booth) setBooth(ctx, rec, d.booth);
    seen.add(rec.id);
  }

  log(`official list merged: ${parsed.length} parsed, ${added.length} new`);
  return { added };
}

/** Mark exhibitors that were in neither the PDF nor the official search this run as withdrawn. */
export function markWithdrawn(ctx: Ctx) {
  let n = 0;
  for (const e of ctx.exhibitors) {
    if (e.lastSeen < ctx.today && !e.withdrawn) {
      e.withdrawn = true;
      n++;
      pushUpdate(e, { at: ctx.nowIso, type: "official", summary: { ja: "公式リストから削除", en: "Removed from the official list" } }, false);
    }
  }
  ctx.log(`withdrawn: ${n}`);
}

function setBooth(ctx: Ctx, rec: ExhibitorRecord, booth: string) {
  rec.official ??= {};
  if (rec.official.booth === booth) return;
  const had = rec.official.booth;
  rec.official.booth = booth;
  rec.official.hall = Number(booth.split("-")[0]) || undefined;
  pushUpdate(
    rec,
    {
      at: ctx.nowIso,
      type: "booth",
      summary: had
        ? { ja: `ブース番号が変更: ${had} → ${booth}`, en: `Booth changed: ${had} → ${booth}` }
        : { ja: `ブース番号が決定: ${booth}`, en: `Booth assigned: ${booth}` },
    },
    false,
  );
}

const zonesForKind: Record<SearchEntry["kind"], ZoneKey[]> = {
  general: ["general", "adult"],
  corporate: ["corporate", "ultra"],
};

/** Apply the official dealer search (booth numbers, images, licensed titles). */
export function mergeDealerSearch(ctx: Ctx, entries: SearchEntry[]) {
  const { exhibitors, today, nowIso, log } = ctx;
  const byKey = new Map<string, ExhibitorRecord[]>();
  for (const e of exhibitors) {
    const k = matchKey(e.name);
    byKey.set(k, [...(byKey.get(k) ?? []), e]);
  }
  const used = new Set<string>();
  const unmatched: SearchEntry[] = [];
  let changed = 0;

  for (const entry of entries) {
    const zones = zonesForKind[entry.kind];
    let rec = (byKey.get(matchKey(entry.name)) ?? []).find((e) => zones.includes(e.zone) && !used.has(e.id));
    if (!rec) {
      const best = exhibitors
        .filter((e) => zones.includes(e.zone) && !used.has(e.id))
        .map((e) => ({ e, s: nameSimilarity(e.name, entry.name) }))
        .sort((a, b) => b.s - a.s)[0];
      if (best && best.s >= 0.86) rec = best.e;
    }
    if (!rec) {
      unmatched.push(entry);
      continue;
    }
    used.add(rec.id);
    rec.official ??= {};
    const o = rec.official;
    o.sourceUrl = entry.sourceUrl;
    if (entry.booth) setBooth(ctx, rec, entry.booth);
    if (entry.image && o.image !== entry.image) {
      const first = !o.image;
      o.image = entry.image;
      pushUpdate(rec, {
        at: nowIso,
        type: "official",
        summary: first ? { ja: "公式サイトに出展画像が掲載", en: "Official exhibit image published" } : { ja: "公式の出展画像が更新", en: "Official exhibit image updated" },
        url: entry.sourceUrl,
      });
      changed++;
    }
    const newTitles = entry.titles.filter((t) => !(o.titles ?? []).includes(t));
    if (entry.titles.length && (newTitles.length || (o.titles ?? []).length !== entry.titles.length)) {
      o.titles = entry.titles;
      if (newTitles.length)
        pushUpdate(rec, {
          at: nowIso,
          type: "official",
          summary: {
            ja: `当日版権タイトル: ${newTitles.slice(0, 3).join("、")}${newTitles.length > 3 ? " ほか" : ""}`,
            en: `Licensed titles: ${newTitles.slice(0, 3).join(", ")}${newTitles.length > 3 ? " and more" : ""}`,
          },
          url: entry.sourceUrl,
        });
      changed++;
    }
    if (entry.genres.length) o.genres = entry.genres;
    rec.lastSeen = today;
  }

  // Exhibitors listed on the official search but not in the PDF are new additions.
  for (const entry of unmatched) {
    const zone: ZoneKey =
      entry.kind === "corporate" ? "corporate" : entry.genres.some((g) => g.includes("成人")) ? "adult" : "general";
    const id = makeId(entry.name, zone);
    if (exhibitors.some((e) => e.id === id)) continue;
    const rec: ExhibitorRecord = {
      id,
      name: entry.name,
      zone,
      days: "both",
      halls: entry.hall ? String(entry.hall) : zone === "corporate" ? "7-8" : "",
      categories: [],
      kana: "",
      order: 9999,
      section: entry.kind === "corporate" ? "企業ディーラー（公式検索）" : "一般ディーラー（公式検索）",
      firstSeen: today,
      lastSeen: today,
      official: { sourceUrl: entry.sourceUrl, image: entry.image, titles: entry.titles, genres: entry.genres },
      updates: [],
    };
    if (entry.booth) setBooth(ctx, rec, entry.booth);
    pushUpdate(rec, { at: nowIso, type: "added", summary: { ja: "公式ディーラー検索に新規掲載", en: "Newly listed on the official dealer search" }, url: entry.sourceUrl });
    exhibitors.push(rec);
  }
  log(`dealer search merged: ${entries.length} entries, ${changed} changed, ${unmatched.length} unmatched (added as new)`);
}

export async function syncOfficial(ctx: Ctx & { news: NewsItem[]; force?: boolean }) {
  const { meta, log } = ctx;
  meta.lastOfficialCheck = ctx.nowIso;

  // 1) Dealer list PDF
  let pdfMerged = false;
  let searchOk = false;
  try {
    const links = await discoverDealerPdfs();
    log(`dealer PDFs: ${links.map((l) => l.label).join(", ") || "none"}`);
    if (links.length) {
      const lists = await fetchOfficialList(links);
      for (const list of lists) {
        const key = `pdf:${list.source.label}`;
        const prev = meta.sources[key];
        if (!ctx.force && prev?.hash === list.hash && ctx.exhibitors.length) {
          log(`PDF unchanged: ${list.source.label}`);
          continue;
        }
        if (list.dealers.length < 100) {
          log(`PDF parse looks wrong (${list.dealers.length} dealers), skipping merge`);
          continue;
        }
        for (const w of list.warnings.slice(0, 20)) log(`  parser warning: ${w}`);
        mergeParsedList(ctx, list.dealers);
        pdfMerged = true;
        meta.sources[key] = { url: list.source.url, hash: list.hash, fetchedAt: ctx.nowIso, label: list.source.label };
        meta.boothNumbersPublished = list.boothNumbersPublished || list.dealers.some((d) => d.booth);
        meta.listCreatedLabel = list.createdLabel;
      }
    }
  } catch (err) {
    log(`dealer PDF sync failed: ${String(err)}`);
  }

  // 2) Official dealer search (booth numbers, images, licensed titles)
  try {
    const entries = await fetchDealerSearch(SPECIAL_SITE);
    searchOk = true;
    meta.officialSearchAvailable = entries.length > 0;
    if (entries.length) {
      mergeDealerSearch(ctx, entries);
      meta.boothNumbersPublished = meta.boothNumbersPublished || entries.some((e) => /^\d+-\d+-\d+$/.test(e.booth ?? ""));
    } else log("official dealer search not published yet");
  } catch (err) {
    log(`dealer search sync failed: ${String(err)}`);
  }

  // Withdrawals are only decided when we have a complete fresh view of the official list.
  if (pdfMerged && searchOk) markWithdrawn(ctx);

  // 3) Official news
  try {
    const items = await fetchOfficialNews();
    if (items.length) {
      ctx.news.splice(0, ctx.news.length, ...items);
      log(`official news: ${items.length} items, latest "${items[0].title}"`);
    }
  } catch (err) {
    log(`news sync failed: ${String(err)}`);
  }
}
