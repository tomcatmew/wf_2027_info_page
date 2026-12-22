import fs from "node:fs";
import path from "node:path";
import type { CuratedInfo, ExhibitorRecord, Meta, NewsItem, XState } from "../../src/lib/types";

export const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const DATA_DIR = path.join(ROOT, "data");

export const files = {
  exhibitors: path.join(DATA_DIR, "exhibitors.json"),
  curated: path.join(DATA_DIR, "curated.json"),
  xState: path.join(DATA_DIR, "x-state.json"),
  webState: path.join(DATA_DIR, "web-state.json"),
  meta: path.join(DATA_DIR, "meta.json"),
  news: path.join(DATA_DIR, "news.json"),
  /**
   * Curated X handles (curated.json `x`, members and artists) and artists the X scan found (x-artists.json) have no
   * x-accounts.json entry to carry a `backfilled` flag: handle (lowercase) → true once its history since October was
   * searched. A handle missing here (or false) gets the full backfill in the next nightly X scan.
   */
  xBackfill: path.join(DATA_DIR, "x-backfill.json"),
  /** Accounts that filled an X search they shared with others: searched alone (scripts/lib/busy.ts). */
  xBusy: path.join(DATA_DIR, "x-busy.json"),
  /** Lowercase handles whose history since October is to be searched again, after the accounts that had no search yet. */
  xRedo: path.join(DATA_DIR, "x-redo.json"),
};

/** Verified X handles of one curated entry, without "@": its own accounts (`x`), then its members'. */
export const xHandlesOf = (c?: Pick<CuratedInfo, "x" | "members">) =>
  [...(c?.x ?? []), ...(c?.members ?? []).flatMap((m) => (m.x ? [m.x] : []))].map((h) => h.replace(/^@/, ""));

/** X handles, without "@", of the artists a curated entry lists as sold at its table (consignment, shared table, prototypes). */
export const artistHandlesOf = (c?: Pick<CuratedInfo, "artists">) => (c?.artists ?? []).flatMap((a) => (a.x ? [a.x.replace(/^@/, "")] : []));

/** Lowercase handles added by hand in curated.json: `x` lists, members and artists. */
export const curatedHandles = (curated: Record<string, Pick<CuratedInfo, "x" | "members" | "artists">>) => [
  ...new Set(Object.values(curated).flatMap((c) => [...xHandlesOf(c), ...artistHandlesOf(c)]).map((h) => h.toLowerCase())),
];

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Write JSON only when the content changed; returns true when written. */
export function writeJson(file: string, data: unknown): boolean {
  const text = JSON.stringify(data, null, 2) + "\n";
  try {
    if (fs.readFileSync(file, "utf8") === text) return false;
  } catch {
    /* new file */
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return true;
}

export const loadExhibitors = () => readJson<ExhibitorRecord[]>(files.exhibitors, []);
export const loadCurated = () => readJson<Record<string, CuratedInfo>>(files.curated, {});
export const loadXState = () => readJson<Record<string, XState>>(files.xState, {});
export const loadNews = () => readJson<NewsItem[]>(files.news, []);

export interface WebState {
  url: string;
  feedUrl?: string;
  lastItemId?: string;
  lastItemTitle?: string;
  lastItemDate?: string;
  titleHash?: string;
  lastScan?: string;
  lastOk?: string;
  error?: string;
}
export const loadWebState = () => readJson<Record<string, WebState>>(files.webState, {});

export const defaultMeta = (): Meta => ({
  event: {
    name: { ja: "ワンダーフェスティバル2027[冬]", en: "Wonder Festival 2027 [Winter]" },
    dates: ["2027-02-13", "2027-02-14"],
    venue: { ja: "幕張メッセ 国際展示場 1〜8ホール", en: "Makuhari Messe International Exhibition Halls 1–8" },
  },
  baselineDate: "2026-12-18",
  sources: {},
  boothNumbersPublished: false,
  officialSearchAvailable: false,
  counts: {},
});
export const loadMeta = () => ({ ...defaultMeta(), ...readJson<Partial<Meta>>(files.meta, {}) }) as Meta;

/** Current date in Japan (YYYY-MM-DD). */
export function todayJst(date = new Date()): string {
  return new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}
