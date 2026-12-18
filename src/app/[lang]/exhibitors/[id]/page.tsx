import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ExhibitorDetail } from "@/components/ExhibitorDetail";
import { CATEGORIES, DAYS, ZONES } from "@/lib/constants";
import { isLocale, pick, translate } from "@/lib/i18n";
import { getExhibitor, getPublicData } from "@/lib/server-data";

export function generateStaticParams() {
  return getPublicData().exhibitors.map((e) => ({ id: e.id }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/exhibitors/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  const e = getExhibitor(id);
  if (!e || !isLocale(lang)) return {};
  const cats = e.cats.map((c) => CATEGORIES[c]?.[lang] ?? c).join(" / ");
  const where = e.booth ? `${translate(lang, "card.booth")} ${e.booth}` : `${ZONES[e.zone][lang]} · ${DAYS[e.days][lang]}`;
  const sells = pick(lang, e.sells);
  const description = [sells || pick(lang, e.desc), `${where} · ${cats}`, e.titles?.length ? `#${e.titles.join(" #")}` : ""].filter(Boolean).join(" — ");
  const image = e.thumb ? `${e.thumb.src}?name=medium` : (e.image ?? e.past?.find((p) => p.image)?.image);
  return {
    title: e.name,
    description,
    alternates: { languages: { ja: `/ja/exhibitors/${e.id}`, en: `/en/exhibitors/${e.id}` } },
    openGraph: { title: e.name, description, ...(image ? { images: [{ url: image }] } : {}) },
  };
}

export default async function ExhibitorPage({ params }: PageProps<"/[lang]/exhibitors/[id]">) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  const e = getExhibitor(id);
  if (!e) notFound();
  const { meta } = getPublicData();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <Link href={`/${lang}`} className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white">
        <ArrowLeft className="size-4" /> {translate(lang, "detail.back")}
      </Link>
      <div className="card-surface p-5 sm:p-8">
        <ExhibitorDetail e={e} baselineDate={meta.baselineDate} variant="page" />
      </div>
    </div>
  );
}
