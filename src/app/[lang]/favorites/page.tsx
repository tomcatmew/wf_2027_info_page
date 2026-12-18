import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FavoritesView } from "@/components/FavoritesView";
import { isLocale, translate } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/favorites">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return { title: translate(lang, "fav.title"), robots: { index: false } };
}

export default async function FavoritesPage({ params }: PageProps<"/[lang]/favorites">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <Suspense fallback={<div className="mx-auto h-[60vh] max-w-5xl px-6" />}>
      <FavoritesView />
    </Suspense>
  );
}
