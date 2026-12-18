import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "404 | WF2027 Winter Navi",
};

export default function GlobalNotFound() {
  return (
    <html lang="ja">
      <body className="grid min-h-dvh place-items-center bg-[#f6f6f8] p-6 font-sans text-zinc-900">
        <div className="max-w-md space-y-4 text-center">
          <p className="text-6xl font-black text-orange-500">404</p>
          <p className="font-bold">ページが見つかりません / Page not found</p>
          <div className="flex justify-center gap-2">
            <Link href="/ja" className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white">
              日本語トップ
            </Link>
            <Link href="/en" className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-semibold">
              English home
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
