"use client";

import { Mail } from "lucide-react";
import { CONTACT_EMAIL, OFFICIAL_SITE, OFFICIAL_X } from "@/lib/constants";
import { XLogo } from "./BrandIcons";
import { useI18n } from "./I18nProvider";

export function Footer({ generatedAt }: { generatedAt: string }) {
  const { t, lang } = useI18n();
  const date = new Date(generatedAt).toLocaleString(lang === "ja" ? "ja-JP" : "en-US", {
    timeZone: "Asia/Tokyo",
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <footer className="no-print mt-16 border-t border-zinc-200/70 bg-white/60 dark:border-white/10 dark:bg-white/[0.02]">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-4 px-4 py-8 text-sm text-zinc-500 sm:px-6 md:flex-row md:items-start md:justify-between dark:text-zinc-400">
        <div className="max-w-2xl space-y-2">
          <p>{t("footer.disclaimer")}</p>
          <p className="text-xs">{t("footer.updated", { d: `${date} JST` })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a className="btn-ghost !py-1.5 text-xs" href={OFFICIAL_SITE} target="_blank" rel="noopener noreferrer">
            {t("footer.official")}
          </a>
          <a className="btn-ghost !py-1.5 text-xs" href={`https://x.com/${OFFICIAL_X}`} target="_blank" rel="noopener noreferrer">
            <XLogo className="size-3.5" /> @{OFFICIAL_X}
          </a>
          <a className="btn-ghost !py-1.5 text-xs" href={`mailto:${CONTACT_EMAIL}`}>
            <Mail className="size-3.5" /> {t("footer.contact")}: {CONTACT_EMAIL}
          </a>
        </div>
      </div>
    </footer>
  );
}
