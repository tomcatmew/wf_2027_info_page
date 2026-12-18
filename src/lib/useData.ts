"use client";

import { useEffect, useMemo, useState } from "react";
import { indexExhibitors, type IndexedExhibitor } from "./search";
import type { PublicData } from "./types";

let cache: Promise<PublicData> | null = null;

export function loadPublicData(): Promise<PublicData> {
  if (!cache) {
    cache = fetch(`/data/exhibitors.json?v=${process.env.NEXT_PUBLIC_DATA_VERSION ?? ""}`, { cache: "default" }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<PublicData>;
    });
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}

export interface DataState {
  data: PublicData | null;
  list: IndexedExhibitor[];
  byId: Map<string, IndexedExhibitor>;
  error: string | null;
  loading: boolean;
}

/** Fetches the public dataset once per session and indexes it for search. */
export function useExhibitorData(): DataState {
  const [data, setData] = useState<PublicData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadPublicData()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, []);
  const list = useMemo(() => (data ? indexExhibitors(data.exhibitors, data.meta.baselineDate) : []), [data]);
  const byId = useMemo(() => new Map(list.map((e) => [e.id, e])), [list]);
  return { data, list, byId, error, loading: !data && !error };
}
