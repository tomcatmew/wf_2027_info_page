"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Per-browser favorites. Stored in localStorage (full data: memo, visited flags) and mirrored to a
 * first-party cookie (ids only) so the list survives storage clean-ups and can be read server-side later.
 */
export interface FavoritesState {
  ids: string[];
  notes: Record<string, string>;
  visited: Record<string, boolean>;
  addedAt: Record<string, number>;
}

const KEY = "wf27:favorites:v1";
const COOKIE = "wf27_favs";
const EMPTY: FavoritesState = { ids: [], notes: {}, visited: {}, addedAt: {} };

let state: FavoritesState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function readCookie(): string[] {
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`));
  return m ? decodeURIComponent(m[1]).split(".").filter(Boolean) : [];
}

function writeCookie(ids: string[]) {
  // ~11 bytes per id: keep the cookie well below the 4KB limit.
  const value = encodeURIComponent(ids.slice(0, 300).join("."));
  document.cookie = `${COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 400}; SameSite=Lax`;
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FavoritesState>;
      state = { ...EMPTY, ...parsed, ids: [...new Set(parsed.ids ?? [])] };
    }
  } catch {
    /* ignore */
  }
  if (!state.ids.length) {
    const ids = readCookie();
    if (ids.length) state = { ...EMPTY, ids, addedAt: Object.fromEntries(ids.map((id) => [id, Date.now()])) };
  }
  window.addEventListener("storage", (ev) => {
    if (ev.key !== KEY || !ev.newValue) return;
    try {
      state = { ...EMPTY, ...(JSON.parse(ev.newValue) as FavoritesState) };
      listeners.forEach((l) => l());
    } catch {
      /* ignore */
    }
  });
}

function commit(next: FavoritesState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or disabled: the cookie still keeps the ids */
  }
  writeCookie(next.ids);
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  load();
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  load();
  return state;
}

const getServerSnapshot = () => EMPTY;

export const favoritesActions = {
  toggle(id: string) {
    const has = state.ids.includes(id);
    const ids = has ? state.ids.filter((x) => x !== id) : [...state.ids, id];
    const addedAt = { ...state.addedAt };
    if (has) delete addedAt[id];
    else addedAt[id] = Date.now();
    commit({ ...state, ids, addedAt });
  },
  addMany(newIds: string[]) {
    const ids = [...state.ids];
    const addedAt = { ...state.addedAt };
    for (const id of newIds) {
      if (!ids.includes(id)) {
        ids.push(id);
        addedAt[id] = Date.now();
      }
    }
    commit({ ...state, ids, addedAt });
  },
  setNote(id: string, note: string) {
    const notes = { ...state.notes };
    if (note) notes[id] = note;
    else delete notes[id];
    commit({ ...state, notes });
  },
  setVisited(id: string, v: boolean) {
    const visited = { ...state.visited };
    if (v) visited[id] = true;
    else delete visited[id];
    commit({ ...state, visited });
  },
  clear() {
    commit(EMPTY);
  },
};

export function useFavorites() {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const isFav = useCallback((id: string) => s.ids.includes(id), [s]);
  return { ...s, isFav, ...favoritesActions };
}

export function encodeShare(ids: string[]): string {
  return ids.join(".");
}

export function decodeShare(v: string | null): string[] {
  return (v ?? "")
    .split(/[.,]/)
    .map((x) => x.trim())
    .filter((x) => /^[0-9a-f]{10}$/.test(x));
}
