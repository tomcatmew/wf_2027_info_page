import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { VenueMap } from "@/components/VenueMap";
import { isLocale, translate } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/map">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return { title: translate(lang, "map.title"), description: translate(lang, "map.intro") };
}

export default async function MapPage({ params }: PageProps<"/[lang]/map">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <Suspense fallback={<div className="mx-auto h-[70vh] max-w-[1500px] px-6" />}>
      <VenueMap />
    </Suspense>
  );
}
