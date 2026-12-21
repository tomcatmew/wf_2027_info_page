"use client";

import Link from "next/link";
import { memo } from "react";
import { BellRing, Globe, MapPin, Palette } from "lucide-react";
import { pick, xAutoHint } from "@/lib/i18n";
import { tableArtists, type IndexedExhibitor } from "@/lib/search";
import { CategoryChips, DayBadge, StatusBadges, ZoneBadge } from "./Badges";
import { XLogo } from "./BrandIcons";
import { Cover } from "./Cover";
import { FavoriteButton } from "./FavoriteButton";
import { useI18n } from "./I18nProvider";

export function BoothLabel({ e, compact = false }: { e: IndexedExhibitor; compact?: boolean }) {
  const { t } = useI18n();
  if (e.booth)
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white dark:bg-white dark:text-zinc-900">
        <MapPin className="size-3" />
        {e.booth}
      </span>
    );
  const hallText = e.halls.includes("-") ? t("card.hallsRange", { h: e.halls.replace("-", "–") }) : t("card.halls", { h: e.halls });
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400" title={t("card.boothTba")}>
      <MapPin className="size-3" />
      {hallText}
      {!compact && <span className="hidden sm:inline">· {t("card.boothTba")}</span>}
    </span>
  );
}

function CardImpl({ e, onOpen }: { e: IndexedExhibitor; onOpen: (id: string) => void }) {
  const { lang, t } = useI18n();
  const blurAdult = e.zone === "adult" || e.cats.includes("A");
  const latest = e._isUpdated ? e.updates?.find((u) => u.type !== "booth") : undefined;
  const titles = e.titles?.length ? e.titles : e.past?.find((p) => p.titles?.length)?.titles;
  const salePost = e.wfPosts?.find((p) => p.kind === "sale" || p.kind === "license");
  const blurb = pick(lang, e.sells) || (salePost ? salePost.text.replace(/\s+/g, " ") : "") || pick(lang, e.desc) || e.bio;
  const artists = tableArtists(e);
  return (
    <Link
      href={`/${lang}/exhibitors/${e.id}`}
      scroll={false}
      onClick={(ev) => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return;
        ev.preventDefault();
        onOpen(e.id);
      }}
      className="group card-surface flex flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-zinc-900/5 focus-visible:ring-4 focus-visible:ring-brand-500/30 focus-visible:outline-none dark:hover:shadow-black/40"
    >
      <div className="relative">
        <Cover
          id={e.id}
          name={e.name}
          src={e._cover?.src}
          zone={e.zone}
          className="aspect-[5/4] w-full bg-zinc-100 dark:bg-zinc-800"
          imgClassName={`transition duration-500 group-hover:scale-[1.03] ${blurAdult ? "blur-md" : ""}`}
        />
        <div className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1">
          <StatusBadges isNew={e._isNew} isUpdated={e._isUpdated} compact />
        </div>
        <FavoriteButton id={e.id} className="absolute top-2.5 right-2.5" />
        {e._cover?.kind === "past" && (
          <span className="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur">
            {t("card.pastImage", { e: e._cover.event ?? "" })}
          </span>
        )}
        {e._cover?.kind === "official" && (
          <span className="absolute bottom-2 left-2 rounded-md bg-brand-500/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
            WF2027W {t("card.officialImage")}
          </span>
        )}
        {e._cover?.kind === "product" && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-brand-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
            <XLogo className="size-2.5" /> {t("card.product")}
            {(() => {
              const n = (e.wfPosts ?? []).reduce((s, p) => s + p.media.length, 0);
              return n > 1 ? <span className="opacity-80">· 📷{n}</span> : null;
            })()}
          </span>
        )}
        {e._prices.length > 0 && (
          <span className="absolute right-2 bottom-2 flex gap-1">
            {e._prices.slice(0, 2).map((p) => (
              <span key={p} className="rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-bold text-white backdrop-blur">
                {p}
              </span>
            ))}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <div className="flex items-start gap-2">
          <h3 className="line-clamp-2 flex-1 text-[15px] leading-snug font-bold tracking-tight">{e.name}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ZoneBadge zone={e.zone} />
          <DayBadge days={e.days} />
          <BoothLabel e={e} compact />
          {artists.length > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300"
              title={t("card.artistsHint", { names: artists.map((a) => a.name).join(", ") })}
            >
              <Palette className="size-3" />
              {t("card.artists", { n: artists.length })}
            </span>
          )}
        </div>
        <CategoryChips cats={e.cats} max={5} />
        {titles && titles.length > 0 && (
          <p className="line-clamp-1 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-semibold text-zinc-600 dark:text-zinc-300">{t("card.titles")}:</span> {titles.join(" / ")}
          </p>
        )}
        {blurb && <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{blurb}</p>}
        {latest && (
          <p className="line-clamp-2 rounded-lg bg-brand-50 px-2 py-1.5 text-xs text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
            <BellRing className="mr-1 inline size-3" />
            {pick(lang, latest.summary)}
          </p>
        )}
        <div className="mt-auto flex items-center gap-2 pt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {e.x?.[0] ? (
            <span className="inline-flex min-w-0 items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
              <XLogo className="size-3 shrink-0" />
              <span className="truncate">@{e.x[0]}</span>
            </span>
          ) : e.xAuto?.[0] ? (
            <span className="inline-flex min-w-0 items-center gap-1 text-zinc-400" title={xAutoHint(e.xAuto[0].source, lang)}>
              <XLogo className="size-3 shrink-0" />
              <span className="truncate">@{e.xAuto[0].handle}?</span>
            </span>
          ) : null}
          {e.website && <Globe className="size-3.5 shrink-0" aria-label="website" />}
        </div>
      </div>
    </Link>
  );
}

export const ExhibitorCard = memo(CardImpl);

function RowImpl({ e, onOpen }: { e: IndexedExhibitor; onOpen: (id: string) => void }) {
  const { lang } = useI18n();
  const blurAdult = e.zone === "adult" || e.cats.includes("A");
  return (
    <Link
      href={`/${lang}/exhibitors/${e.id}`}
      scroll={false}
      onClick={(ev) => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return;
        ev.preventDefault();
        onOpen(e.id);
      }}
      className="group flex items-center gap-3 border-b border-zinc-100 px-3 py-2.5 transition last:border-0 hover:bg-zinc-50 dark:border-white/5 dark:hover:bg-white/5"
    >
      <Cover
        id={e.id}
        name={e.name}
        src={e._cover?.src}
        zone={e.zone}
        className="size-14 shrink-0 rounded-lg bg-zinc-100 dark:bg-zinc-800 [&_span]:text-2xl"
        imgClassName={blurAdult ? "blur-sm" : ""}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-bold">{e.name}</span>
          <StatusBadges isNew={e._isNew} isUpdated={e._isUpdated} compact />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <ZoneBadge zone={e.zone} />
          <DayBadge days={e.days} />
          <BoothLabel e={e} compact />
          <CategoryChips cats={e.cats} max={4} />
          {(e.x?.[0] ?? e.xAuto?.[0]?.handle) && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] ${e.x?.[0] ? "text-zinc-500" : "text-zinc-400"}`}
              title={!e.x?.[0] && e.xAuto?.[0] ? xAutoHint(e.xAuto[0].source, lang) : undefined}
            >
              <XLogo className="size-3" />@{e.x?.[0] ?? `${e.xAuto?.[0]?.handle}?`}
            </span>
          )}
        </div>
      </div>
      <FavoriteButton id={e.id} size="sm" />
    </Link>
  );
}

export const ExhibitorRow = memo(RowImpl);
