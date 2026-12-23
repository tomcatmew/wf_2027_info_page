import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BellRing, Database, Heart, Map, RefreshCw, ShieldAlert, Sparkles, Tag } from "lucide-react";
import { SupportCard } from "@/components/SupportCard";
import { CONTACT_EMAIL, NEW_DAYS, OFFICIAL_SITE, UPDATED_DAYS } from "@/lib/constants";
import { isLocale, translate } from "@/lib/i18n";
import { getPublicData } from "@/lib/server-data";
import type { Locale } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/[lang]/about">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return { title: translate(lang, "about.title") };
}

function Card({ icon: Icon, title, children }: { icon: typeof Database; title: string; children: React.ReactNode }) {
  return (
    <section className="card-surface space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Icon className="size-5 text-brand-500" /> {title}
      </h2>
      <div className="space-y-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">{children}</div>
    </section>
  );
}

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-600 hover:underline">
    {children}
  </a>
);

export default async function AboutPage({ params }: PageProps<"/[lang]/about">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const l: Locale = lang;
  const { meta, exhibitors } = getPublicData();
  const active = exhibitors.filter((e) => !e.withdrawn);
  const n = (f: (e: (typeof active)[number]) => unknown) => active.filter(f).length.toLocaleString();
  const ja = l === "ja";
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-black tracking-tight">{translate(l, "about.title")}</h1>
      <p className="text-zinc-600 dark:text-zinc-300">
        {ja
          ? "ワンダーフェスティバル2027[冬]（2027年2月13日・14日、幕張メッセ）に出展する全ディーラー・企業の情報を、来場者が探しやすいように1か所にまとめた非公式ナビです。"
          : "An unofficial navigator that gathers everything about every dealer and company exhibiting at Wonder Festival 2027 [Winter] (Feb 13–14, 2027, Makuhari Messe) in one place, so visitors can find what they are looking for."}
      </p>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          [ja ? "出展者" : "Exhibitors", active.length.toLocaleString()],
          [ja ? "過去WF情報あり" : "With past-WF info", n((e) => e.past?.length)],
          [ja ? "Xアカウント" : "X accounts", n((e) => e.x?.length || e.xAuto?.length)],
          [ja ? "ブース番号" : "Booth numbers", n((e) => e.booth)],
        ].map(([k, v]) => (
          <div key={k} className="card-surface p-4">
            <div className="text-2xl font-black tabular-nums">{v}</div>
            <div className="text-xs text-zinc-500">{k}</div>
          </div>
        ))}
      </div>

      <SupportCard lang={l} />

      <Card icon={Database} title={ja ? "データの出どころ" : "Where the data comes from"}>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            {ja ? "公式ディーラーリスト（PDF）" : "The official dealer list (PDF)"} — <A href={OFFICIAL_SITE}>wonfes.jp</A>
            {meta.listCreatedLabel ? ` (${meta.listCreatedLabel}${ja ? "作成" : ""})` : ""}.{" "}
            {ja ? "ゾーン・出展日・出展内容・五十音順はここから。" : "Zones, days, exhibit types and the official (syllabary) order come from it."}
          </li>
          <li>
            {ja
              ? "公式ディーラー検索（ブース番号・出展画像・当日版権タイトル）— 2027年1月公開予定。"
              : "The official dealer search (booth numbers, exhibit images, licensed titles) — to be published in January 2027."}
          </li>
          <li>
            {ja
              ? "過去のワンフェス（2026冬・2026夏）の公式アーカイブ：出展画像・ブース・版権タイトル。今回と内容が異なる場合があります。"
              : "Official archives of past Wonder Festivals (2026 Winter & Summer): exhibit images, booths and licensed titles. This time may differ."}
          </li>
          <li>
            {ja
              ? "出展者のX・Webサイト：調査で確認したもの、利用者からの情報提供、X上で自動で見つけたアカウント、公式出展画像に印字されたアカウント（OCRで自動読み取り）。自動で見つけたもののうち、WFに関する投稿で出展者名を挙げているなどの裏付けがないものは「要確認」と表示しています。"
              : "Exhibitors' X accounts and websites: researched and confirmed links, contributions from visitors, accounts found automatically on X, and handles printed on the official exhibit images (read automatically by OCR). Automatic finds without supporting evidence (such as a WF post naming the dealer) are marked “Needs confirmation”."}
          </li>
          <li>
            {ja
              ? "出展者のX（旧Twitter）投稿：WF2027冬に向けた頒布物の投稿（写真・価格・数量・当日版権）。頒布物の一覧と概要はAIが投稿から抽出しています（投稿時点の情報です）。"
              : "Exhibitors' posts on X about items for sale at WF2027 Winter (photos, prices, quantities, licensed items). Item lists and summaries are extracted from the posts by AI (information as posted)."}
          </li>
          <li>{ja ? "公式サイトの新着情報。" : "Official news from the WF website."}</li>
        </ul>
      </Card>

      <Card icon={RefreshCw} title={ja ? "更新" : "Updates"}>
        <p>{ja ? "このサイトは毎日更新されています。" : "This site is updated daily."}</p>
      </Card>

      <Card icon={Tag} title={ja ? "ラベル" : "Labels"}>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-black text-white">
            <Sparkles className="size-3" /> NEW
          </span>
          <span className="text-xs">
            {ja ? `新しく追加された出展者（追加から${NEW_DAYS}日間）` : `Newly added exhibitors (for ${NEW_DAYS} days after they appear)`}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-500 px-2.5 py-1 text-xs font-black text-white">
            <BellRing className="size-3" /> {ja ? "新着情報" : "UPDATED"}
          </span>
          <span className="text-xs">
            {ja ? `新しい情報が追加された出展者（${UPDATED_DAYS}日間）` : `Exhibitors with newly added information (for ${UPDATED_DAYS} days)`}
          </span>
        </div>
      </Card>

      <Card icon={Heart} title={ja ? "お気に入り" : "Favorites"}>
        <p>
          {ja
            ? "アカウント登録は不要です。お気に入り・メモ・訪問済みチェックはこのブラウザ（ローカルストレージとCookie）に保存され、サーバーには送信されません。共有リンクで他の端末や友人に渡せます。"
            : "No account needed. Favorites, memos and visited marks are stored in this browser (local storage and a cookie) and never sent to a server. Use the share link to move them to another device or share with friends."}
        </p>
      </Card>

      <Card icon={Map} title={ja ? "会場マップ" : "Venue map"}>
        <p>
          {ja
            ? "公式のエリアマップをもとにした概略図です。ブース番号の公開後は、ブース番号（ホール-島-卓）から各ホールの配置図を自動生成し、各ブースをクリックできるようになります。"
            : "A schematic based on the official area map. Once booth numbers are published, a per-hall layout is generated from them (hall-row-table) and every booth becomes clickable."}
        </p>
      </Card>

      <Card icon={ShieldAlert} title={ja ? "注意事項・お問い合わせ" : "Disclaimer & contact"}>
        <p>{translate(l, "footer.disclaimer")}</p>
        <p>
          {ja ? "誤りの報告・情報提供・お問い合わせは、メールでお願いします：" : "For corrections, information or questions, please email "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-brand-600 hover:underline">
            {CONTACT_EMAIL}
          </a>
          {ja ? "" : "."}
        </p>
      </Card>
    </div>
  );
}
