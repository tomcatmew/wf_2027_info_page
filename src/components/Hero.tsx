import Link from "next/link";
import { CalendarDays, ExternalLink, MapPin, Newspaper } from "lucide-react";
import { OFFICIAL_SITE } from "@/lib/constants";
import { translate } from "@/lib/i18n";
import type { Locale, PublicData } from "@/lib/types";
import { Countdown, NewUpdatedStats } from "./HeroLive";

export function Hero({ lang, data }: { lang: Locale; data: PublicData }) {
  const t = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(lang, k, v);
  const active = data.exhibitors.filter((e) => !e.withdrawn);
  const withX = active.filter((e) => e.x?.length || e.xAuto?.length).length;
  const withSale = active.filter((e) => e.wfPosts?.some((p) => p.kind === "sale" || p.kind === "license")).length;
  const withPast = active.filter((e) => e.past?.length).length;
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "ja" ? "ja-JP" : "en-US", { timeZone: "Asia/Tokyo", month: "short", day: "numeric" });
  return (
    <section className="mx-auto max-w-[1500px] px-4 pt-6 sm:px-6">
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 via-rose-500 to-indigo-600 p-6 text-white shadow-xl shadow-brand-500/20 sm:p-8">
          <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-white/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 left-1/3 size-80 rounded-full bg-sky-400/30 blur-3xl" />
          <div className="relative space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold backdrop-blur">{t("hero.twoDays")}</span>
              <span className="rounded-full bg-black/20 px-3 py-1 text-xs font-bold backdrop-blur">
                <Countdown />
              </span>
            </div>
            <h1 className="text-3xl leading-tight font-black tracking-tight sm:text-4xl lg:text-5xl">{t("hero.title")}</h1>
            <div className="flex flex-col gap-1.5 text-sm font-medium text-white/90 sm:flex-row sm:gap-5">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="size-4" /> {t("hero.dates")}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" /> {t("hero.venue")}
              </span>
            </div>
            <p className="hidden max-w-2xl text-sm text-white/80 sm:block">{t("site.description")}</p>
            <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
              <a href={`/${lang}`} className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 transition hover:bg-white/15">
                <div className="text-2xl font-black tabular-nums">{active.length.toLocaleString()}</div>
                <div className="text-xs text-white/75">{t("stats.exhibitors")}</div>
              </a>
              <NewUpdatedStats fallbackNew={0} fallbackUpdated={0} />
              <a href={`/${lang}?status=sale&sort=posts`} className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 transition hover:bg-white/15">
                <div className="text-2xl font-black tabular-nums">{withSale.toLocaleString()}</div>
                <div className="text-xs text-white/75">{t("stats.sale")}</div>
              </a>
            </div>
            <p className="hidden text-xs text-white/70 sm:block">
              {lang === "ja"
                ? `X登録 ${withX.toLocaleString()}件・過去WF公式情報 ${withPast.toLocaleString()}件・頒布情報はXの投稿から毎日自動収集`
                : `${withX.toLocaleString()} with X accounts · ${withPast.toLocaleString()} with past-WF info · sale info collected daily from X posts`}
            </p>
          </div>
        </div>
        <aside className="card-surface hidden flex-col p-5 md:flex">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Newspaper className="size-4 text-brand-500" /> {t("news.title")}
            </h2>
            <a href={`${OFFICIAL_SITE}news/`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-semibold text-brand-600">
              {t("news.more")} <ExternalLink className="size-3" />
            </a>
          </div>
          <ul className="flex-1 space-y-1">
            {data.news.slice(0, 5).map((n) => (
              <li key={n.id}>
                <a href={n.url} target="_blank" rel="noopener noreferrer" className="group flex gap-3 rounded-xl px-2 py-2 transition hover:bg-zinc-50 dark:hover:bg-white/5">
                  <time className="w-14 shrink-0 pt-0.5 text-xs font-semibold text-zinc-400 tabular-nums">{fmtDate(n.date)}</time>
                  <span className="line-clamp-2 text-sm font-medium group-hover:text-brand-600">{n.title}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link href={`/${lang}/map`} className="btn-ghost">
              <MapPin className="size-4" /> {t("nav.map")}
            </Link>
            <Link href={`/${lang}/favorites`} className="btn-ghost">
              ♡ {t("nav.favorites")}
            </Link>
          </div>
        </aside>
      </div>
    </section>
  );
}
