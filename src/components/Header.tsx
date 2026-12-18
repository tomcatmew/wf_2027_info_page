"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, Info, LayoutGrid, Languages, Map } from "lucide-react";
import { useFavorites } from "@/lib/favorites";
import { useI18n } from "./I18nProvider";
import { ThemeToggle } from "./ThemeToggle";

export function useLocalizedPath() {
  const { lang } = useI18n();
  const pathname = usePathname() ?? `/${lang}`;
  const rest = pathname.replace(/^\/(ja|en)(?=\/|$)/, "");
  return { lang, rest, other: lang === "ja" ? "en" : "ja" } as const;
}

export function Logo() {
  const { lang, t } = useI18n();
  return (
    <Link href={`/${lang}`} className="group flex items-center gap-2.5">
      <span className="relative grid size-9 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-[13px] font-black tracking-tight text-white shadow-md shadow-brand-500/30 transition group-hover:rotate-[-4deg]">
        WF
        <span className="absolute -right-1 -bottom-1 size-3.5 rounded-full bg-sky-400/90" />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-extrabold tracking-tight whitespace-nowrap">{t("site.name")}</span>
        <span className="hidden text-[11px] whitespace-nowrap text-zinc-500 xl:block dark:text-zinc-400">{t("hero.dates")}</span>
      </span>
    </Link>
  );
}

export function Header() {
  const { t } = useI18n();
  const { lang, rest, other } = useLocalizedPath();
  const { ids } = useFavorites();
  const nav = [
    { href: `/${lang}`, label: t("nav.exhibitors"), icon: LayoutGrid, active: rest === "" || rest.startsWith("/exhibitors") },
    { href: `/${lang}/map`, label: t("nav.map"), icon: Map, active: rest.startsWith("/map") },
    { href: `/${lang}/favorites`, label: t("nav.favorites"), icon: Heart, active: rest.startsWith("/favorites"), count: ids.length },
    { href: `/${lang}/about`, label: t("nav.about"), icon: Info, active: rest.startsWith("/about") },
  ];
  const switchLang = () => {
    document.cookie = `NEXT_LOCALE=${other}; path=/; max-age=31536000; SameSite=Lax`;
  };
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-ink-950/75">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="ml-2 hidden items-center gap-0.5 md:flex lg:ml-4 lg:gap-1">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`relative flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-semibold whitespace-nowrap transition lg:px-3 ${
                n.active
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10"
              }`}
            >
              <n.icon className="size-4 shrink-0" />
              <span className={n.href.endsWith("/about") ? "hidden lg:inline" : ""}>{n.label}</span>
              {!!n.count && (
                <span className="ml-0.5 rounded-full bg-brand-500 px-1.5 text-[11px] leading-5 font-bold text-white">{n.count}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Link
            href={`/${other}${rest}`}
            onClick={switchLang}
            hrefLang={other}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10"
          >
            <Languages className="size-4" />
            {t("nav.language")}
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
