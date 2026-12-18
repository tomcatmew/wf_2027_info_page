"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, DoorOpen, Heart, Info, ListFilter, Search } from "lucide-react";
import { ZONES } from "@/lib/constants";
import { useFavorites } from "@/lib/favorites";
import { normalizeSearch, type IndexedExhibitor } from "@/lib/search";
import type { DaysKey, ZoneKey } from "@/lib/types";
import { useExhibitorData } from "@/lib/useData";
import { DetailModal } from "./DetailModal";
import { ExhibitorRow } from "./ExhibitorCard";
import { useI18n } from "./I18nProvider";

/** Map regions: each is a zone/day combination drawn on the hall outline. */
type RegionKey = "corporate" | "ultra" | "general-both" | "adult-both" | "adult-sun" | "general-sun";

const REGION_MATCH: Record<RegionKey, (e: IndexedExhibitor) => boolean> = {
  corporate: (e) => e.zone === "corporate",
  ultra: (e) => e.zone === "ultra",
  "general-both": (e) => e.zone === "general" && e.days === "both",
  "adult-both": (e) => e.zone === "adult" && e.days === "both",
  "adult-sun": (e) => e.zone === "adult" && e.days === "sun",
  "general-sun": (e) => e.zone === "general" && e.days === "sun",
};

const REGION_FILTER: Record<RegionKey, { zone: ZoneKey; day?: DaysKey }> = {
  corporate: { zone: "corporate" },
  ultra: { zone: "ultra" },
  "general-both": { zone: "general", day: "both" },
  "adult-both": { zone: "adult", day: "both" },
  "adult-sun": { zone: "adult", day: "sun" },
  "general-sun": { zone: "general", day: "sun" },
};

function regionOf(e: IndexedExhibitor): RegionKey {
  if (e.zone === "corporate") return "corporate";
  if (e.zone === "ultra") return "ultra";
  if (e.zone === "adult") return e.days === "sun" ? "adult-sun" : "adult-both";
  return e.days === "sun" ? "general-sun" : "general-both";
}

// Hall geometry (viewBox 0 0 1120 470). Halls 8..1 from left to right like the official area map.
const HALL_W = 125;
const TOP = 70;
const H = 240;
const HALL_X: Record<number, number> = { 8: 15, 7: 140, 6: 295, 5: 420, 4: 545, 3: 715, 2: 840, 1: 965 };

interface RegionShape {
  key: RegionKey;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  hatch?: boolean;
  label: { ja: string; en: string };
  sub?: { ja: string; en: string };
}

const STRIP = 34; // adult strip width inside hall 2

const REGIONS: RegionShape[] = [
  { key: "corporate", x: HALL_X[8], y: TOP, w: HALL_W * 2, h: H, fill: "#bfdbfe", label: { ja: "企業ゾーン", en: "Corporate zone" }, sub: { ja: "2日間オープン", en: "Open both days" } },
  { key: "ultra", x: HALL_X[7] + 12, y: TOP + H - 78, w: HALL_W - 24, h: 66, fill: "#ddd6fe", label: { ja: "ウルトラ怪獣WF", en: "Ultra Kaiju WF" } },
  { key: "general-both", x: HALL_X[6], y: TOP, w: HALL_X[2] - HALL_X[6] + STRIP, h: H, fill: "#a7f3d0", label: { ja: "2日間オープン 一般ゾーン", en: "General zone · open both days" } },
  { key: "adult-both", x: HALL_X[2], y: TOP + 30, w: STRIP, h: 92, fill: "#a7f3d0", hatch: true, label: { ja: "成人", en: "19+" } },
  { key: "adult-sun", x: HALL_X[2], y: TOP, w: STRIP, h: 30, fill: "#fed7aa", hatch: true, label: { ja: "成人(日)", en: "19+ Sun" } },
  { key: "general-sun", x: HALL_X[2] + STRIP, y: TOP, w: HALL_W * 2 - STRIP, h: H, fill: "#fed7aa", label: { ja: "日曜のみ 一般ゾーン", en: "General zone · Sunday only" } },
];

export function VenueMap() {
  const { t, lang } = useI18n();
  const sp = useSearchParams();
  const { data, list, byId } = useExhibitorData();
  const favs = useFavorites();
  const favSet = useMemo(() => new Set(favs.ids), [favs.ids]);
  const [region, setRegion] = useState<RegionKey | null>(null);
  const [hall, setHall] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(() => sp.get("focus"));
  const [favHighlight, setFavHighlight] = useState(true);

  const active = useMemo(() => list.filter((e) => !e.withdrawn), [list]);
  const boothsPublished = useMemo(() => active.some((e) => e.booth), [active]);

  // Focus an exhibitor from ?focus=<id>
  useEffect(() => {
    if (!focusId) return;
    const e = byId.get(focusId);
    if (!e) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deriving initial selection from loaded data
    setRegion(regionOf(e));
    if (e.hall) setHall(e.hall);
  }, [focusId, byId]);

  const regionCounts = useMemo(() => {
    const m = new Map<RegionKey, { n: number; fav: number }>();
    for (const e of active) {
      const r = regionOf(e);
      const c = m.get(r) ?? { n: 0, fav: 0 };
      c.n++;
      if (favSet.has(e.id)) c.fav++;
      m.set(r, c);
    }
    return m;
  }, [active, favSet]);

  const hallCounts = useMemo(() => {
    const m = new Map<number, { n: number; fav: number }>();
    for (const e of active) {
      if (!e.hall) continue;
      const c = m.get(e.hall) ?? { n: 0, fav: 0 };
      c.n++;
      if (favSet.has(e.id)) c.fav++;
      m.set(e.hall, c);
    }
    return m;
  }, [active, favSet]);

  const panelList = useMemo(() => {
    let res = active;
    if (hall) res = res.filter((e) => e.hall === hall);
    else if (region) res = res.filter(REGION_MATCH[region]);
    else res = favHighlight ? res.filter((e) => favSet.has(e.id)) : [];
    const terms = q.split(/\s+/).map(normalizeSearch).filter(Boolean);
    if (terms.length) res = res.filter((e) => terms.every((tm) => e._hay.includes(tm)));
    const sorted = [...res].sort((a, b) => a._boothKey - b._boothKey || a.rank - b.rank);
    if (focusId) {
      const i = sorted.findIndex((e) => e.id === focusId);
      if (i > 0) sorted.unshift(...sorted.splice(i, 1));
    }
    return sorted;
  }, [active, hall, region, q, favSet, favHighlight, focusId]);

  const select = useCallback((r: RegionKey) => {
    setRegion(r);
    setHall(null);
    setFocusId(null);
    // On narrow screens the list is below the map: bring it into view.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setTimeout(() => document.getElementById("map-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }, []);

  const filterHref = region
    ? `/${lang}?zone=${REGION_FILTER[region].zone}${REGION_FILTER[region].day ? `&day=${REGION_FILTER[region].day}` : ""}${REGION_FILTER[region].zone === "adult" ? "&adult=1" : ""}`
    : hall
      ? `/${lang}?hall=${hall}`
      : `/${lang}`;

  const panelTitle = hall
    ? t("map.hallView", { h: hall })
    : region
      ? t("map.zonePanel", { z: REGIONS.find((r) => r.key === region)!.label[lang], n: regionCounts.get(region)?.n ?? 0 })
      : favHighlight && favs.ids.length
        ? t("map.favCount", { n: favs.ids.length })
        : t("map.select");

  const openEx = openId ? (byId.get(openId) ?? null) : null;
  const idx = openId ? panelList.findIndex((e) => e.id === openId) : -1;

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{t("map.title")}</h1>
          <p className="mt-1 max-w-3xl text-sm text-zinc-500 dark:text-zinc-400">{t("map.intro")}</p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-4 accent-rose-500" checked={favHighlight} onChange={(e) => setFavHighlight(e.target.checked)} />
          <Heart className="size-4 text-rose-500" /> {t("map.favOnly")}
        </label>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px] xl:grid-cols-[1fr_420px]">
        <div className="space-y-4">
          <div className="card-surface overflow-x-auto p-3 sm:p-5">
            {hall && boothsPublished ? (
              <HallView
                hall={hall}
                list={active.filter((e) => e.hall === hall)}
                favSet={favSet}
                favHighlight={favHighlight}
                focusId={focusId}
                query={q}
                onOpen={setOpenId}
                onBack={() => setHall(null)}
              />
            ) : (
              <svg viewBox="0 0 1110 470" className="min-w-[640px]" role="img" aria-label={t("map.title")}>
                <defs>
                  <pattern id="hatch-green" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="8" height="8" fill="#a7f3d0" />
                    <rect width="3.5" height="8" fill="#10b981" opacity="0.55" />
                  </pattern>
                  <pattern id="hatch-orange" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="8" height="8" fill="#fed7aa" />
                    <rect width="3.5" height="8" fill="#f97316" opacity="0.6" />
                  </pattern>
                </defs>
                {/* Hall outlines */}
                {Object.entries(HALL_X).map(([h, x]) => {
                  const hn = Number(h);
                  const hc = hallCounts.get(hn);
                  return (
                    <g key={h}>
                      <rect x={x} y={TOP} width={HALL_W} height={H} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.5} />
                      <text
                        x={x + HALL_W / 2}
                        y={TOP - 14}
                        textAnchor="middle"
                        className={`fill-current text-[15px] font-bold ${boothsPublished ? "cursor-pointer" : ""}`}
                        onClick={() => boothsPublished && (setHall(hn), setRegion(null))}
                      >
                        {h}
                        <tspan className="text-[11px] font-semibold opacity-60">hall</tspan>
                        {boothsPublished && hc ? <tspan className="text-[11px] opacity-60"> ({hc.n})</tspan> : null}
                      </text>
                    </g>
                  );
                })}
                {/* Zone regions */}
                {REGIONS.map((r) => {
                  const c = regionCounts.get(r.key);
                  const selected = region === r.key;
                  const small = r.w < 60;
                  return (
                    <g
                      key={r.key}
                      role="button"
                      tabIndex={0}
                      aria-label={`${r.label[lang]} (${c?.n ?? 0})`}
                      onClick={() => select(r.key)}
                      onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && select(r.key)}
                      className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[4]"
                    >
                      <rect
                        x={r.x}
                        y={r.y}
                        width={r.w}
                        height={r.h}
                        rx={r.key === "ultra" ? 10 : 2}
                        fill={r.hatch ? (r.key === "adult-sun" ? "url(#hatch-orange)" : "url(#hatch-green)") : r.fill}
                        fillOpacity={selected ? 1 : 0.85}
                        stroke={selected ? "#f97316" : "#ffffff"}
                        strokeWidth={selected ? 4 : 1.5}
                        className="transition-[fill-opacity] hover:[fill-opacity:1]"
                      />
                      {!small && (
                        <>
                          <text x={r.x + r.w / 2} y={r.y + r.h / 2 - (r.key === "ultra" ? 6 : 10)} textAnchor="middle" className="pointer-events-none fill-zinc-800 text-[15px] font-extrabold">
                            {r.label[lang]}
                          </text>
                          <text x={r.x + r.w / 2} y={r.y + r.h / 2 + (r.key === "ultra" ? 14 : 14)} textAnchor="middle" className="pointer-events-none fill-zinc-700 text-[13px] font-semibold">
                            {(c?.n ?? 0).toLocaleString()} {lang === "ja" ? "件" : "exhibitors"}
                            {r.sub ? ` · ${r.sub[lang]}` : ""}
                          </text>
                        </>
                      )}
                      {small && (
                        <text x={r.x + r.w / 2} y={r.y + r.h / 2 + 4} textAnchor="middle" className="pointer-events-none fill-zinc-800 text-[9px] font-bold">
                          {c?.n ?? 0}
                        </text>
                      )}
                      {favHighlight && !!c?.fav && (
                        <g className="pointer-events-none">
                          <circle cx={r.x + r.w - (small ? 4 : 18)} cy={r.y + (small ? 4 : 18)} r={small ? 9 : 14} fill="#f43f5e" />
                          <text x={r.x + r.w - (small ? 4 : 18)} y={r.y + (small ? 8 : 23)} textAnchor="middle" className="fill-white text-[11px] font-black">
                            {c.fav}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
                {/* Labels for the small adult strip */}
                <text x={HALL_X[2] + STRIP / 2} y={TOP + H + 18} textAnchor="middle" className="fill-rose-600 text-[11px] font-bold">
                  {lang === "ja" ? "成人向け" : "Adult 19+"}
                </text>
                <line x1={HALL_X[2] + STRIP / 2} y1={TOP + H + 6} x2={HALL_X[2] + STRIP / 2} y2={TOP + 124} stroke="#e11d48" strokeWidth={1} strokeDasharray="3 3" />
                {/* Day labels */}
                <g className="text-[11px] font-black">
                  <rect x={HALL_X[8] + 8} y={TOP + 8} width={58} height={18} rx={4} fill="#1d4ed8" />
                  <text x={HALL_X[8] + 37} y={TOP + 21} textAnchor="middle" className="fill-white">{t("map.sat")}</text>
                  <rect x={HALL_X[8] + 70} y={TOP + 8} width={58} height={18} rx={4} fill="#dc2626" />
                  <text x={HALL_X[8] + 99} y={TOP + 21} textAnchor="middle" className="fill-white">{t("map.sun")}</text>
                  <rect x={HALL_X[6] + 8} y={TOP + 8} width={58} height={18} rx={4} fill="#1d4ed8" />
                  <text x={HALL_X[6] + 37} y={TOP + 21} textAnchor="middle" className="fill-white">{t("map.sat")}</text>
                  <rect x={HALL_X[6] + 70} y={TOP + 8} width={58} height={18} rx={4} fill="#dc2626" />
                  <text x={HALL_X[6] + 99} y={TOP + 21} textAnchor="middle" className="fill-white">{t("map.sun")}</text>
                  <rect x={HALL_X[1] + 8} y={TOP + 8} width={58} height={18} rx={4} fill="#dc2626" />
                  <text x={HALL_X[1] + 37} y={TOP + 21} textAnchor="middle" className="fill-white">{t("map.sun")}</text>
                </g>
                {/* Concourse & entrance */}
                <rect x={10} y={TOP + H + 30} width={1090} height={34} rx={6} className="fill-zinc-200 dark:fill-zinc-800" />
                <rect x={HALL_X[5] - 10} y={TOP + H + 64} width={150} height={44} className="fill-zinc-300 dark:fill-zinc-700" />
                <text x={HALL_X[5] + 65} y={TOP + H + 91} textAnchor="middle" className="fill-zinc-700 text-[12px] font-bold dark:fill-zinc-200">
                  {t("map.entrance")}
                </text>
                <rect x={HALL_X[5] + 5} y={TOP + H + 108} width={120} height={36} className="fill-zinc-200 dark:fill-zinc-800" />
                <text x={HALL_X[5] + 65} y={TOP + H + 131} textAnchor="middle" className="fill-zinc-600 text-[11px] font-semibold dark:fill-zinc-300">
                  {t("map.plaza")}
                </text>
              </svg>
            )}
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
              <Info className="mt-0.5 size-4 shrink-0" />
              {boothsPublished ? t("map.intro") : t("map.boothPending")}
            </p>
            <div className="space-y-1 rounded-xl bg-zinc-500/5 p-3 text-xs text-zinc-600 dark:text-zinc-400">
              <p className="flex items-center gap-1.5">
                <DoorOpen className="size-3.5" /> {t("map.note1")}
              </p>
              <p>{t("map.note2")}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {(["general", "adult", "corporate", "ultra"] as ZoneKey[]).map((z) => (
                  <span key={z} className="inline-flex items-center gap-1">
                    <span className={`size-3 rounded-sm ${z === "general" ? "bg-emerald-300" : z === "adult" ? "bg-rose-300" : z === "corporate" ? "bg-blue-300" : "bg-violet-300"}`} />
                    {ZONES[z].short[lang]}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1">
                  <span className="size-3 rounded-sm bg-orange-200" /> {lang === "ja" ? "日曜のみ" : "Sunday only"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Side panel */}
        <aside id="map-panel" className="card-surface flex max-h-[80dvh] scroll-mt-20 flex-col overflow-hidden lg:sticky lg:top-20">
          <div className="space-y-3 border-b border-zinc-200 p-4 dark:border-white/10">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">{panelTitle}</h2>
              {(region || hall) && (
                <Link href={filterHref} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600">
                  <ListFilter className="size-3.5" /> {t("map.openList")}
                </Link>
              )}
            </div>
            {hall && (
              <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500" onClick={() => setHall(null)}>
                <ArrowLeft className="size-3.5" /> {t("map.back")}
              </button>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("map.searchIn")} className="input !py-2 !pl-9" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REGIONS.map((r) => (
                <button key={r.key} type="button" onClick={() => select(r.key)} className={`chip ${region === r.key && !hall ? "chip-on" : "chip-off"}`}>
                  {r.label[lang]} <span className="opacity-70">{regionCounts.get(r.key)?.n ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {!data && <div className="skeleton m-4 h-40" />}
            {data && panelList.length === 0 && <p className="p-6 text-center text-sm text-zinc-500">{region || hall ? t("toolbar.noResults") : t("map.select")}</p>}
            {panelList.slice(0, 300).map((e) => (
              <div key={e.id} className={e.id === focusId ? "bg-brand-500/10" : ""}>
                <ExhibitorRow e={e} onOpen={setOpenId} />
              </div>
            ))}
            {panelList.length > 300 && (
              <Link href={filterHref} className="block p-4 text-center text-sm font-semibold text-brand-600">
                +{(panelList.length - 300).toLocaleString()} · {t("map.openList")}
              </Link>
            )}
          </div>
        </aside>
      </div>
      {data && (
        <DetailModal
          exhibitor={openEx}
          baselineDate={data.meta.baselineDate}
          onClose={() => setOpenId(null)}
          onPrev={idx > 0 ? () => setOpenId(panelList[idx - 1].id) : undefined}
          onNext={idx >= 0 && idx < panelList.length - 1 ? () => setOpenId(panelList[idx + 1].id) : undefined}
        />
      )}
    </div>
  );
}

/** Booth-level layout of one hall, generated from booth numbers (hall-island-table). */
function HallView({
  hall,
  list,
  favSet,
  favHighlight,
  focusId,
  query,
  onOpen,
  onBack,
}: {
  hall: number;
  list: IndexedExhibitor[];
  favSet: Set<string>;
  favHighlight: boolean;
  focusId: string | null;
  query: string;
  onOpen: (id: string) => void;
  onBack: () => void;
}) {
  const { t, lang } = useI18n();
  const terms = query.split(/\s+/).map(normalizeSearch).filter(Boolean);
  const islands = useMemo(() => {
    const m = new Map<number, { table: number; e: IndexedExhibitor }[]>();
    for (const e of list) {
      const p = e.booth?.match(/^(\d+)-(\d+)-(\d+)$/);
      if (!p) continue;
      const isl = Number(p[2]);
      m.set(isl, [...(m.get(isl) ?? []), { table: Number(p[3]), e }]);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([n, ts]) => ({ n, tables: ts.sort((a, b) => a.table - b.table) }));
  }, [list]);
  const maxTables = Math.max(1, ...islands.map((i) => Math.max(...i.tables.map((t) => t.table))));
  const cellW = 22;
  const cellH = 14;
  const gap = 10;
  const width = Math.max(600, islands.length * (cellW + gap) + 40);
  const height = maxTables * cellH + 70;
  const color: Record<ZoneKey, string> = { general: "#6ee7b7", adult: "#fda4af", corporate: "#93c5fd", ultra: "#c4b5fd" };
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={onBack} className="btn-ghost !py-1.5 text-xs">
          <ArrowLeft className="size-3.5" /> {t("map.back")}
        </button>
        <h2 className="font-bold">{t("map.hallView", { h: hall })}</h2>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ minWidth: Math.min(width, 1400) }} role="img" aria-label={t("map.hallView", { h: hall })}>
        {islands.map((isl, i) => {
          const x = 20 + i * (cellW + gap);
          return (
            <g key={isl.n}>
              <text x={x + cellW / 2} y={24} textAnchor="middle" className="fill-current text-[10px] font-bold opacity-70">
                {isl.n}
              </text>
              {isl.tables.map(({ table, e }) => {
                const fav = favSet.has(e.id);
                const hit = terms.length > 0 && terms.every((tm) => e._hay.includes(tm));
                const dim = terms.length > 0 && !hit;
                return (
                  <g key={e.id} role="button" tabIndex={0} onClick={() => onOpen(e.id)} onKeyDown={(ev) => ev.key === "Enter" && onOpen(e.id)} className="cursor-pointer">
                    <title>{`${e.booth} ${e.name}`}</title>
                    <rect
                      x={x}
                      y={34 + (table - 1) * cellH}
                      width={cellW}
                      height={cellH - 2}
                      rx={2}
                      fill={favHighlight && fav ? "#f43f5e" : color[e.zone]}
                      opacity={dim ? 0.25 : 1}
                      stroke={e.id === focusId || hit ? "#f97316" : "transparent"}
                      strokeWidth={2.5}
                    />
                    <text x={x + cellW / 2} y={34 + (table - 1) * cellH + 9} textAnchor="middle" className="pointer-events-none fill-zinc-800 text-[7px] font-bold">
                      {table}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-xs text-zinc-500">
        {lang === "ja" ? "※ブース番号（ホール-島-卓）から自動生成した配置図です。実際の配置は公式会場図をご確認ください。" : "Generated from booth numbers (hall-row-table); check the official floor map for the exact layout."}
      </p>
    </div>
  );
}
