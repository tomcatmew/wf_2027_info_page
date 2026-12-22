/**
 * Accounts that crowd others out of a shared X search.
 *
 * The scan asks X about 16 accounts at a time and reads only the newest pages of the answer. An account that posts a
 * lot can fill all of them: a magazine, a maker, or anyone with "WF" in the display name (X matches the keywords
 * against it too, so every post counts). Such an account is searched alone, and the others go on sharing.
 */
import { files, readJson, todayJst } from "./store";

/** "nightly": the last few days. "history": everything since HISTORY_SINCE, once per account. */
export type SearchKind = "nightly" | "history";
/** Lowercase handle → the day it last filled a search of that kind. */
export type Busy = Record<string, Partial<Record<SearchKind, string>>>;
/** One line of searches.jsonl. `stalled`: cut short by the browser. `more`: stopped by the page limit with posts still coming. */
export interface SearchRecord {
  query: string;
  stalled?: boolean;
  more?: boolean;
}
/** One line of search.jsonl. */
interface SearchPage {
  query?: string;
  tweets?: { id: string; user?: { handle: string } | null }[];
}

export const HISTORY_SINCE = "2026-10-01";
/** An account that has not been busy for this many days shares searches again. */
const BUSY_DAYS = 14;
/** Searched alone, an account stays busy while it posts this much: a quarter of what a shared nightly search reads. */
const STILL_BUSY = 10;

/** Lowercase handles a "from:" search asks for. */
export const fromHandles = (query: string) => [...query.matchAll(/from:([A-Za-z0-9_]{1,15})/g)].map((m) => m[1].toLowerCase());
export const searchKind = (query: string): SearchKind => (query.includes(`since:${HISTORY_SINCE}`) ? "history" : "nightly");
/** Older posts of the accounts sharing this search were not read. An account searched alone has nobody to crowd out. */
export const isCrowded = (r: SearchRecord) => !!r.more && fromHandles(r.query).length > 1;

export const loadBusy = () => readJson<Busy>(files.xBusy, {});
const cutoff = () => todayJst(new Date(Date.now() - BUSY_DAYS * 86_400_000));

/** Whether to search this account alone. One that fills a few days' search would fill a history search as well. */
export function isBusy(busy: Busy, handle: string, kind: SearchKind): boolean {
  const b = busy[handle.toLowerCase()];
  const seen = kind === "history" ? [b?.nightly, b?.history] : [b?.nightly];
  return seen.some((day) => !!day && day >= cutoff());
}

/** `busy` updated from a harvest: in a crowded search, the top poster and everyone with a quarter of the posts. */
export function noteBusy(busy: Busy, log: SearchRecord[], pages: SearchPage[]): Busy {
  const posts = new Map<string, Map<string, Set<string>>>(); // search → author → post ids
  for (const p of pages) {
    if (!p.query?.includes("from:")) continue;
    const by = posts.get(p.query) ?? new Map<string, Set<string>>();
    posts.set(p.query, by);
    for (const t of p.tweets ?? []) {
      const h = t?.user?.handle.toLowerCase();
      if (h) by.set(h, (by.get(h) ?? new Set<string>()).add(t.id));
    }
  }
  const next: Busy = {};
  for (const [h, b] of Object.entries(busy)) {
    const kept = Object.entries(b).filter(([, day]) => day >= cutoff());
    if (kept.length) next[h] = Object.fromEntries(kept);
  }
  for (const r of log) {
    const counts = [...(posts.get(r.query) ?? [])].map(([h, ids]) => [h, ids.size] as const).sort((a, b) => b[1] - a[1]);
    const total = counts.reduce((n, [, c]) => n + c, 0);
    const kind = searchKind(r.query);
    const alone = fromHandles(r.query).length === 1;
    const crowding = isCrowded(r)
      ? counts.filter(([, c], i) => i === 0 || c >= total / 4)
      : alone && kind === "nightly"
        ? counts.filter(([, c]) => c >= STILL_BUSY)
        : [];
    for (const [h] of crowding) next[h] = { ...next[h], [kind]: todayJst() };
  }
  return Object.fromEntries(Object.entries(next).sort((a, b) => a[0].localeCompare(b[0])));
}
