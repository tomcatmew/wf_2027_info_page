"use client";

import { BellRing, Sparkles } from "lucide-react";
import { CATEGORIES, DAYS, ZONES } from "@/lib/constants";
import type { ArtistKind, DaysKey, ZoneKey } from "@/lib/types";
import { useI18n } from "./I18nProvider";

export const zoneClass: Record<ZoneKey, string> = {
  general: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
  adult: "bg-rose-500/10 text-rose-700 ring-rose-500/25 dark:text-rose-300",
  corporate: "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300",
  ultra: "bg-violet-500/10 text-violet-700 ring-violet-500/25 dark:text-violet-300",
};

export const zoneDot: Record<ZoneKey, string> = {
  general: "bg-emerald-500",
  adult: "bg-rose-500",
  corporate: "bg-sky-500",
  ultra: "bg-violet-500",
};

export function ZoneBadge({ zone, long = false }: { zone: ZoneKey; long?: boolean }) {
  const { lang } = useI18n();
  const z = ZONES[zone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${zoneClass[zone]}`}>
      <span className={`size-1.5 rounded-full ${zoneDot[zone]}`} />
      {long ? z[lang] : z.short[lang]}
    </span>
  );
}

export function DayBadge({ days, long = false }: { days: DaysKey; long?: boolean }) {
  const { lang } = useI18n();
  const d = DAYS[days];
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
        days === "sun"
          ? "bg-orange-500/10 text-orange-700 ring-orange-500/25 dark:text-orange-300"
          : "bg-zinc-500/10 text-zinc-700 ring-zinc-500/20 dark:text-zinc-300"
      }`}
    >
      {long ? d[lang] : d.short[lang]}
    </span>
  );
}

export function CategoryChips({ cats, long = false, max }: { cats: string[]; long?: boolean; max?: number }) {
  const { lang } = useI18n();
  const shown = max ? cats.slice(0, max) : cats;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {shown.map((c) => (
        <span
          key={c}
          title={CATEGORIES[c]?.[lang] ?? c}
          className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
            c === "A"
              ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
              : "bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-zinc-300"
          }`}
        >
          {long ? (CATEGORIES[c]?.[lang] ?? c) : (CATEGORIES[c]?.[lang] ?? c)}
        </span>
      ))}
      {max && cats.length > max && <span className="text-[11px] text-zinc-400">+{cats.length - max}</span>}
    </span>
  );
}

export function StatusBadges({ isNew, isUpdated, compact = false }: { isNew?: boolean; isUpdated?: boolean; compact?: boolean }) {
  const { t } = useI18n();
  if (!isNew && !isUpdated) return null;
  return (
    <span className="inline-flex gap-1">
      {isNew && (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black tracking-wide text-white shadow-sm shadow-emerald-500/40">
          <Sparkles className="size-3" />
          {compact ? t("label.new") : t("label.newLong")}
        </span>
      )}
      {isUpdated && (
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-black tracking-wide text-white shadow-sm shadow-brand-500/40">
          <BellRing className="size-3" />
          {compact ? t("label.updated") : t("label.updatedLong")}
        </span>
      )}
    </span>
  );
}

/** Colours of the artist kinds (原型 / 委託 / 合同卓) on exhibitor pages. */
export const artistKindClass: Record<ArtistKind, string> = {
  prototype: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  consign: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  shared: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};
