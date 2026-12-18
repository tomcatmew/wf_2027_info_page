import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://wf2027-info-page.vercel.app";
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/ja/favorites", "/en/favorites"] }], sitemap: `${base}/sitemap.xml` };
}
