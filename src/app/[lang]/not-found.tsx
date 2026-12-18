import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto grid max-w-md place-items-center gap-4 px-6 py-24 text-center">
      <p className="text-6xl font-black text-brand-500">404</p>
      <p className="font-bold">ページが見つかりません / Page not found</p>
      <div className="flex gap-2">
        <Link href="/ja" className="btn-primary">
          日本語トップ
        </Link>
        <Link href="/en" className="btn-ghost">
          English home
        </Link>
      </div>
    </div>
  );
}
