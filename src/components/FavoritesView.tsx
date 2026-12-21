"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, CheckCircle2, Circle, Copy, Heart, MapPin, Printer, Share2, Trash2 } from "lucide-react";
import { DAYS, ZONES } from "@/lib/constants";
import { decodeShare, encodeShare, useFavorites } from "@/lib/favorites";
import { xAutoHint } from "@/lib/i18n";
import type { IndexedExhibitor } from "@/lib/search";
import { useExhibitorData } from "@/lib/useData";
import { useMounted } from "@/lib/useMounted";
import { CategoryChips, DayBadge, StatusBadges, ZoneBadge } from "./Badges";
import { XLogo } from "./BrandIcons";
import { Cover } from "./Cover";
import { DetailModal } from "./DetailModal";
import { BoothLabel } from "./ExhibitorCard";
import { FavoriteButton } from "./FavoriteButton";
import { useI18n } from "./I18nProvider";

type Group = "day" | "zone" | "hall" | "none";

export function FavoritesView() {
  const { t, lang } = useI18n();
  const mounted = useMounted();
  const sp = useSearchParams();
  const { data, byId } = useExhibitorData();
  const favs = useFavorites();
  const [group, setGroup] = useState<Group>("day");
  const [copied, setCopied] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const shared = useMemo(() => decodeShare(sp.get("share")), [sp]);

  const items = useMemo(
    () =>
      favs.ids
        .map((id) => byId.get(id))
        .filter((e): e is IndexedExhibitor => !!e)
        .sort((a, b) => a._boothKey - b._boothKey || a.rank - b.rank),
    [favs.ids, byId],
  );
  const sharedItems = useMemo(() => shared.map((id) => byId.get(id)).filter((e): e is IndexedExhibitor => !!e), [shared, byId]);
  const sharedNew = sharedItems.filter((e) => !favs.ids.includes(e.id));

  const groups = useMemo(() => {
    const m = new Map<string, IndexedExhibitor[]>();
    for (const e of items) {
      const key =
        group === "day"
          ? DAYS[e.days][lang]
          : group === "zone"
            ? ZONES[e.zone][lang]
            : group === "hall"
              ? e.hall
                ? t("card.halls", { h: e.hall })
                : t("card.hallsRange", { h: e.halls.replace("-", "–") })
              : "";
      m.set(key, [...(m.get(key) ?? []), e]);
    }
    return [...m.entries()];
  }, [items, group, lang, t]);

  const visitedCount = items.filter((e) => favs.visited[e.id]).length;
  const shareLink = () => {
    const url = `${window.location.origin}/${lang}/favorites?share=${encodeShare(favs.ids)}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const openEx = openId ? (byId.get(openId) ?? null) : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight sm:text-3xl">
            <Heart className="size-7 fill-rose-500 text-rose-500" /> {t("fav.title")}
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t("fav.intro")}</p>
        </div>
        {mounted && items.length > 0 && (
          <div className="no-print flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={shareLink}>
              {copied ? <Check className="size-4 text-emerald-500" /> : <Share2 className="size-4" />}
              {copied ? t("fav.copied") : t("fav.export")}
            </button>
            <button type="button" className="btn-ghost" onClick={() => window.print()}>
              <Printer className="size-4" /> {t("fav.print")}
            </button>
            <button
              type="button"
              className="btn-ghost text-rose-600"
              onClick={() => {
                if (window.confirm(t("fav.clearConfirm"))) favs.clear();
              }}
            >
              <Trash2 className="size-4" /> {t("fav.clear")}
            </button>
          </div>
        )}
      </div>

      {mounted && sharedItems.length > 0 && (
        <div className="no-print card-surface mb-6 space-y-3 border-brand-300 p-4 dark:border-brand-500/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">{t("fav.shared", { n: sharedItems.length })}</h2>
            {sharedNew.length > 0 && (
              <button type="button" className="btn-primary" onClick={() => favs.addMany(sharedNew.map((e) => e.id))}>
                <Copy className="size-4" /> {t("fav.addAll")} (+{sharedNew.length})
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sharedItems.map((e) => (
              <button key={e.id} type="button" onClick={() => setOpenId(e.id)} className="chip chip-off">
                {favs.ids.includes(e.id) && <Heart className="size-3 fill-rose-500 text-rose-500" />}
                {e.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {!mounted || !data ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="skeleton h-24" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card-surface p-10 text-center">
          <Heart className="mx-auto mb-3 size-10 text-zinc-300" />
          <p className="text-sm text-zinc-500">{t("fav.empty")}</p>
          <Link href={`/${lang}`} className="btn-primary mt-4">
            {t("nav.exhibitors")}
          </Link>
        </div>
      ) : (
        <>
          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm">
              <span className="font-bold">{t("fav.count", { n: items.length })}</span>
              <span className="text-zinc-500">{t("fav.progress", { v: visitedCount, n: items.length })}</span>
              <div className="h-2 w-32 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(visitedCount / items.length) * 100}%` }} />
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-zinc-500">{t("fav.groupBy")}</span>
              {(["day", "zone", "hall", "none"] as Group[]).map((g) => (
                <button key={g} type="button" onClick={() => setGroup(g)} className={`chip ${group === g ? "chip-on" : "chip-off"}`}>
                  {t(g === "day" ? "fav.groupDay" : g === "zone" ? "fav.groupZone" : g === "hall" ? "fav.groupHall" : "fav.groupNone")}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-8">
            {groups.map(([label, list]) => (
              <section key={label || "all"} className="space-y-3">
                {label && (
                  <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-500">
                    {label} <span className="rounded-full bg-zinc-200 px-2 text-xs dark:bg-white/10">{list.length}</span>
                  </h2>
                )}
                <ul className="space-y-3">
                  {list.map((e) => {
                    const visited = !!favs.visited[e.id];
                    return (
                      <li key={e.id} className={`card-surface flex gap-3 p-3 transition sm:gap-4 ${visited ? "opacity-60" : ""}`}>
                        <button type="button" onClick={() => setOpenId(e.id)} className="shrink-0">
                          <Cover id={e.id} name={e.name} src={e._cover?.src} zone={e.zone} className="size-20 rounded-xl bg-zinc-100 sm:size-24 dark:bg-zinc-800 [&_span]:text-3xl" imgClassName={e.zone === "adult" ? "blur-sm" : ""} />
                        </button>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start gap-2">
                            <button type="button" onClick={() => setOpenId(e.id)} className={`flex-1 text-left font-bold hover:text-brand-600 ${visited ? "line-through" : ""}`}>
                              {e.name}
                            </button>
                            <FavoriteButton id={e.id} size="sm" className="no-print" />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <BoothLabel e={e} />
                            <ZoneBadge zone={e.zone} />
                            <DayBadge days={e.days} />
                            <StatusBadges isNew={e._isNew} isUpdated={e._isUpdated} compact />
                          </div>
                          <CategoryChips cats={e.cats} />
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {e.x?.[0] ? (
                              <a href={`https://x.com/${e.x[0]}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-zinc-600 hover:underline dark:text-zinc-300">
                                <XLogo className="size-3" />@{e.x[0]}
                              </a>
                            ) : e.xAuto?.[0] ? (
                              <a
                                href={`https://x.com/${e.xAuto[0].handle}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={xAutoHint(e.xAuto[0].source, lang)}
                                className="inline-flex items-center gap-1 font-semibold text-zinc-500 hover:underline dark:text-zinc-400"
                              >
                                <XLogo className="size-3" />@{e.xAuto[0].handle}?
                                <span className="rounded bg-amber-500/15 px-1 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                  {e.xAuto[0].source === "ocr" ? "OCR" : lang === "ja" ? "要確認" : "Needs confirmation"}
                                </span>
                              </a>
                            ) : null}
                            <Link href={`/${lang}/map?focus=${e.id}`} className="no-print inline-flex items-center gap-1 font-semibold text-brand-600">
                              <MapPin className="size-3" /> {t("detail.showOnMap")}
                            </Link>
                          </div>
                          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                            <input
                              defaultValue={favs.notes[e.id] ?? ""}
                              onBlur={(ev) => favs.setNote(e.id, ev.target.value.trim())}
                              placeholder={t("fav.memo")}
                              className="input !py-1.5 text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => favs.setVisited(e.id, !visited)}
                              className={`chip shrink-0 !py-1.5 ${visited ? "chip-on !border-emerald-500 !bg-emerald-500" : "chip-off"}`}
                            >
                              {visited ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}
                              {t("fav.visited")}
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
      {data && (
        <DetailModal
          exhibitor={openEx}
          baselineDate={data.meta.baselineDate}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}
