import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { notFound } from "next/navigation";
import "../globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { I18nProvider } from "@/components/I18nProvider";
import { MobileTabBar } from "@/components/MobileTabBar";
import { isLocale, translate } from "@/lib/i18n";
import { getPublicData } from "@/lib/server-data";
import type { Locale } from "@/lib/types";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export function generateStaticParams() {
  return [{ lang: "ja" }, { lang: "en" }];
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const l: Locale = isLocale(lang) ? lang : "ja";
  const title = translate(l, "site.name");
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://wf2027-info-page.vercel.app"),
    title: { default: `${title} | ${translate(l, "hero.title")}`, template: `%s | ${title}` },
    description: translate(l, "site.description"),
    alternates: { languages: { ja: "/ja", en: "/en" } },
    openGraph: { title, description: translate(l, "site.description"), type: "website", locale: l === "ja" ? "ja_JP" : "en_US" },
    twitter: { card: "summary_large_image" },
    icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/favicon.ico", sizes: "any" }], apple: "/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b10" },
  ],
  width: "device-width",
  initialScale: 1,
};

const themeScript = `try{var t=localStorage.getItem('wf27:theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const data = getPublicData();
  return (
    <html lang={lang} className={`${inter.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <I18nProvider lang={lang}>
          <Header />
          <main className="flex-1 pb-20 md:pb-0">{children}</main>
          <Footer generatedAt={data.meta.lastScan ?? data.generatedAt} />
          <MobileTabBar />
        </I18nProvider>
      </body>
    </html>
  );
}
