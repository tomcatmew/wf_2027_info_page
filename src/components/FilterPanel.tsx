"use client";

import { useMemo, useState } from "react";
import { CATEGORIES, DAYS, HALLS, KANA_ROW_LABEL, KANA_ROWS, MAIN_CATEGORIES, ULTRA_CATEGORIES, ZONES } from "@/lib/constants";
import type { I18nKey } from "@/lib/i18n";
import { STATUS_KEYS, type FacetKey, type Filters, type StatusKey } from "@/lib/search";
import type { DaysKey, ZoneKey } from "@/lib/types";
import { zoneDot } from "./Badges";
import { useI18n } from "./I18nProvider";

type Counts = Record<FacetKey, Map<string, number>>;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-b border-zinc-200/70 pb-4 last:border-0 dark:border-white/10">
      <h4 className="text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">{title}</h4>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children, count, disabled }: { on: boolean; onClick: () => void; children: React.ReactNode; count?: number; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} disabled={disabled && !on} className={`chip ${on ? "chip-on" : "chip-off"} disabled:opacity-40`}>
      {children}
      {count !== undefined && <span className={`tabular-nums ${on ? "text-white/80" : "text-zinc-400"}`}>{count}</span>}
    </button>
  );
}

const statusLabel: Record<StatusKey, I18nKey> = {
  new: "filter.new",
  updated: "filter.updated",
  hasX: "filter.hasX",
  hasWeb: "filter.hasWeb",
  hasImage: "filter.hasImage",
  favorites: "filter.favorites",
  past: "filter.past",
  sale: "filter.sale",
  artists: "filter.artists",
};

export function toggleIn<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

export function FilterPanel({ f, set, counts }: { f: Filters; set: (patch: Partial<Filters>) => void; counts: Counts }) {
  const { lang, t } = useI18n();
  const [titleQuery, setTitleQuery] = useState("");
  const [showAllTitles, setShowAllTitles] = useState(false);
  const c = (g: FacetKey, k: string) => counts[g]?.get(k) ?? 0;
  const titles = useMemo(() => {
    const all = [...(counts.titles?.entries() ?? [])].sort((a, b) => b[1] - a[1]);
    const q = titleQuery.trim().toLowerCase().normalize("NFKC");
    const filtered = q ? all.filter(([k]) => k.toLowerCase().normalize("NFKC").includes(q)) : all;
    const selected = f.titles.filter((x) => !filtered.some(([k]) => k === x)).map((x) => [x, 0] as [string, number]);
    return [...selected, ...filtered];
  }, [counts.titles, titleQuery, f.titles]);
  const shownTitles = showAllTitles ? titles.slice(0, 120) : titles.slice(0, 14);

  return (
    <div className="space-y-4">
      <Group title={t("filter.status")}>
        {STATUS_KEYS.map((s) => (
          <Chip key={s} on={f.status.includes(s)} onClick={() => set({ status: toggleIn(f.status, s) })} count={c("status", s)}>
            {t(statusLabel[s])}
          </Chip>
        ))}
      </Group>
      <Group title={t("filter.zone")}>
        {(Object.keys(ZONES) as ZoneKey[]).map((z) => (
          <Chip
            key={z}
            on={f.zones.includes(z)}
            onClick={() => set({ zones: toggleIn(f.zones, z), ...(z === "adult" && !f.zones.includes(z) ? { adult: true } : {}) })}
            count={z === "adult" && !f.adult ? undefined : c("zones", z)}
          >
            <span className={`size-2 rounded-full ${zoneDot[z]}`} />
            {ZONES[z].short[lang]}
          </Chip>
        ))}
      </Group>
      <Group title={t("filter.day")}>
        {(Object.keys(DAYS) as DaysKey[]).map((d) => (
          <Chip key={d} on={f.days.includes(d)} onClick={() => set({ days: toggleIn(f.days, d) })} count={c("days", d)}>
            {DAYS[d].short[lang]}
          </Chip>
        ))}
      </Group>
      <Group title={t("filter.category")}>
        {[...MAIN_CATEGORIES, ...ULTRA_CATEGORIES].map((k) => {
          const n = c("cats", k);
          if (!n && !f.cats.includes(k) && ULTRA_CATEGORIES.includes(k)) return null;
          return (
            <Chip key={k} on={f.cats.includes(k)} onClick={() => set({ cats: toggleIn(f.cats, k), ...(k === "A" && !f.cats.includes(k) ? { adult: true } : {}) })} count={n}>
              {CATEGORIES[k][lang]}
            </Chip>
          );
        })}
      </Group>
      <Group title={t("filter.hall")}>
        {HALLS.map((h) => (
          <Chip key={h} on={f.halls.includes(h)} onClick={() => set({ halls: toggleIn(f.halls, h) })} count={c("halls", String(h))}>
            {h}
          </Chip>
        ))}
      </Group>
      <Group title={t("filter.kana")}>
        {KANA_ROWS.map((k) => (
          <Chip key={k} on={f.kana.includes(k)} onClick={() => set({ kana: toggleIn(f.kana, k) })} count={c("kana", k)}>
            {KANA_ROW_LABEL[k][lang]}
          </Chip>
        ))}
      </Group>
      <div className="space-y-2 border-b border-zinc-200/70 pb-4 dark:border-white/10">
        <h4 className="text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">{t("filter.titles")}</h4>
        <input className="input !py-1.5 text-xs" value={titleQuery} onChange={(e) => setTitleQuery(e.target.value)} placeholder="FGO, ウマ娘, Evangelion…" />
        <div className="flex flex-wrap gap-1.5">
          {shownTitles.map(([k, n]) => (
            <Chip key={k} on={f.titles.includes(k)} onClick={() => set({ titles: toggleIn(f.titles, k) })} count={n}>
              <span className="max-w-48 truncate">#{k}</span>
            </Chip>
          ))}
        </div>
        {titles.length > 14 && (
          <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => setShowAllTitles((v) => !v)}>
            {showAllTitles ? t("filter.less") : `${t("filter.more")} (${titles.length})`}
          </button>
        )}
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-rose-500/5 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-rose-500" checked={f.adult} onChange={(e) => set({ adult: e.target.checked })} />
        <span>
          <span className="font-semibold">{t("filter.adult")}</span>
          <span className="block text-xs text-zinc-500">{t("filter.adultNote")}</span>
        </span>
      </label>
    </div>
  );
}
