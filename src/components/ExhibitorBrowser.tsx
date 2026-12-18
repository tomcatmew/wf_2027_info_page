"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUp, BellRing, Heart, LayoutGrid, List, Search, ShoppingBag, Shuffle, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { CATEGORIES, DAYS, KANA_ROW_LABEL, ZONES } from "@/lib/constants";
import { useFavorites } from "@/lib/favorites";
import type { I18nKey } from "@/lib/i18n";
import {
  applyFilters,
  countActive,
  emptyFilters,
  facetCounts,
  filtersFromParams,
  filtersToParams,
  SORT_KEYS,
  type Filters,
  type SortKey,
} from "@/lib/search";
import { useExhibitorData } from "@/lib/useData";
import { DetailModal } from "./DetailModal";
import { ExhibitorCard, ExhibitorRow } from "./ExhibitorCard";
import { FilterPanel, toggleIn } from "./FilterPanel";
import { useI18n } from "./I18nProvider";

const PAGE = 48;

const sortLabel: Record<SortKey, I18nKey> = {
  official: "sort.official",
  name: "sort.name",
  booth: "sort.booth",
  updated: "sort.updated",
  added: "sort.added",
  followers: "sort.followers",
  random: "sort.random",
  posts: "sort.posts",
};

function useUrlState() {
  const sp = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => filtersFromParams(new URLSearchParams(sp.toString())));
  const [openId, setOpenId] = useState<string | null>(() => sp.get("e"));
  const [view, setView] = useState<"grid" | "list">(() => (sp.get("view") === "list" ? "list" : "grid"));

  // Keep the URL in sync (shareable filters) without a navigation.
  useEffect(() => {
    const params = filtersToParams(filters);
    if (view === "list") params.set("view", "list");
    if (openId) params.set("e", openId);
    const qs = params.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [filters, view, openId]);

  useEffect(() => {
    const onPop = () => {
      const p = new URLSearchParams(window.location.search);
      setOpenId(p.get("e"));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return { filters, setFilters, openId, setOpenId, view, setView };
}

export function ExhibitorBrowser() {
  const { t, lang } = useI18n();
  const { data, list, byId, error, loading } = useExhibitorData();
  const favs = useFavorites();
  const favSet = useMemo(() => new Set(favs.ids), [favs.ids]);
  const { filters, setFilters, openId, setOpenId, view, setView } = useUrlState();
  const [qInput, setQInput] = useState(filters.q);
  const [drawer, setDrawer] = useState(false);
  // Number of rendered results; resets whenever the filters change (derived state, no effect).
  const [paging, setPaging] = useState<{ key: Filters | null; limit: number }>({ key: null, limit: PAGE });
  const sentinel = useRef<HTMLDivElement>(null);
  const deferred = useDeferredValue(filters);

  const set = useCallback((patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch })), [setFilters]);

  // Debounce typing into the query filter.
  useEffect(() => {
    const id = setTimeout(() => set({ q: qInput.trim() }), 180);
    return () => clearTimeout(id);
  }, [qInput, set]);

  const results = useMemo(() => applyFilters(list, deferred, favSet), [list, deferred, favSet]);
  const counts = useMemo(() => facetCounts(list, deferred, favSet), [list, deferred, favSet]);
  const visibleTotal = useMemo(() => list.filter((e) => !e.withdrawn && (deferred.adult || !(e.zone === "adult" || e.cats.includes("A")))).length, [list, deferred.adult]);

  const limit = paging.key === deferred ? paging.limit : PAGE;
  const setLimit = useCallback(
    (fn: (l: number) => number) => setPaging((p) => ({ key: deferred, limit: fn(p.key === deferred ? p.limit : PAGE) })),
    [deferred],
  );

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + PAGE);
    }, { rootMargin: "1200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [results.length, setLimit]);

  const open = useCallback(
    (id: string) => {
      setOpenId(id);
      const p = new URLSearchParams(window.location.search);
      p.set("e", id);
      window.history.pushState(window.history.state, "", `${window.location.pathname}?${p}`);
    },
    [setOpenId],
  );
  const close = useCallback(() => {
    setOpenId(null);
    const p = new URLSearchParams(window.location.search);
    p.delete("e");
    const qs = p.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [setOpenId]);
  const idx = openId ? results.findIndex((e) => e.id === openId) : -1;
  const openEx = openId ? (byId.get(openId) ?? null) : null;
  const go = (d: number) => {
    const next = results[idx + d];
    if (next) {
      setOpenId(next.id);
      const p = new URLSearchParams(window.location.search);
      p.set("e", next.id);
      window.history.replaceState(window.history.state, "", `${window.location.pathname}?${p}`);
    }
  };

  const active = countActive(filters);
  const chips: { label: string; clear: () => void }[] = [];
  if (filters.q) chips.push({ label: `“${filters.q}”`, clear: () => (setQInput(""), set({ q: "" })) });
  filters.status.forEach((s) => chips.push({ label: t(`filter.${s}` as I18nKey), clear: () => set({ status: toggleIn(filters.status, s) }) }));
  filters.zones.forEach((z) => chips.push({ label: ZONES[z].short[lang], clear: () => set({ zones: toggleIn(filters.zones, z) }) }));
  filters.days.forEach((d) => chips.push({ label: DAYS[d].short[lang], clear: () => set({ days: toggleIn(filters.days, d) }) }));
  filters.cats.forEach((c) => chips.push({ label: CATEGORIES[c]?.[lang] ?? c, clear: () => set({ cats: toggleIn(filters.cats, c) }) }));
  filters.halls.forEach((h) => chips.push({ label: t("card.halls", { h }), clear: () => set({ halls: toggleIn(filters.halls, h) }) }));
  filters.kana.forEach((k) => chips.push({ label: KANA_ROW_LABEL[k]?.[lang] ?? k, clear: () => set({ kana: toggleIn(filters.kana, k) }) }));
  filters.titles.forEach((ti) => chips.push({ label: `#${ti}`, clear: () => set({ titles: toggleIn(filters.titles, ti) }) }));

  const quick: { key: "new" | "updated" | "favorites" | "sale"; icon: typeof Sparkles; label: I18nKey }[] = [
    { key: "sale", icon: ShoppingBag, label: "filter.sale" },
    { key: "updated", icon: BellRing, label: "filter.updated" },
    { key: "new", icon: Sparkles, label: "filter.new" },
    { key: "favorites", icon: Heart, label: "filter.favorites" },
  ];

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        {/* Desktop filters */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100dvh-6rem)] space-y-4 overflow-y-auto pr-2 pb-8">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <SlidersHorizontal className="size-4" /> {t("toolbar.filters")}
              </h2>
              {active > 0 && (
                <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => (setQInput(""), setFilters({ ...emptyFilters(), sort: filters.sort }))}>
                  {t("toolbar.clear")}
                </button>
              )}
            </div>
            <FilterPanel f={filters} set={set} counts={counts} />
          </div>
        </aside>

        <section className="min-w-0">
          {/* Toolbar */}
          <div className="sticky top-16 z-30 -mx-4 space-y-3 bg-[var(--bg)]/90 px-4 pt-3 pb-3 backdrop-blur-xl sm:-mx-6 sm:px-6">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="search"
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder={t("toolbar.search")}
                  className="input !pl-10 !text-[15px]"
                  aria-label={t("toolbar.search")}
                />
              </div>
              <button type="button" onClick={() => setDrawer(true)} className="btn-ghost relative lg:hidden" aria-label={t("toolbar.filters")}>
                <SlidersHorizontal className="size-4" />
                {active > 0 && <span className="absolute -top-1.5 -right-1.5 rounded-full bg-brand-500 px-1.5 text-[10px] leading-4 font-bold text-white">{active}</span>}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {quick.map((q) => (
                <button
                  key={q.key}
                  type="button"
                  onClick={() => set({ status: toggleIn(filters.status, q.key) })}
                  className={`chip ${filters.status.includes(q.key) ? "chip-on" : "chip-off"}`}
                >
                  <q.icon className="size-3.5" />
                  {t(q.label)}
                  <span className="tabular-nums opacity-70">{counts.status?.get(q.key) ?? 0}</span>
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2">
                <select
                  value={filters.sort}
                  onChange={(e) => set({ sort: e.target.value as SortKey, seed: Math.floor(Math.random() * 1e6) + 1 })}
                  className="rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-white/10 dark:bg-zinc-900"
                  aria-label={t("toolbar.sort")}
                >
                  {SORT_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {t(sortLabel[k])}
                    </option>
                  ))}
                </select>
                {filters.sort === "random" && (
                  <button type="button" className="btn-ghost !p-1.5" onClick={() => set({ seed: Math.floor(Math.random() * 1e6) + 1 })} aria-label={t("toolbar.random")} title={t("toolbar.random")}>
                    <Shuffle className="size-4" />
                  </button>
                )}
                <div className="flex rounded-xl border border-zinc-200 p-0.5 dark:border-white/10">
                  {(["grid", "list"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setView(v)}
                      aria-label={t(v === "grid" ? "toolbar.grid" : "toolbar.list")}
                      className={`rounded-lg p-1.5 ${view === v ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-500"}`}
                    >
                      {v === "grid" ? <LayoutGrid className="size-4" /> : <List className="size-4" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="font-bold tabular-nums">{loading ? "…" : t("toolbar.of", { n: results.length.toLocaleString(), total: visibleTotal.toLocaleString() })}</span>
              {chips.map((c) => (
                <button key={c.label} type="button" onClick={c.clear} className="inline-flex items-center gap-1 rounded-full bg-zinc-900 px-2 py-0.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900">
                  {c.label}
                  <X className="size-3" />
                </button>
              ))}
              {chips.length > 1 && (
                <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => (setQInput(""), setFilters({ ...emptyFilters(), sort: filters.sort }))}>
                  {t("toolbar.clear")}
                </button>
              )}
            </div>
          </div>

          {error && <p className="card-surface p-6 text-center text-sm text-rose-600">{t("toolbar.loadError")}</p>}
          {loading && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="card-surface overflow-hidden">
                  <div className="skeleton aspect-[5/4] !rounded-none" />
                  <div className="space-y-2 p-4">
                    <div className="skeleton h-4 w-2/3" />
                    <div className="skeleton h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {!loading && !error && results.length === 0 && (
            <div className="card-surface p-10 text-center text-sm text-zinc-500">
              {t("toolbar.noResults")}
              <div className="mt-3">
                <button type="button" className="btn-ghost" onClick={() => (setQInput(""), setFilters(emptyFilters()))}>
                  {t("toolbar.clear")}
                </button>
              </div>
            </div>
          )}

          {view === "grid" ? (
            <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {results.slice(0, limit).map((e) => (
                <ExhibitorCard key={e.id} e={e} onOpen={open} />
              ))}
            </div>
          ) : (
            results.length > 0 && (
              <div className="card-surface overflow-hidden">
                {results.slice(0, limit).map((e) => (
                  <ExhibitorRow key={e.id} e={e} onOpen={open} />
                ))}
              </div>
            )
          )}
          <div ref={sentinel} className="h-10" />
          {limit < results.length && (
            <div className="flex justify-center">
              <button type="button" className="btn-ghost" onClick={() => setLimit((l) => l + PAGE * 2)}>
                {t("common.loadMore")} ({(results.length - limit).toLocaleString()})
              </button>
            </div>
          )}
          {limit > PAGE * 2 && (
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="fixed right-4 bottom-24 z-30 grid size-11 place-items-center rounded-full bg-zinc-900 text-white shadow-lg md:bottom-6 dark:bg-white dark:text-zinc-900"
              aria-label={t("common.top")}
            >
              <ArrowUp className="size-5" />
            </button>
          )}
        </section>
      </div>

      {/* Mobile filter drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label={t("common.close")} className="absolute inset-0 bg-zinc-950/50 backdrop-blur-sm" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[min(92vw,380px)] animate-fade-up flex-col bg-[var(--bg)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-white/10">
              <h2 className="font-bold">{t("toolbar.filters")}</h2>
              <button type="button" onClick={() => setDrawer(false)} className="grid size-9 place-items-center rounded-full border border-zinc-200 dark:border-white/10" aria-label={t("common.close")}>
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <FilterPanel f={filters} set={set} counts={counts} />
            </div>
            <div className="flex gap-2 border-t border-zinc-200 p-4 dark:border-white/10">
              <button type="button" className="btn-ghost flex-1" onClick={() => (setQInput(""), setFilters({ ...emptyFilters(), sort: filters.sort }))}>
                {t("toolbar.clear")}
              </button>
              <button type="button" className="btn-primary flex-1" onClick={() => setDrawer(false)}>
                {t("filter.close")} ({results.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {data && (
        <DetailModal
          exhibitor={openEx}
          baselineDate={data.meta.baselineDate}
          onClose={close}
          onPrev={idx > 0 ? () => go(-1) : undefined}
          onNext={idx >= 0 && idx < results.length - 1 ? () => go(1) : undefined}
        />
      )}
    </div>
  );
}
