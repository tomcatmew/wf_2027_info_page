"use client";

import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Eye, Loader2, X, ZoomIn, ZoomOut } from "lucide-react";
import { xImg } from "@/lib/search";
import { useI18n } from "./I18nProvider";

export interface LightboxImage {
  src: string;
  caption?: string;
  /** X post the image is from */
  href?: string;
  /** Blurred until revealed, unless the viewer was opened on a sensitive image */
  sensitive?: boolean;
}

const ZOOM = 2.5;
const roundButton = "grid place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25";

/**
 * Popup image viewer: click or pinch to zoom in/out, drag to move around, arrows / ←→ / swipe to change image.
 * A modal <dialog> sits in the browser's top layer, so it covers the screen even when opened from inside
 * the (transformed, scrolling) detail window.
 */
export function Lightbox({ images, index, onClose }: { images: LightboxImage[]; index: number; onClose: () => void }) {
  const { t } = useI18n();
  const [i, setI] = useState(index);
  /** Offset of the zoomed image from the centre; null = fitted to the window */
  const [pan, setPan] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [revealed, setRevealed] = useState(!!images[index]?.sensitive);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const press = useRef<{ id: number; x: number; y: number; panX: number; panY: number; onImage: boolean; moved: boolean } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** Finger distance a pinch is measured from; null = not pinching */
  const pinch = useRef<number | null>(null);
  const count = images.length;
  const img = images[i];
  const hidden = !!img?.sensitive && !revealed;

  const go = useCallback(
    (step: number) => {
      setI((v) => (v + step + count) % count);
      setPan(null);
    },
    [count],
  );

  useLayoutEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    closeButton.current?.focus();
    const lock = document.body.style.overflow !== "hidden";
    if (lock) document.body.style.overflow = "hidden";
    return () => {
      d.close();
      if (lock) document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    // Captured and stopped here, so the detail window behind does not also change exhibitor or close.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, onClose]);

  // Load the neighbours ahead, so the arrows switch without waiting.
  useEffect(() => {
    for (const step of [1, -1]) {
      const next = images[(i + step + count) % count];
      if (!next) continue;
      const pre = new Image();
      pre.referrerPolicy = "no-referrer";
      pre.src = xImg(next.src, "large");
    }
  }, [i, images, count]);

  if (!img) return null;

  /** Keeps the zoomed image from being dragged out of the window. */
  const clamp = (x: number, y: number) => {
    const maxX = Math.max(0, ((image.current?.offsetWidth ?? 0) * ZOOM - (stage.current?.clientWidth ?? 0)) / 2);
    const maxY = Math.max(0, ((image.current?.offsetHeight ?? 0) * ZOOM - (stage.current?.clientHeight ?? 0)) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
  };
  /** Zooms in on the clicked point (or the centre), or back out. */
  const toggleZoom = (at?: { clientX: number; clientY: number }) => {
    const box = image.current?.getBoundingClientRect();
    if (hidden) setRevealed(true);
    else if (pan || !box) setPan(null);
    else if (!at) setPan({ x: 0, y: 0 });
    else setPan(clamp((at.clientX - box.left - box.width / 2) * (1 - ZOOM), (at.clientY - box.top - box.height / 2) * (1 - ZOOM)));
  };

  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 };
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || fingers.current.size === 2) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 2) {
      pinch.current = spread().distance;
      press.current = null;
      setDragging(false);
    } else if (pinch.current === null) {
      const onImage = e.target === image.current;
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, panX: pan?.x ?? 0, panY: pan?.y ?? 0, onImage, moved: false };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current !== null) {
      if (fingers.current.size < 2 || hidden) return;
      const now = spread();
      const ratio = now.distance / pinch.current;
      if (pan ? ratio < 0.8 : ratio > 1.25) {
        toggleZoom(now);
        pinch.current = now.distance;
      }
      return;
    }
    const p = press.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) < 6) return;
    p.moved = true;
    if (!pan) return;
    setDragging(true);
    setPan(clamp(p.panX + dx, p.panY + dy));
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(e.pointerId)) return;
    const p = press.current;
    press.current = null;
    setDragging(false);
    if (fingers.current.size === 0) pinch.current = null;
    if (!p || e.type === "pointercancel") return;
    const dx = e.clientX - p.x;
    if (!p.moved) {
      if (p.onImage) toggleZoom(e);
    } else if (!pan && count > 1 && e.pointerType !== "mouse" && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - p.y)) {
      go(dx < 0 ? 1 : -1);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t("detail.photos")}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="no-print m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden overscroll-contain bg-transparent p-0 text-white backdrop:bg-black/75 backdrop:backdrop-blur-sm sm:p-6"
    >
      <div className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden bg-zinc-950 shadow-2xl sm:rounded-3xl sm:border sm:border-white/15">
        <div className="flex items-center justify-between gap-2 p-3 text-sm text-white/80">
          <span className="pl-1 font-semibold tabular-nums">
            {i + 1} / {count}
          </span>
          <div className="flex items-center gap-2">
            {img.href && (
              <a href={img.href} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3.5 font-semibold transition hover:bg-white/25">
                {t("detail.viewPost")} <ExternalLink className="size-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => toggleZoom()}
              className={`${roundButton} size-10`}
              aria-label={t(pan ? "viewer.zoomOut" : "viewer.zoomIn")}
              title={t(pan ? "viewer.zoomOut" : "viewer.zoomIn")}
            >
              {pan ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
            </button>
            <button
              ref={closeButton}
              type="button"
              onClick={onClose}
              className="grid size-10 place-items-center rounded-full bg-white text-zinc-900 transition hover:bg-zinc-200"
              aria-label={t("detail.close")}
              title={t("detail.close")}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden">
          <Loader2 className="absolute top-1/2 left-1/2 -mt-4 -ml-4 size-8 animate-spin text-white/30" />
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            className="absolute inset-0 flex touch-none items-center justify-center sm:inset-x-20"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={`${i}-${img.src}`}
              ref={image}
              src={xImg(img.src, "large")}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              style={{ transform: pan ? `translate(${pan.x}px, ${pan.y}px) scale(${ZOOM})` : undefined }}
              className={`relative max-h-full max-w-full select-none ${dragging ? "cursor-grabbing" : "transition-transform duration-200"} ${
                pan ? (dragging ? "" : "cursor-zoom-out") : hidden ? "cursor-pointer blur-2xl" : "cursor-zoom-in"
              }`}
            />
          </div>
          {hidden && (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="absolute top-1/2 left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-xl bg-black/70 px-4 py-2.5 text-sm font-semibold"
            >
              <Eye className="size-4" /> 19+
            </button>
          )}
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                className="absolute top-1/2 left-2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/25 transition hover:bg-white/25 sm:left-4"
                aria-label={t("viewer.prev")}
                title={t("viewer.prev")}
              >
                <ChevronLeft className="size-7" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                className="absolute top-1/2 right-2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/25 transition hover:bg-white/25 sm:right-4"
                aria-label={t("viewer.next")}
                title={t("viewer.next")}
              >
                <ChevronRight className="size-7" />
              </button>
            </>
          )}
        </div>

        {img.caption && (
          <p className="mx-auto max-h-[min(7rem,20dvh)] w-full max-w-3xl shrink-0 scheme-dark overflow-y-auto overscroll-contain p-4 [scrollbar-width:thin] text-center text-sm whitespace-pre-line text-white/80">{img.caption}</p>
        )}
      </div>
    </dialog>
  );
}
