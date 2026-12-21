import { NEW_DAYS, UPDATED_DAYS } from "./constants";
import type { DaysKey, Exhibitor, ZoneKey } from "./types";

/** Normalize text for search: NFKC, lowercase, katakana → hiragana, remove spaces/punctuation. */
export function normalizeSearch(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・･\-‐―－ー_.,，、。/／\\()（）「」『』【】[\]!！?？~〜～:：;；'"’”&＆+*＊#＃|｜]/g, "");
}

export interface IndexedExhibitor extends Exhibitor {
  _hay: string;
  _isNew: boolean;
  _isUpdated: boolean;
  _boothKey: number;
  _halls: number[];
  _hasImage: boolean;
  _cover?: { src: string; kind: "product" | "official" | "past" | "avatar"; event?: string };
  _hasSale: boolean;
  _latestPost?: string;
  _prices: string[];
}

export function hallsOf(e: Exhibitor): number[] {
  if (e.hall) return [e.hall];
  const m = e.halls.match(/^(\d+)(?:-(\d+))?$/);
  if (!m) return [];
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

export function boothKey(booth?: string): number {
  const m = booth?.match(/^(\d+)-(\d+)-(\d+)$/);
  if (!m) return Number.MAX_SAFE_INTEGER;
  return Number(m[1]) * 1_000_000 + Number(m[2]) * 1_000 + Number(m[3]);
}

const DAY = 86_400_000;

export function computeLabels(e: Exhibitor, baselineDate: string, now = Date.now()) {
  const isNew = e.firstSeen > baselineDate && now - Date.parse(`${e.firstSeen}T00:00:00+09:00`) <= NEW_DAYS * DAY;
  const isUpdated = !!e.lastUpdated && now - Date.parse(e.lastUpdated) <= UPDATED_DAYS * DAY;
  return { isNew, isUpdated };
}

/** Small/large variants of an X media URL. */
export function xImg(url: string, size: "small" | "medium" | "large" = "small"): string {
  return /pbs\.twimg\.com\/media\//.test(url) ? `${url.split("?")[0]}?name=${size}` : url;
}

export function coverOf(e: Exhibitor): IndexedExhibitor["_cover"] {
  if (e.thumb) return { src: xImg(e.thumb.src, "small"), kind: "product" };
  if (e.image) return { src: e.image, kind: "official" };
  const past = e.past?.find((p) => p.image);
  if (past?.image) return { src: past.image, kind: "past", event: past.event };
  if (e.avatar) return { src: e.avatar, kind: "avatar" };
  return undefined;
}

export function indexExhibitors(list: Exhibitor[], baselineDate: string): IndexedExhibitor[] {
  const now = Date.now();
  return list.map((e) => {
    const { isNew, isUpdated } = computeLabels(e, baselineDate, now);
    const hay = normalizeSearch(
      [
        e.name,
        e.officialName,
        e.displayName,
        ...(e.x ?? []).map((h) => `@${h} ${h}`),
        ...(e.members ?? []).map((m) => m.name),
        ...(e.artists ?? []).flatMap((a) => [a.name, ...(a.x ? [`@${a.x} ${a.x}`] : []), a.works?.ja, a.works?.en]),
        ...(e.xAuto ?? []).map((a) => `@${a.handle} ${a.handle}`),
        e.bio,
        e.desc?.ja,
        e.desc?.en,
        ...(e.titles ?? []),
        ...(e.past ?? []).flatMap((p) => p.titles ?? []),
        ...(e.tags ?? []),
        e.booth,
        e.website,
        e.webAuto?.url,
        e.sells?.ja,
        e.sells?.en,
        ...(e.wfPosts ?? []).flatMap((p) => [p.text.slice(0, 300), ...(p.items ?? []).map((i) => i.name)]),
      ]
        .filter(Boolean)
        .join(" "),
    );
    const cover = coverOf(e);
    const salePosts = (e.wfPosts ?? []).filter((p) => p.kind === "sale" || p.kind === "license");
    return {
      ...e,
      _hasSale: salePosts.length > 0,
      _latestPost: e.wfPosts?.[0]?.createdAt,
      _prices: [...new Set(salePosts.flatMap((p) => p.items?.map((i) => i.price).filter(Boolean) as string[] ?? p.prices ?? []))].slice(0, 3),
      _hay: hay,
      _isNew: isNew,
      _isUpdated: isUpdated,
      _boothKey: boothKey(e.booth),
      _halls: hallsOf(e),
      _hasImage: !!cover,
      _cover: cover,
    };
  });
}

export type SortKey = "official" | "posts" | "name" | "booth" | "updated" | "added" | "followers" | "random";
export const SORT_KEYS: SortKey[] = ["official", "posts", "booth", "updated", "added", "name", "followers", "random"];

export type StatusKey = "new" | "updated" | "sale" | "artists" | "hasX" | "hasWeb" | "hasImage" | "past" | "favorites";
export const STATUS_KEYS: StatusKey[] = ["sale", "new", "updated", "favorites", "artists", "hasX", "hasWeb", "hasImage", "past"];

export interface Filters {
  q: string;
  zones: ZoneKey[];
  days: DaysKey[];
  cats: string[];
  halls: number[];
  kana: string[];
  status: StatusKey[];
  titles: string[];
  adult: boolean;
  sort: SortKey;
  seed: number;
}

export const emptyFilters = (): Filters => ({
  q: "",
  zones: [],
  days: [],
  cats: [],
  halls: [],
  kana: [],
  status: [],
  titles: [],
  adult: false,
  sort: "official",
  seed: 1,
});

export function filtersFromParams(sp: URLSearchParams): Filters {
  const list = (k: string) => (sp.get(k) ?? "").split(",").filter(Boolean);
  const f = emptyFilters();
  f.q = sp.get("q") ?? "";
  f.zones = list("zone") as ZoneKey[];
  f.days = list("day") as DaysKey[];
  f.cats = list("cat");
  f.halls = list("hall").map(Number).filter((n) => n >= 1 && n <= 8);
  f.kana = list("kana");
  f.status = list("status") as StatusKey[];
  f.titles = list("title");
  f.adult = sp.get("adult") === "1" || f.zones.includes("adult") || f.cats.includes("A");
  const sort = sp.get("sort") as SortKey | null;
  f.sort = sort && SORT_KEYS.includes(sort) ? sort : "official";
  f.seed = Number(sp.get("seed")) || 1;
  return f;
}

export function filtersToParams(f: Filters): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.zones.length) sp.set("zone", f.zones.join(","));
  if (f.days.length) sp.set("day", f.days.join(","));
  if (f.cats.length) sp.set("cat", f.cats.join(","));
  if (f.halls.length) sp.set("hall", f.halls.join(","));
  if (f.kana.length) sp.set("kana", f.kana.join(","));
  if (f.status.length) sp.set("status", f.status.join(","));
  if (f.titles.length) sp.set("title", f.titles.join(","));
  if (f.adult) sp.set("adult", "1");
  if (f.sort !== "official") sp.set("sort", f.sort);
  if (f.sort === "random") sp.set("seed", String(f.seed));
  return sp;
}

export function countActive(f: Filters): number {
  return (
    f.zones.length + f.days.length + f.cats.length + f.halls.length + f.kana.length + f.status.length + f.titles.length + (f.q ? 1 : 0)
  );
}

export function isAdult(e: Exhibitor): boolean {
  return e.zone === "adult" || e.cats.includes("A");
}

/** Every licensed title, current and past, of an exhibitor. */
export function titlesOf(e: Exhibitor): string[] {
  return [...new Set([...(e.titles ?? []), ...(e.past ?? []).flatMap((p) => p.titles ?? [])])];
}

export function applyFilters(list: IndexedExhibitor[], f: Filters, favorites: Set<string>): IndexedExhibitor[] {
  return sortExhibitors(matchFilters(list, f, favorites), f.sort, f.seed);
}

export function hasX(e: Exhibitor): boolean {
  return !!(e.x?.length || e.xAuto?.length);
}

/** Artists sold at the table (consignment, shared table, prototypes), leaving out scan finds that need confirmation. */
export function tableArtists(e: Exhibitor) {
  return (e.artists ?? []).filter((a) => a.auto !== "medium");
}

/** Filter without sorting. */
export function matchFilters(list: IndexedExhibitor[], f: Filters, favorites: Set<string>): IndexedExhibitor[] {
  const terms = f.q
    .split(/\s+/)
    .map(normalizeSearch)
    .filter(Boolean);
  const res = list.filter((e) => {
    if (e.withdrawn) return false;
    if (!f.adult && isAdult(e) && !favorites.has(e.id)) return false;
    if (f.zones.length && !f.zones.includes(e.zone)) return false;
    if (f.days.length && !f.days.includes(e.days)) return false;
    if (f.cats.length && !f.cats.some((c) => e.cats.includes(c))) return false;
    if (f.halls.length && !f.halls.some((h) => e._halls.includes(h))) return false;
    if (f.kana.length && !f.kana.includes(e.kana)) return false;
    if (f.titles.length && !titlesOf(e).some((t) => f.titles.includes(t))) return false;
    for (const s of f.status) {
      if (s === "new" && !e._isNew) return false;
      if (s === "updated" && !e._isUpdated) return false;
      if (s === "hasX" && !hasX(e)) return false;
      if (s === "hasWeb" && !e.website && !e.webAuto) return false;
      if (s === "hasImage" && !e._hasImage) return false;
      if (s === "past" && !e.past?.length) return false;
      if (s === "sale" && !e._hasSale) return false;
      if (s === "artists" && !tableArtists(e).length) return false;
      if (s === "favorites" && !favorites.has(e.id)) return false;
    }
    for (const t of terms) if (!e._hay.includes(t)) return false;
    return true;
  });
  return res;
}

export type FacetKey = "zones" | "days" | "cats" | "halls" | "kana" | "status" | "titles";

/** Counts for each filter option, computed with every other filter group applied. */
export function facetCounts(list: IndexedExhibitor[], f: Filters, favorites: Set<string>) {
  const groups: FacetKey[] = ["zones", "days", "cats", "halls", "kana", "status", "titles"];
  const out = {} as Record<FacetKey, Map<string, number>>;
  for (const g of groups) {
    const base = matchFilters(list, { ...f, [g]: [] } as Filters, favorites);
    const m = new Map<string, number>();
    const inc = (k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const e of base) {
      if (g === "zones") inc(e.zone);
      else if (g === "days") inc(e.days);
      else if (g === "cats") e.cats.forEach(inc);
      else if (g === "halls") e._halls.forEach((h) => inc(String(h)));
      else if (g === "kana") inc(e.kana);
      else if (g === "titles") titlesOf(e).forEach(inc);
      else if (g === "status") {
        if (e._isNew) inc("new");
        if (e._isUpdated) inc("updated");
        if (favorites.has(e.id)) inc("favorites");
        if (hasX(e)) inc("hasX");
        if (e.website || e.webAuto) inc("hasWeb");
        if (e._hasImage) inc("hasImage");
        if (e.past?.length) inc("past");
        if (e._hasSale) inc("sale");
        if (tableArtists(e).length) inc("artists");
      }
    }
    out[g] = m;
  }
  return out;
}

function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function sortExhibitors(list: IndexedExhibitor[], sort: SortKey, seed = 1): IndexedExhibitor[] {
  const arr = [...list];
  const byRank = (a: IndexedExhibitor, b: IndexedExhibitor) => a.rank - b.rank;
  switch (sort) {
    case "name":
      return arr.sort((a, b) => a.name.normalize("NFKC").localeCompare(b.name.normalize("NFKC"), "ja") || byRank(a, b));
    case "booth":
      return arr.sort((a, b) => a._boothKey - b._boothKey || byRank(a, b));
    case "updated":
      return arr.sort((a, b) => (b.lastUpdated ?? "").localeCompare(a.lastUpdated ?? "") || byRank(a, b));
    case "added":
      return arr.sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || byRank(a, b));
    case "posts":
      return arr.sort((a, b) => (b._latestPost ?? "").localeCompare(a._latestPost ?? "") || byRank(a, b));
    case "followers":
      return arr.sort((a, b) => (b.followers ?? -1) - (a.followers ?? -1) || byRank(a, b));
    case "random": {
      const rnd = seededRandom(seed);
      const keyed = arr.map((e) => [rnd(), e] as const).sort((a, b) => a[0] - b[0]);
      return keyed.map(([, e]) => e);
    }
    default:
      return arr.sort(byRank);
  }
}

export function timeAgo(iso: string | undefined, t: (k: "common.days" | "common.hours" | "common.minutes" | "common.justNow", v?: Record<string, number>) => string, now = Date.now()): string {
  if (!iso) return "";
  const diff = Math.max(0, now - Date.parse(iso));
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return t("common.justNow");
  if (mins < 60) return t("common.minutes", { n: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 48) return t("common.hours", { n: hours });
  return t("common.days", { n: Math.floor(hours / 24) });
}
