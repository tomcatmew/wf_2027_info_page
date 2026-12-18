import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ExhibitorBrowser } from "@/components/ExhibitorBrowser";
import { Hero } from "@/components/Hero";
import { isLocale } from "@/lib/i18n";
import { getPublicData } from "@/lib/server-data";

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const data = getPublicData();
  return (
    <>
      <Hero lang={lang} data={data} />
      <div className="h-6" />
      <Suspense fallback={<div className="mx-auto h-96 max-w-[1500px] px-6" />}>
        <ExhibitorBrowser />
      </Suspense>
    </>
  );
}
