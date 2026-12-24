/**
 * How much the X scan reads, and when.
 *
 * On 2026-12-22 and 2026-12-24 X stopped the scan with a "Verify you are human" page, both times after 700 to 800 result
 * pages in 24 hours, read at X's limit for hours on end. So the scan now makes small visits through the day, reads each
 * post once, and rests when X objects. It does not disguise itself: reading less is the whole idea.
 *
 * data/x-scan.json remembers when each account, event search and suggestion lookup was last done. A visit takes what has
 * waited longest until its pages are used up, so a visit that is skipped or cut short loses nothing: the next one
 * starts with what it left.
 */
import fs from "node:fs";
import path from "node:path";
import { fromHandles, isCrowded, type SearchRecord } from "./busy";
import { DATA_DIR, readJson, ROOT } from "./store";

const HOUR = 3_600_000;
/** Result pages (about 20 posts each) one visit may read, and all visits of a day together. X allows 50 per 15 minutes. */
export const VISIT_PAGES = 30;
export const DAY_PAGES = 180;
/** Seconds between two result pages: about 36 in 15 minutes, so a visit never reaches X's limit. */
export const PAGE_GAP_S = 25;
/** After a human check X is left alone for a day, then read at half the pages for three more. */
export const REST_HOURS = 24;
export const EASE_HOURS = 96;
/** A visit with fewer pages than this left is not worth opening X for. */
const MIN_PAGES = 5;

/** Hours until an account's recent posts, an event search and a suggestion lookup are due again. */
export const DUE_HOURS = { accounts: 20, topics: 11, lookups: 14 * 24 };
/** Suggestion lookups per visit: every exhibitor without an account comes up about once in two weeks. */
export const VISIT_LOOKUPS = 18;

type Times = Record<string, string>;
export interface ScanState {
  /** Human checks X showed, newest last. */
  checks: string[];
  /** Event and artist search (without its date) → last read. */
  topics: Times;
  /** Lowercase handle → its posts have been read up to here. */
  accounts: Times;
  /** Exhibitor id → last suggestion lookup. */
  lookups: Times;
  /**
   * The user's OK, given at `given`, to visit until `until` in spite of the rest and the day's limit, at half the pages.
   * It ends at once when X shows another human check. Only ever set because the user asked for it.
   */
  exception?: { given: string; until: string };
}

export const SCAN_STATE_FILE = path.join(DATA_DIR, "x-scan.json");
export const loadScanState = (): ScanState => ({ checks: [], topics: {}, accounts: {}, lookups: {}, ...readJson<Partial<ScanState>>(SCAN_STATE_FILE, {}) });

/** A search without its date: the same search on another day. */
export const topicOf = (query: string) => query.replace(/ since:\S+/, "");
export const isDue = (last: string | undefined, hours: number, now = Date.now()) => !last || now - Date.parse(last) >= hours * HOUR;
const minute = (t: number) => new Date(t).toISOString().slice(0, 16) + "Z";

/** A day for DAY_PAGES, an hour short so that a visit does not count yesterday's at the same time. */
const DAY = 23 * HOUR;

/** Result pages read in the last day, by every run in x-raw/. */
export function pagesLastDay(now = Date.now(), root = path.join(ROOT, "x-raw")): number {
  let pages = 0;
  for (const dir of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    const file = path.join(root, dir, "searches.jsonl");
    if (!fs.existsSync(file) || now - fs.statSync(file).mtimeMs > DAY) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      try {
        const r = JSON.parse(line) as { at?: number; pages?: number };
        if (r.at && r.at <= now && now - r.at < DAY) pages += r.pages ?? 0;
      } catch {
        /* empty or partial line */
      }
    }
  }
  return pages;
}

/** Pages the next visit may read; 0 with the reason when X is to be left alone for now. */
export function visitBudget(state: ScanState, usedToday: number, now = Date.now()): { pages: number; note: string } {
  const last = state.checks.at(-1);
  const since = last ? (now - Date.parse(last)) / HOUR : Infinity;
  const ok = state.exception;
  if (ok && now >= Date.parse(ok.given) && now < Date.parse(ok.until) && !(last && Date.parse(last) >= Date.parse(ok.given))) {
    const pages = Math.floor(VISIT_PAGES / 2);
    return { pages, note: `${pages} pages, the user's exception until ${ok.until} to the rest and the day's limit; ${usedToday} read in the last day` };
  }
  if (since < REST_HOURS) return { pages: 0, note: `resting until ${minute(Date.parse(last!) + REST_HOURS * HOUR)} after X's human check of ${last}` };
  const share = since < EASE_HOURS ? 0.5 : 1;
  const pages = Math.min(Math.floor(VISIT_PAGES * share), Math.floor(DAY_PAGES * share) - usedToday);
  if (pages < MIN_PAGES) return { pages: 0, note: `${usedToday} pages read in the last day, the limit is ${Math.floor(DAY_PAGES * share)}` };
  return { pages, note: `${pages} pages${share < 1 ? " (half, after a recent human check)" : ""}, ${usedToday} read in the last day` };
}

/** `state` with a human check noted. Two reports of the same check (the scan's and a repeat) count once. */
export function noteCheck(state: ScanState, now = Date.now()): ScanState {
  const last = state.checks.at(-1);
  if (last && now - Date.parse(last) < HOUR) return state;
  return { ...state, checks: [...state.checks, minute(now)].slice(-20) };
}

/**
 * `state` updated from a run. A search the browser cut short does not count, nor does a shared one that busy accounts
 * filled up: those accounts stay due, and the next visit searches the busy ones alone (busy.ts).
 */
export function noteRun(state: ScanState, log: (SearchRecord & { at?: number })[], lookups: { id: string; ok: boolean }[], lookedAt: number): ScanState {
  const next: ScanState = { ...state, topics: { ...state.topics }, accounts: { ...state.accounts }, lookups: { ...state.lookups } };
  const set = (times: Times, key: string, at: number) => {
    if (!times[key] || Date.parse(times[key]) < at) times[key] = minute(at);
  };
  for (const r of log) {
    if (!r.at || r.stalled || isCrowded(r)) continue;
    const handles = fromHandles(r.query);
    for (const h of handles) set(next.accounts, h, r.at);
    if (!handles.length) set(next.topics, topicOf(r.query), r.at);
  }
  for (const l of lookups) if (l.ok) set(next.lookups, l.id, lookedAt);
  const sorted = (t: Times) => Object.fromEntries(Object.entries(t).sort((a, b) => a[0].localeCompare(b[0])));
  return { checks: next.checks, ...(next.exception ? { exception: next.exception } : {}), topics: sorted(next.topics), accounts: sorted(next.accounts), lookups: sorted(next.lookups) };
}
