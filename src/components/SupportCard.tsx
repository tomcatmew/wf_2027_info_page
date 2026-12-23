"use client";

import { type KeyboardEvent, type MouseEvent, useRef, useState } from "react";
import { Coffee, ExternalLink, HandHeart, Loader2, Mail } from "lucide-react";
import { SUPPORT_LINKS } from "@/lib/constants";
import type { Locale } from "@/lib/types";

type Service = "ofuse" | "kofi";
const SERVICES = [
  { id: "ofuse", name: "OFUSE", icon: Mail },
  { id: "kofi", name: "Ko-fi", icon: Coffee },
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

/**
 * OFUSE has no embeddable form: its own widget only opens a window, and its letter page pays through
 * Stripe's hosted checkout, which stays blank inside an iframe. So this panel opens the real form in a window.
 */
function OfusePanel({ ja }: { ja: boolean }) {
  const facts = ja
    ? ["100円から送れます", "会員登録なし（ゲスト）でもOK", "カード・Apple Pay・Google Pay"]
    : ["From ¥100", "No sign-up needed (send as a guest)", "Card, Apple Pay, Google Pay"];
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-4 py-8 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400">
        <Mail className="size-7" />
      </span>
      <p className="font-bold">
        <Phrases parts={ja ? ["メッセージを添えて、", "TomCat を応援できます"] : ["Send TomCat a tip with a message"]} />
      </p>
      <ul className="space-y-1 text-sm text-zinc-600 dark:text-zinc-300">
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <a href={SUPPORT_LINKS.ofuse} target="_blank" rel="noopener noreferrer" onClick={openWindow} className="btn-primary w-full !py-3">
        {ja ? "OFUSEで応援する" : "Support on OFUSE"} <ExternalLink className="size-3.5" />
      </a>
      {!ja && <p className="text-xs text-zinc-500 dark:text-zinc-400">The OFUSE form is in Japanese.</p>}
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
          <Phrases parts={ja ? ["個人開発者 TomCat を", "応援してください"] : ["Support TomCat, a solo developer"]} />
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          <Phrases parts={ja ? ["OFUSEかKo-fi、", "お好きなほうを1つ選んでください。"] : ["Choose either OFUSE or Ko-fi. One is plenty."]} />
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
                <s.icon className="size-4" /> {s.name}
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
