import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BellRing, Database, Heart, Map, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { NEW_DAYS, OFFICIAL_SITE, REPO_URL, UPDATED_DAYS } from "@/lib/constants";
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

      <Card icon={Database} title={ja ? "データの出どころ" : "Where the data comes from"}>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            {ja ? "公式ディーラーリスト（PDF）" : "The official dealer list (PDF)"} — <A href={OFFICIAL_SITE}>wonfes.jp</A>
            {meta.listCreatedLabel ? ` (${meta.listCreatedLabel}${ja ? "作成" : ""})` : ""}.{" "}
            {ja ? "ゾーン・出展日・出展内容・五十音順はここから。" : "Zones, days, exhibit types and the official (syllabary) order come from it."}
          </li>
          <li>
            {ja
              ? "公式ディーラー検索（ブース番号・出展画像・当日版権タイトル）— 公開され次第（2027年1月予定）自動で取り込みます。"
              : "The official dealer search (booth numbers, exhibit images, licensed titles) — imported automatically as soon as it is published (planned for January 2027)."}
          </li>
          <li>
            {ja
              ? "過去のワンフェス（2026冬・2026夏）の公式アーカイブ：出展画像・ブース・版権タイトル。今回と内容が異なる場合があります。"
              : "Official archives of past Wonder Festivals (2026 Winter & Summer): exhibit images, booths and licensed titles. This time may differ."}
          </li>
          <li>
            {ja
              ? "出展者のX・Webサイト：調査で確認したもの、公式出展画像に印字されたアカウント（OCRで自動読み取り・未確認表示）、利用者からの情報提供。"
              : "Exhibitors' X accounts and websites: researched and confirmed links, handles printed on the official exhibit images (read automatically by OCR, marked as unverified) and contributions from visitors."}
          </li>
          <li>
            {ja
              ? "出展者のX（旧Twitter）投稿：各出展者のXアカウントをX上で検索して照合し、WF2027冬に向けた頒布物の投稿（写真・価格・数量・当日版権）を毎日収集。AIが投稿から頒布物の一覧と概要を抽出しています（投稿時点の情報です）。"
              : "Exhibitors' posts on X: each exhibitor's X account is looked up on X and matched, and their WF2027 posts about items for sale (photos, prices, quantities, licensed items) are collected daily. An AI extracts item lists and summaries from the posts (information as posted)."}
          </li>
          <li>{ja ? "公式サイトの新着情報。" : "Official news from the WF website."}</li>
        </ul>
      </Card>

      <Card icon={RefreshCw} title={ja ? "毎晩の自動更新" : "Nightly updates"}>
        <p>
          {ja
            ? "毎晩3:00（日本時間）にGitHub Actionsが公式リスト・公式ディーラー検索・新着情報・出展者サイトのフィード・（設定時は）X公式APIを巡回し、変更があればサイトを自動で再構築します。"
            : "Every night at 03:00 JST a GitHub Actions job re-checks the official list, the official dealer search, official news, exhibitors' website feeds and (when configured) the official X API, and rebuilds the site automatically when something changed."}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-black text-white">
            <Sparkles className="size-3" /> NEW
          </span>
          <span className="text-xs">
            {ja ? `前回までのリストになかった出展者（追加から${NEW_DAYS}日間）` : `Exhibitors that were not on the list before (for ${NEW_DAYS} days after they appear)`}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-500 px-2.5 py-1 text-xs font-black text-white">
            <BellRing className="size-3" /> {ja ? "新着情報" : "UPDATED"}
          </span>
          <span className="text-xs">
            {ja
              ? `新しい出展画像・版権タイトル・WF関連のX投稿・サイト更新などが見つかった出展者（${UPDATED_DAYS}日間）`
              : `Exhibitors with new information — official image or licensed titles, WF-related X posts, website posts (for ${UPDATED_DAYS} days)`}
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
          {ja ? "誤りの報告・情報提供は" : "Report mistakes or contribute information via"} <A href={`${REPO_URL}/issues`}>GitHub Issues</A>
          {ja ? "へお願いします。" : "."}
        </p>
      </Card>
    </div>
  );
}
