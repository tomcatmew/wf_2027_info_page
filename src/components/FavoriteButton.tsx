"use client";

import { Heart } from "lucide-react";
import { useFavorites } from "@/lib/favorites";
import { useI18n } from "./I18nProvider";

export function FavoriteButton({ id, size = "md", className = "" }: { id: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const { t } = useI18n();
  const { isFav, toggle } = useFavorites();
  const on = isFav(id);
  const dims = size === "sm" ? "size-8" : size === "lg" ? "size-11" : "size-9";
  const icon = size === "lg" ? "size-5.5" : "size-[18px]";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? t("card.unfav") : t("card.fav")}
      title={on ? t("card.unfav") : t("card.fav")}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(id);
      }}
      className={`grid ${dims} shrink-0 place-items-center rounded-full border backdrop-blur-md transition active:scale-90 ${
        on
          ? "border-rose-500/30 bg-rose-500 text-white shadow-md shadow-rose-500/40"
          : "border-zinc-200/80 bg-white/85 text-zinc-500 hover:text-rose-500 dark:border-white/15 dark:bg-zinc-900/70 dark:text-zinc-300"
      } ${className}`}
    >
      <Heart key={String(on)} className={`${icon} ${on ? "animate-pop fill-current" : ""}`} />
    </button>
  );
}
