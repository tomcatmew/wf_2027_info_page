"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { xImg } from "@/lib/search";

export interface LightboxImage {
  src: string;
  caption?: string;
  href?: string;
}

/** Full-screen image viewer with keyboard (←/→/Esc) and swipe-friendly buttons. */
export function Lightbox({ images, index, onClose }: { images: LightboxImage[]; index: number; onClose: () => void }) {
  const [i, setI] = useState(index);
  const img = images[i];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setI((v) => (v > 0 ? v - 1 : v));
      if (e.key === "ArrowRight") setI((v) => (v < images.length - 1 ? v + 1 : v));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [images.length, onClose]);
  if (!img) return null;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/95" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="flex items-center justify-between p-3 text-sm text-white/80" onClick={(e) => e.stopPropagation()}>
        <span className="tabular-nums">
          {i + 1} / {images.length}
        </span>
        <div className="flex items-center gap-2">
          {img.href && (
            <a href={img.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20">
              X <ExternalLink className="size-3.5" />
            </a>
          )}
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="close">
            <X className="size-5" />
          </button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-12">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={img.src}
          src={xImg(img.src, "large")}
          alt={img.caption ?? ""}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full animate-fade-up object-contain"
          onClick={(e) => e.stopPropagation()}
        />
        {i > 0 && (
          <button
            type="button"
            onClick={(e) => (e.stopPropagation(), setI(i - 1))}
            className="absolute left-2 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            aria-label="previous"
          >
            <ChevronLeft className="size-6" />
          </button>
        )}
        {i < images.length - 1 && (
          <button
            type="button"
            onClick={(e) => (e.stopPropagation(), setI(i + 1))}
            className="absolute right-2 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            aria-label="next"
          >
            <ChevronRight className="size-6" />
          </button>
        )}
      </div>
      {img.caption && (
        <p className="mx-auto max-w-3xl p-4 text-center text-sm whitespace-pre-line text-white/80" onClick={(e) => e.stopPropagation()}>
          {img.caption}
        </p>
      )}
    </div>
  );
}
