"use client";

import { type KeyboardEvent, type MouseEvent, useRef, useState } from "react";
import { Coffee, CreditCard, ExternalLink, HandHeart, Heart, JapaneseYen, Loader2, Mail, UserRoundCheck } from "lucide-react";
import { SUPPORT_LINKS } from "@/lib/constants";
import type { Locale } from "@/lib/types";

type Service = "ofuse" | "kofi";
const SERVICES = [
  { id: "ofuse", name: "OFUSE" },
  { id: "kofi", name: "Ko-fi" },
] as const;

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

/** Opens the link in a small window over the page; phones and blocked pop-ups get the plain new tab instead. */
function openWindow(e: MouseEvent<HTMLAnchorElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || window.innerWidth < 640) return;
  const width = 480;
  const height = Math.min(840, window.screen.availHeight - 80);
  const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
  const top = Math.round(window.screenY + Math.max(0, (window.outerHeight - height) / 2));
  const w = window.open(e.currentTarget.href, "_blank", `popup,width=${width},height=${height},left=${left},top=${top}`);
  if (!w) return;
  e.preventDefault();
  w.opener = null;
}

/** OFUSE's official icon, in the two colours it comes in (its guideline forbids recolouring it). */
const OfuseIcon = ({ className }: { className: string }) => (
  <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/ofuse/icon-blue.svg" alt="" className={`${className} dark:hidden`} />
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/ofuse/icon-white.svg" alt="" className={`${className} hidden dark:block`} />
  </>
);

/**
 * A small creator page in OFUSE's colours. OFUSE has no embeddable form: its own widget only opens a window,
 * and its letter page pays through Stripe's hosted checkout, which stays blank inside an iframe. So the button
 * opens the real form in a window.
 *
 * The logo and icon are unaltered files from https://ofuse.me/kit. Its guideline asks for a logo at least 90px
 * wide with nothing within a letter gap of it, and for OFUSE not to be promoted for tipping (投げ銭): here it is
 * a fan letter.
 */
function OfusePanel({ ja }: { ja: boolean }) {
  const facts = [
    { icon: JapaneseYen, parts: ja ? ["100円から"] : ["From ¥100"] },
    { icon: UserRoundCheck, parts: ja ? ["会員登録", "なしでOK"] : ["No sign\u2011up needed"] },
    { icon: CreditCard, parts: ja ? ["カード・", "Apple Pay・", "Google Pay"] : ["Card, Apple\u00a0Pay, Google\u00a0Pay"] },
  ];
  return (
    <div className="pb-6 text-center">
      <div className="relative h-28 overflow-hidden bg-[#2882a7]">
        <Mail className="absolute -bottom-5 left-4 size-20 -rotate-12 text-white/15" strokeWidth={1.25} aria-hidden />
        <Heart className="absolute right-5 -bottom-3 size-16 rotate-12 text-white/15" strokeWidth={1.25} aria-hidden />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ofuse/logo-white.svg" alt="OFUSE" className="absolute top-5 left-1/2 h-auto w-32 -translate-x-1/2" />
      </div>
      <div className="px-4 sm:px-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/tomcat.webp" alt="" width={96} height={96} className="relative mx-auto -mt-12 size-24 rounded-full ring-4 ring-white dark:ring-zinc-900" />
        <p className="mt-2 text-xl font-extrabold">TomCat</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{ja ? "このサイトの開発者" : "Developer of this website"}</p>
        <a
          href={SUPPORT_LINKS.ofuseProfile}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1 text-xs font-semibold text-zinc-600 transition hover:border-[#2882a7] dark:border-white/15 dark:text-zinc-300 dark:hover:border-white/50"
        >
          <OfuseIcon className="h-4 w-auto" /> {SUPPORT_LINKS.ofuseProfile.replace("https://", "")}
        </a>

        <div className="mt-5 overflow-hidden rounded-2xl border border-zinc-200 bg-[#eff2f4] dark:border-white/10 dark:bg-white/5">
          <div
            aria-hidden
            className="h-2 bg-white dark:bg-zinc-200"
            style={{ backgroundImage: "repeating-linear-gradient(-55deg, #2882a7 0 14px, transparent 14px 24px, #ef8493 24px 38px, transparent 38px 48px)" }}
          />
          <div className="space-y-4 p-5">
            <p className="font-bold text-balance">
              <Phrases parts={ja ? ["ファンレターで\u00a0", "TomCat を応援できます"] : ["Cheer TomCat on with a fan letter"]} />
            </p>
            <a
              href={SUPPORT_LINKS.ofuse}
              target="_blank"
              rel="noopener noreferrer"
              onClick={openWindow}
              className="mx-auto flex w-full max-w-xs items-center justify-center gap-2 rounded-full bg-[#237595] px-3 py-3.5 font-bold whitespace-nowrap text-white shadow-md shadow-[#237595]/25 transition hover:bg-[#1c627e] active:scale-[0.98]"
            >
              <Mail className="size-5" /> {ja ? "ファンレターを送る" : "Send a fan letter"} <ExternalLink className="size-3.5 opacity-80" />
            </a>
            {!ja && <p className="text-xs text-zinc-600 dark:text-zinc-400">The OFUSE form is in Japanese.</p>}
          </div>
        </div>

        <ul className="mt-4 grid grid-cols-3 gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
          {facts.map((f) => (
            <li key={f.parts[0]} className="flex flex-col items-center gap-1.5 text-balance">
              <span className="grid size-9 place-items-center rounded-full bg-[#2882a7]/10 text-[#2882a7] dark:bg-white/10 dark:text-sky-300">
                <f.icon className="size-4.5" />
              </span>
              <Phrases parts={f.parts} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Ko-fi's own tip panel (the iframe from its Widgets page). */
function KofiPanel({ ja }: { ja: boolean }) {
  return (
    <div>
      <div className="relative bg-[#f9f9f9]">
        <div className="absolute inset-0 grid place-items-center">
          <Loader2 className="size-6 animate-spin text-zinc-400" />
        </div>
        <iframe
          src={`${SUPPORT_LINKS.kofi}/?hidefeed=true&widget=true&embed=true&preview=true`}
          title={ja ? "Ko-fiで TomCat を応援する" : "Support TomCat on Ko-fi"}
          allow="payment"
          className="relative block h-[640px] w-full border-0"
        />
      </div>
      <p className="border-t border-zinc-200 px-4 py-3 text-center text-xs text-zinc-500 dark:border-white/10 dark:text-zinc-400">
        {ja ? "表示されない場合は " : "Not showing? "}
        <a href={SUPPORT_LINKS.kofi} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-600 hover:underline">
          {ja ? "Ko-fiのページを開く" : "Open the Ko-fi page"}
        </a>
      </p>
    </div>
  );
}

/** Tip window for the developer: OFUSE first, with a switch to Ko-fi. A visitor only needs one of them. */
export function SupportCard({ lang }: { lang: Locale }) {
  const ja = lang === "ja";
  const [service, setService] = useState<Service>("ofuse");
  // Ko-fi is only loaded once chosen, then kept so that switching back does not lose what was typed.
  const [kofiLoaded, setKofiLoaded] = useState(false);
  const tabs = useRef<Partial<Record<Service, HTMLButtonElement | null>>>({});
  const choose = (s: Service) => {
    setService(s);
    if (s === "kofi") setKofiLoaded(true);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = service === "ofuse" ? "kofi" : "ofuse";
    choose(next);
    tabs.current[next]?.focus();
  };
  return (
    <section id="support" className="card-surface no-print scroll-mt-20 space-y-4 p-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <HandHeart className="size-5 shrink-0 text-brand-500" />
          {ja ? "差し入れする" : "Support TomCat, the developer of this website"}
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          {ja ? "OFUSE または Ko-fi" : "OFUSE or Ko-fi"}
        </p>
      </div>
      <div className="mx-auto max-w-xl overflow-hidden rounded-2xl border border-zinc-200 dark:border-white/10">
        <div
          role="tablist"
          aria-label={ja ? "応援方法" : "Support method"}
          onKeyDown={onKeyDown}
          className="grid grid-cols-2 gap-1 border-b border-zinc-200 bg-zinc-100 p-1.5 dark:border-white/10 dark:bg-white/5"
        >
          {SERVICES.map((s) => {
            const on = service === s.id;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  tabs.current[s.id] = el;
                }}
                type="button"
                role="tab"
                id={`support-tab-${s.id}`}
                aria-selected={on}
                aria-controls={`support-panel-${s.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => choose(s.id)}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
                  on
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                {s.id === "ofuse" ? <OfuseIcon className="h-5 w-auto" /> : <Coffee className="size-4" />} {s.name}
              </button>
            );
          })}
        </div>
        <div role="tabpanel" id="support-panel-ofuse" aria-labelledby="support-tab-ofuse" hidden={service !== "ofuse"}>
          <OfusePanel ja={ja} />
        </div>
        <div role="tabpanel" id="support-panel-kofi" aria-labelledby="support-tab-kofi" hidden={service !== "kofi"}>
          {kofiLoaded && <KofiPanel ja={ja} />}
        </div>
      </div>
    </section>
  );
}
