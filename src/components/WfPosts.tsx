"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Images, ShoppingBag } from "lucide-react";
import { pick } from "@/lib/i18n";
import { xImg } from "@/lib/search";
import type { Exhibitor, WfPost } from "@/lib/types";
import { XLogo } from "./BrandIcons";
import { artistKindClass } from "./Badges";
import { useI18n } from "./I18nProvider";
import { Lightbox, type LightboxImage } from "./Lightbox";

const kindClass: Record<WfPost["kind"], string> = {
  sale: "bg-brand-500 text-white",
  license: "bg-indigo-500 text-white",
  announce: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  other: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300",
};

/** "What they will sell at WF2027": photo gallery + posts from the exhibitor's X account and the artists at its table. */
export function WfPostsSection({ e, adult }: { e: Exhibitor; adult: boolean }) {
  const { t, lang } = useI18n();
  const posts = useMemo(() => e.wfPosts ?? [], [e.wfPosts]);
  const [open, setOpen] = useState<number | null>(null);
  // Posts by artists sold at this table (consignment, shared table, prototypes) carry the artist's name.
  const artistOf = useMemo(() => new Map((e.artists ?? []).flatMap((a) => (a.x ? [[a.x.toLowerCase(), a] as const] : []))), [e.artists]);
  const [reveal, setReveal] = useState(false);
  const images: LightboxImage[] = useMemo(
    () =>
      posts.flatMap((p) =>
        p.media.map((m) => ({ src: m, href: p.url, caption: p.text.length > 240 ? `${p.text.slice(0, 240)}…` : p.text })),
      ),
    [posts],
  );
  if (!posts.length) return null;
  const blur = (adult || posts.some((p) => p.sensitive)) && !reveal;
  const dateFmt = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "ja" ? "ja-JP" : "en-US", { timeZone: "Asia/Tokyo", month: "short", day: "numeric" });

  return (
    <section className="space-y-4 rounded-2xl border border-brand-200 bg-gradient-to-b from-brand-50/80 to-transparent p-4 dark:border-brand-500/25 dark:from-brand-500/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-extrabold">
          <ShoppingBag className="size-5 text-brand-500" /> {t("detail.items")}
        </h3>
        <span className="text-xs text-zinc-500">
          {t(posts.some((p) => artistOf.has(p.handle.toLowerCase())) ? "detail.itemsNoteArtists" : "detail.itemsNote")}
        </span>
      </div>
      {e.sells && <p className="rounded-xl bg-white/70 p-3 text-sm leading-relaxed font-medium dark:bg-white/5">{pick(lang, e.sells)}</p>}

      {images.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-zinc-500 uppercase">
              <Images className="size-3.5" /> {t("detail.photos")} ({images.length})
            </span>
            {blur && (
              <button type="button" className="text-xs font-semibold text-brand-600" onClick={() => setReveal(true)}>
                19+ / show
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {images.slice(0, 12).map((img, i) => (
              <button
                key={`${img.src}-${i}`}
                type="button"
                onClick={() => setOpen(i)}
                className="group relative aspect-square overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-800"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={xImg(img.src, "small")}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className={`size-full object-cover transition duration-300 group-hover:scale-105 ${blur ? "blur-xl" : ""}`}
                />
                {i === 11 && images.length > 12 && (
                  <span className="absolute inset-0 grid place-items-center bg-black/50 text-lg font-bold text-white">+{images.length - 12}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <ul className="space-y-3">
        {posts.map((p) => (
          <li key={p.id} className="rounded-xl border border-zinc-200 bg-white p-3 text-sm dark:border-white/10 dark:bg-zinc-900/60">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
              <span className={`rounded-md px-1.5 py-0.5 font-bold ${kindClass[p.kind]}`}>{t(`detail.kind.${p.kind}`)}</span>
              <time className="text-zinc-500">{dateFmt(p.createdAt)}</time>
              <span className="inline-flex items-center gap-1 text-zinc-500">
                <XLogo className="size-3" />@{p.handle}
              </span>
              {artistOf.has(p.handle.toLowerCase()) && (
                <span className={`rounded-md px-1.5 py-0.5 font-bold ${artistKindClass[artistOf.get(p.handle.toLowerCase())!.kind]}`}>
                  {t(`detail.artistKind.${artistOf.get(p.handle.toLowerCase())!.kind}`)}: {artistOf.get(p.handle.toLowerCase())!.name}
                </span>
              )}
              {p.prices?.map((pr) => (
                <span key={pr} className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                  {pr}
                </span>
              ))}
              {p.qty?.map((q) => (
                <span key={q} className="rounded-md bg-amber-500/10 px-1.5 py-0.5 font-bold text-amber-700 dark:text-amber-300">
                  {t("detail.qty")} {q}
                </span>
              ))}
            </div>
            {p.items && p.items.length > 0 && (
              <table className="mb-2 w-full text-xs">
                <tbody>
                  {p.items.map((it, i) => (
                    <tr key={i} className="border-b border-zinc-100 last:border-0 dark:border-white/5">
                      <td className="py-1 pr-2 font-semibold">{it.name}</td>
                      <td className="py-1 pr-2 whitespace-nowrap text-emerald-700 dark:text-emerald-300">{it.price}</td>
                      <td className="py-1 whitespace-nowrap text-amber-700 dark:text-amber-300">{it.qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {p.summary && lang === "en" && !!p.items?.length && <p className="mb-1 font-medium">{pick(lang, p.summary)}</p>}
            <p className="line-clamp-[10] whitespace-pre-line text-zinc-700 dark:text-zinc-300">{p.text}</p>
            {p.media.length > 0 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto">
                {p.media.map((m) => {
                  const idx = images.findIndex((im) => im.src === m && im.href === p.url);
                  return (
                    <button key={m} type="button" onClick={() => setOpen(idx)} className="shrink-0 overflow-hidden rounded-lg">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={xImg(m, "small")} alt="" loading="lazy" referrerPolicy="no-referrer" className={`h-28 w-auto object-cover ${blur ? "blur-xl" : ""}`} />
                    </button>
                  );
                })}
              </div>
            )}
            <a href={p.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
              {t("detail.viewPost")} <ExternalLink className="size-3" />
            </a>
          </li>
        ))}
      </ul>
      {open !== null && open >= 0 && <Lightbox images={images} index={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
