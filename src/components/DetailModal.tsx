"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Exhibitor } from "@/lib/types";
import { ExhibitorDetail } from "./ExhibitorDetail";
import { useI18n } from "./I18nProvider";

export function DetailModal({
  exhibitor,
  baselineDate,
  onClose,
  onPrev,
  onNext,
}: {
  exhibitor: Exhibitor | null;
  baselineDate: string;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const { t } = useI18n();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exhibitor) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
      const target = ev.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      if (ev.key === "ArrowLeft") onPrev?.();
      if (ev.key === "ArrowRight") onNext?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [exhibitor, onClose, onPrev, onNext]);

  useEffect(() => {
    panel.current?.scrollTo({ top: 0 });
    panel.current?.focus();
  }, [exhibitor?.id]);

  if (!exhibitor) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={exhibitor.name}>
      <button type="button" aria-label={t("detail.close")} className="absolute inset-0 bg-zinc-950/60 backdrop-blur-sm" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        className="relative max-h-[92dvh] w-full max-w-5xl animate-fade-up overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--bg)] p-5 shadow-2xl outline-none sm:rounded-3xl sm:p-7"
      >
        <div className="sticky -top-5 z-10 -mx-5 -mt-5 mb-3 flex items-center justify-between gap-2 bg-[var(--bg)]/90 px-5 py-3 backdrop-blur sm:-top-7 sm:-mx-7 sm:-mt-7 sm:px-7">
          <div className="flex gap-1">
            <button type="button" onClick={onPrev} disabled={!onPrev} className="grid size-9 place-items-center rounded-full border border-zinc-200 disabled:opacity-30 dark:border-white/10" aria-label="previous">
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" onClick={onNext} disabled={!onNext} className="grid size-9 place-items-center rounded-full border border-zinc-200 disabled:opacity-30 dark:border-white/10" aria-label="next">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <span className="mx-auto h-1.5 w-12 rounded-full bg-zinc-300 sm:hidden dark:bg-white/20" />
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" aria-label={t("detail.close")}>
            <X className="size-4" />
          </button>
        </div>
        <ExhibitorDetail e={exhibitor} baselineDate={baselineDate} variant="modal" />
      </div>
    </div>
  );
}
