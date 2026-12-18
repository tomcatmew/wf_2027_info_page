"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { XLogo } from "./BrandIcons";
import { useI18n } from "./I18nProvider";

declare global {
  interface Window {
    twttr?: { widgets?: { load: (el?: HTMLElement) => Promise<unknown> } };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadWidgets(): Promise<void> {
  if (window.twttr?.widgets) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://platform.twitter.com/widgets.js";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("widgets.js failed"));
      document.body.appendChild(s);
    });
  }
  return scriptPromise;
}

/** Official X embedded timeline, loaded only when the visitor asks for it. */
export function XTimeline({ handle }: { handle: string }) {
  const { t, lang } = useI18n();
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state !== "loading" || !ref.current) return;
    const dark = document.documentElement.classList.contains("dark");
    ref.current.innerHTML = "";
    const a = document.createElement("a");
    a.className = "twitter-timeline";
    a.href = `https://twitter.com/${handle}`;
    a.dataset.height = "560";
    a.dataset.lang = lang;
    a.dataset.theme = dark ? "dark" : "light";
    a.dataset.dnt = "true";
    a.dataset.chrome = "noheader nofooter transparent";
    a.textContent = `Posts by @${handle}`;
    ref.current.appendChild(a);
    let cancelled = false;
    loadWidgets()
      .then(() => window.twttr?.widgets?.load(ref.current ?? undefined))
      // X only renders timelines for some accounts / signed-in viewers: detect an empty result.
      .then(() => new Promise((r) => setTimeout(r, 2500)))
      .then(() => {
        if (cancelled) return;
        setState(ref.current?.querySelector("iframe") ? "ready" : "error");
      })
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
    };
  }, [state, handle, lang]);

  if (state === "idle")
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 p-4 text-center dark:border-white/15">
        <button type="button" className="btn-ghost" onClick={() => setState("loading")}>
          <XLogo className="size-3.5" /> {t("detail.loadTimeline")} (@{handle})
        </button>
        <p className="mt-2 text-xs text-zinc-500">{t("detail.timelineNote")}</p>
      </div>
    );
  return (
    <div className="relative min-h-24 overflow-hidden rounded-xl border border-zinc-200 dark:border-white/10">
      {state === "loading" && (
        <div className="absolute inset-0 grid place-items-center">
          <Loader2 className="size-5 animate-spin text-zinc-400" />
        </div>
      )}
      <div ref={ref} className={state === "error" ? "hidden" : ""} />
      {state === "error" && (
        <div className="space-y-2 p-4 text-center text-sm text-zinc-500">
          <p>{lang === "ja" ? "X側の制限により、ここではタイムラインを表示できませんでした。" : "X did not allow the timeline to be shown here."}</p>
          <a className="btn-ghost" href={`https://x.com/${handle}`} target="_blank" rel="noopener noreferrer">
            <XLogo className="size-3.5" /> {t("detail.openX")} @{handle}
          </a>
        </div>
      )}
    </div>
  );
}
