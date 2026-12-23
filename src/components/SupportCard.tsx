import { Fragment } from "react";
import { Coffee, ExternalLink, HandHeart, Mail } from "lucide-react";
import { SUPPORT_LINKS } from "@/lib/constants";
import type { Locale } from "@/lib/types";

/** Text that may only wrap between the given parts (Japanese has no spaces, so it would break mid-word). */
const Phrases = ({ parts }: { parts: string[] }) => (
  <span>
    {parts.map((p) => (
      <span key={p} className="inline-block">
        {p}
      </span>
    ))}
  </span>
);

/**
 * Tip links for the developer. Two services, but a visitor only needs one: each option is headed by
 * who it is for, and the likelier one for the page language comes first with the filled button.
 */
export function SupportCard({ lang }: { lang: Locale }) {
  const ja = lang === "ja";
  const ofuse = {
    name: "OFUSE",
    href: SUPPORT_LINKS.ofuse,
    icon: Mail,
    tint: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    who: ja ? "日本国内から" : "In Japan",
    currency: ja ? "日本円" : "Japanese yen",
    note: ja
      ? "100円から、メッセージを添えて送れます。会員登録は不要で、ゲストのままでOKです。"
      : "From ¥100, with a message. You can send as a guest, no sign-up. The page is in Japanese.",
    pay: ja ? "カード・Apple Pay・Google Pay" : "Card, Apple Pay, Google Pay",
    cta: ja ? "OFUSEで応援する" : "Support on OFUSE",
  };
  const kofi = {
    name: "Ko-fi",
    href: SUPPORT_LINKS.kofi,
    icon: Coffee,
    tint: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    who: ja ? "海外から" : "Outside Japan",
    currency: ja ? "米ドル" : "US dollars",
    note: ja ? "好きな金額を、メッセージを添えて送れます。ページは英語です。" : "Any amount you like, with a message. The page is in English.",
    pay: null,
    cta: ja ? "Ko-fiで応援する" : "Support on Ko-fi",
  };
  const options = ja ? [ofuse, kofi] : [kofi, ofuse];
  return (
    <section id="support" className="card-surface no-print scroll-mt-20 space-y-4 p-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <HandHeart className="size-5 shrink-0 text-brand-500" />
          <Phrases parts={ja ? ["個人開発者 TomCat を", "応援してください"] : ["Support TomCat, a solo developer"]} />
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          <Phrases parts={ja ? ["使いやすいほうを1つ選んでください。", "どちらか1つで十分です。"] : ["Pick the one that suits you. One is plenty."]} />
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr]">
        {options.map((o, i) => (
          <Fragment key={o.name}>
            {i > 0 && (
              <div className="flex items-center gap-3 text-xs font-semibold text-zinc-500 sm:flex-col dark:text-zinc-400">
                <span className="h-px flex-1 bg-zinc-200 sm:h-auto sm:w-px dark:bg-white/10" />
                {ja ? "または" : "or"}
                <span className="h-px flex-1 bg-zinc-200 sm:h-auto sm:w-px dark:bg-white/10" />
              </div>
            )}
            <a
              href={o.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col gap-3 rounded-2xl border border-zinc-200 p-4 transition hover:border-brand-400 hover:shadow-md focus-visible:ring-4 focus-visible:ring-brand-500/30 focus-visible:outline-none dark:border-white/10 dark:hover:border-brand-400"
            >
              <span className="flex items-center gap-3">
                <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${o.tint}`}>
                  <o.icon className="size-5" />
                </span>
                <span className="leading-tight">
                  <span className="block text-base font-bold">{o.who}</span>
                  <span className="block text-sm text-zinc-500 dark:text-zinc-400">
                    {o.name} · {o.currency}
                  </span>
                </span>
              </span>
              <span className="flex-1 space-y-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                <span className="block">{o.note}</span>
                {o.pay && <span className="block text-xs text-zinc-500 dark:text-zinc-400">{o.pay}</span>}
              </span>
              <span
                className={
                  i === 0
                    ? "btn-primary w-full group-hover:bg-brand-600"
                    : "btn-ghost w-full group-hover:bg-zinc-50 dark:group-hover:bg-white/10"
                }
              >
                {o.cta} <ExternalLink className="size-3.5" />
              </span>
            </a>
          </Fragment>
        ))}
      </div>
    </section>
  );
}
