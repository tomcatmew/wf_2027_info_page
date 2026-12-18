import type { MetadataRoute } from "next";
import { getPublicData } from "@/lib/server-data";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://wf2027-info-page.vercel.app";
  const { exhibitors } = getPublicData();
  const pages = ["", "/map", "/about"].flatMap((p) => ["ja", "en"].map((l) => ({ url: `${base}/${l}${p}`, changeFrequency: "daily" as const })));
  const details = exhibitors
    .filter((e) => !e.withdrawn)
    .flatMap((e) => ["ja", "en"].map((l) => ({ url: `${base}/${l}/exhibitors/${e.id}`, changeFrequency: "daily" as const })));
  return [...pages, ...details];
}
