"use client";

import Link from "next/link";
import { Heart, Info, LayoutGrid, Map } from "lucide-react";
import { useFavorites } from "@/lib/favorites";
import { useLocalizedPath } from "./Header";
import { useI18n } from "./I18nProvider";

export function MobileTabBar() {
  const { t } = useI18n();
  const { lang, rest } = useLocalizedPath();
  const { ids } = useFavorites();
  const items = [
    { href: `/${lang}`, label: t("nav.exhibitors"), icon: LayoutGrid, active: rest === "" || rest.startsWith("/exhibitors") },
    { href: `/${lang}/map`, label: t("nav.map"), icon: Map, active: rest.startsWith("/map") },
    { href: `/${lang}/favorites`, label: t("nav.favorites"), icon: Heart, active: rest.startsWith("/favorites"), count: ids.length },
    { href: `/${lang}/about`, label: t("nav.about"), icon: Info, active: rest.startsWith("/about") },
  ];
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden dark:border-white/10 dark:bg-ink-950/90">
      <div className="grid grid-cols-4">
        {items.map((it) => (
          <Link
            key={it.href}
            href={it.href}
            className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${
              it.active ? "text-brand-600 dark:text-brand-400" : "text-zinc-500 dark:text-zinc-400"
            }`}
          >
            <it.icon className={`size-5 ${it.active && it.icon === Heart ? "fill-current" : ""}`} />
            {it.label}
            {!!it.count && (
              <span className="absolute top-1 left-1/2 ml-2 rounded-full bg-brand-500 px-1.5 text-[10px] leading-4 font-bold text-white">
                {it.count}
              </span>
            )}
          </Link>
        ))}
      </div>
    </nav>
  );
}
