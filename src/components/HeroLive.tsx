"use client";

import { useMemo } from "react";
import { EVENT_START } from "@/lib/constants";
import { computeLabels } from "@/lib/search";
import { useExhibitorData } from "@/lib/useData";
import { useNow } from "@/lib/useMounted";
import { useI18n } from "./I18nProvider";

export function Countdown() {
  const { t } = useI18n();
  const now = useNow();
  if (now === null) return <span className="opacity-0">…</span>;
  const start = Date.parse(EVENT_START);
  const end = Date.parse("2027-02-14T17:00:00+09:00");
  if (now > end) return <>{t("hero.over")}</>;
  if (now >= start) return <>{t("hero.today")}</>;
  const days = Math.ceil((start - now) / 86_400_000);
  return <>{t("hero.countdown", { n: days })}</>;
}

/** Live counters that depend on the current time (labels expire). */
function useLiveCounts(fallbackNew: number, fallbackUpdated: number) {
  const { data } = useExhibitorData();
  const now = useNow();
  return useMemo(() => {
    if (!data || now === null) return { n: fallbackNew, u: fallbackUpdated };
    let n = 0;
    let u = 0;
    for (const e of data.exhibitors) {
      if (e.withdrawn) continue;
      const l = computeLabels(e, data.meta.baselineDate, now);
      if (l.isNew) n++;
      if (l.isUpdated) u++;
    }
    return { n, u };
  }, [data, now, fallbackNew, fallbackUpdated]);
}

export function NewUpdatedStats({ fallbackNew, fallbackUpdated }: { fallbackNew: number; fallbackUpdated: number }) {
  const { t, lang } = useI18n();
  const { n, u } = useLiveCounts(fallbackNew, fallbackUpdated);
  const href = (s: string) => `/${lang}?status=${s}`;
  return (
    <>
      <a href={href("new")} className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 transition hover:bg-white/15">
        <div className="text-2xl font-black tabular-nums">{n.toLocaleString()}</div>
        <div className="text-xs text-white/75">{t("stats.new")}</div>
      </a>
      <a href={href("updated")} className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 transition hover:bg-white/15">
        <div className="text-2xl font-black tabular-nums">{u.toLocaleString()}</div>
        <div className="text-xs text-white/75">{t("stats.updated")}</div>
      </a>
    </>
  );
}
