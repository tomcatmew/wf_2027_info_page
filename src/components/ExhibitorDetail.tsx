"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  BellRing,
  CalendarDays,
  Check,
  ExternalLink,
  Eye,
  Globe,
  History,
  Image as ImageIcon,
  Languages,
  Link2,
  MapPin,
  Palette,
  Pencil,
  Search,
  Share2,
  Store,
  Tag,
  Users,
} from "lucide-react";
import { CATEGORIES, CONTACT_EMAIL, DAYS, SITE_URL, ZONES } from "@/lib/constants";
import { eventLabel, pick, xAutoHint } from "@/lib/i18n";
import { computeLabels, coverOf, xImg } from "@/lib/search";
import type { Exhibitor } from "@/lib/types";
import { useMounted } from "@/lib/useMounted";
import { artistKindClass, DayBadge, StatusBadges, ZoneBadge } from "./Badges";
import { BoothIcon, InstagramIcon, PixivIcon, XLogo, YoutubeIcon } from "./BrandIcons";
import { Cover } from "./Cover";
import { FavoriteButton } from "./FavoriteButton";
import { useI18n } from "./I18nProvider";
import { Lightbox, type LightboxImage } from "./Lightbox";
import { XTimeline } from "./XTimeline";
import { WfPostsSection } from "./WfPosts";

function Section({
  title,
  icon: Icon,
  children,
  aside,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          <Icon className="size-3.5" />
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function LinkButton({ href, children, accent = false, title }: { href: string; children: React.ReactNode; accent?: boolean; title?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition ${
        accent
          ? "border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700 dark:border-white dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
      }`}
    >
      {children}
    </a>
  );
}

function translateUrl(text: string, to: "en" | "ja") {
  return `https://translate.google.com/?sl=auto&tl=${to}&text=${encodeURIComponent(text.slice(0, 1500))}&op=translate`;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-zinc-50 px-3 py-2.5 dark:bg-white/5">
      <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">{label}</div>
      <div className="mt-1 text-sm font-semibold">{children}</div>
    </div>
  );
}

export function ExhibitorDetail({
  e,
  baselineDate,
  variant = "page",
}: {
  e: Exhibitor;
  baselineDate: string;
  variant?: "page" | "modal";
}) {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [reveal, setReveal] = useState(false);
  const mounted = useMounted();
  const { isNew, isUpdated } = mounted ? computeLabels(e, baselineDate) : { isNew: false, isUpdated: false };
  const baseCover = coverOf(e);
  const cover = baseCover?.kind === "product" && e.thumb ? { ...baseCover, src: xImg(e.thumb.src, "medium") } : baseCover;
  const adult = e.zone === "adult" || e.cats.includes("A");
  const members = e.members ?? [];
  const memberHandles = new Set(members.flatMap((m) => (m.x ? [m.x.toLowerCase()] : [])));
  const artists = e.artists ?? [];
  const artistHandles = new Set(artists.flatMap((a) => (a.x ? [a.x.toLowerCase()] : [])));
  // The exhibitor's own accounts; members' and artists' accounts are listed with their names in their own sections.
  const handles = (e.x ?? []).filter((h) => !memberHandles.has(h.toLowerCase()) && !artistHandles.has(h.toLowerCase()));
  // Until the dealer announces its WF2027 lineup, the artists come from its earlier lineups.
  const artistsPast = artists.length > 0 && artists.every((a) => a.event && a.event !== "WF2027W");
  const autoHandles = e.xAuto ?? [];
  const primaryHandle = e.x?.[0] ?? autoHandles[0]?.handle;
  const website = e.website ?? e.webAuto?.url;
  const desc = pick(lang, e.desc);
  const wfInfo = pick(lang, e.wfInfo);
  const pagePath = `/${lang}/exhibitors/${e.id}`;
  const pageUrl = `${SITE_URL}${pagePath}`;
  const quoted = `"${e.name}"`;
  const searches = [
    { label: t("detail.searchX"), href: `https://x.com/search?q=${encodeURIComponent(`${quoted} (ワンフェス OR WF2027 OR #WF2027W)`)}&f=live`, icon: <XLogo className="size-3.5" /> },
    { label: t("detail.searchXUser"), href: `https://x.com/search?q=${encodeURIComponent(e.name)}&f=user`, icon: <XLogo className="size-3.5" /> },
    { label: t("detail.searchGoogle"), href: `https://www.google.com/search?q=${encodeURIComponent(`${quoted} ワンフェス`)}`, icon: <Search className="size-3.5" /> },
    { label: t("detail.searchBooth"), href: `https://booth.pm/ja/search/${encodeURIComponent(e.name)}`, icon: <BoothIcon className="size-3.5" /> },
    { label: t("detail.searchPixiv"), href: `https://www.pixiv.net/search_user.php?s_mode=s_usr&nick=${encodeURIComponent(e.name)}`, icon: <PixivIcon className="size-3.5" /> },
  ];
  // "Suggest info / correction" opens an email to the site contact, prefilled for this exhibitor.
  const mailBody =
    lang === "ja"
      ? `出展者: ${e.name}\nID: ${e.id}\nページ: ${pageUrl}\n\nXアカウント: \nWebサイト: \nWF2027冬で頒布するもの: \n委託・合同卓・原型師（名前とXアカウント）: \n情報源・メモ: \n`
      : `Exhibitor: ${e.name}\nID: ${e.id}\nPage: ${pageUrl}\n\nX account(s): \nWebsite: \nWhat they will sell at WF2027W: \nArtists sold at this table — consignment, shared table, prototype sculptors (name and X account): \nSource / notes: \n`;
  const mailUrl = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`[WF2027 Navi] ${e.name} (${e.id})`)}&body=${encodeURIComponent(mailBody.replace(/\n/g, "\r\n"))}`;
  const share = async () => {
    try {
      const url = `${window.location.origin}${pagePath}`;
      if (navigator.share) await navigator.share({ title: e.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* cancelled */
    }
  };
  const titles = e.titles ?? [];
  const pastImages = (e.past ?? []).filter((p) => p.image && p.image !== cover?.src);
  // Every image of this exhibitor, so the viewer's arrows go through all of them: official, WF2027 posts, past events.
  const gallery = useMemo<LightboxImage[]>(
    () => [
      ...(e.image ? [{ src: e.image, caption: e.name, sensitive: adult }] : []),
      ...(e.wfPosts ?? []).flatMap((p) =>
        p.media.map((m) => ({
          src: m,
          href: p.url,
          caption: p.text.length > 240 ? `${p.text.slice(0, 240)}…` : p.text,
          sensitive: adult || p.sensitive,
        })),
      ),
      ...(e.past ?? []).flatMap((p) =>
        p.image ? [{ src: p.image, caption: [eventLabel(p.event, lang), ...(p.titles ?? [])].join("\n"), sensitive: adult }] : [],
      ),
    ],
    [e, adult, lang],
  );
  const [viewing, setViewing] = useState<number | null>(null);
  const openImage = (src: string, href?: string) => {
    const i = gallery.findIndex((g) => g.src === src && (!href || g.href === href));
    if (i >= 0) setViewing(i);
  };
  const coverImage = cover?.kind === "product" ? e.thumb : cover?.kind === "avatar" ? undefined : cover;

  return (
    <article className={`grid gap-6 ${variant === "page" ? "lg:grid-cols-[minmax(0,420px)_1fr]" : "md:grid-cols-[minmax(0,360px)_1fr]"}`}>
      {/* Left column: images */}
      <div className="space-y-3">
        <div className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 dark:border-white/10 dark:bg-zinc-800">
          <button
            type="button"
            disabled={!coverImage}
            onClick={() => (adult && !reveal ? setReveal(true) : coverImage && openImage(coverImage.src))}
            aria-label={e.name}
            className="block w-full enabled:cursor-zoom-in"
          >
            <Cover
              id={e.id}
              name={e.name}
              src={cover?.src}
              zone={e.zone}
              fit="contain"
              priority
              className="aspect-[5/4] w-full"
              imgClassName={adult && !reveal ? "blur-xl" : ""}
            />
          </button>
          {adult && !reveal && cover && (
            <button type="button" onClick={() => setReveal(true)} className="btn-ghost absolute inset-x-0 bottom-3 mx-auto w-fit">
              <Eye className="size-4" /> 19+
            </button>
          )}
          {cover?.kind === "past" && (
            <span className="absolute top-2 left-2 rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
              {t("card.pastImage", { e: cover.event ?? "" })}
            </span>
          )}
          {cover?.kind === "product" && e.thumb && (
            <a href={e.thumb.post} target="_blank" rel="noopener noreferrer" className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-brand-500 px-2 py-0.5 text-[11px] font-bold text-white">
              {t("card.product")} <ExternalLink className="size-3" />
            </a>
          )}
        </div>
        {pastImages.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {pastImages.map((p) => (
              <button
                key={p.event}
                type="button"
                onClick={() => openImage(p.image!)}
                className="group relative cursor-zoom-in overflow-hidden rounded-xl border border-zinc-200 dark:border-white/10"
              >
                <Cover id={`${e.id}-${p.event}`} name={e.name} src={p.image} className="aspect-[5/4]" imgClassName={adult && !reveal ? "blur-md" : ""} />
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">{p.event}</span>
              </button>
            ))}
          </div>
        )}
        {e.posts && e.posts.length > 0 && variant === "page" && (
          <div className="hidden lg:block">
            <Posts e={e} />
          </div>
        )}
      </div>

      {/* Right column: info */}
      <div className="min-w-0 space-y-6">
        <header className="space-y-3">
          <StatusBadges isNew={isNew} isUpdated={isUpdated} />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className={`${variant === "page" ? "text-3xl" : "text-2xl"} leading-tight font-extrabold tracking-tight break-words`}>{e.name}</h1>
              {e.displayName && e.displayName !== e.name && <p className="mt-1 text-sm text-zinc-500">{e.displayName}</p>}
            </div>
            <FavoriteButton id={e.id} size="lg" />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ZoneBadge zone={e.zone} long />
            <DayBadge days={e.days} long />
            {e.withdrawn && <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] font-semibold text-white">{t("label.withdrawn")}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={share} className="btn-ghost">
              {copied ? <Check className="size-4 text-emerald-500" /> : <Share2 className="size-4" />}
              {copied ? t("detail.copied") : t("detail.share")}
            </button>
            <Link href={`/${lang}/map?focus=${e.id}`} className="btn-ghost">
              <MapPin className="size-4" /> {t("detail.showOnMap")}
            </Link>
            {variant === "modal" && (
              <Link href={`/${lang}/exhibitors/${e.id}`} className="btn-ghost">
                <ExternalLink className="size-4" /> {t("detail.openPage")}
              </Link>
            )}
          </div>
        </header>

        {e.wfPosts && e.wfPosts.length > 0 && <WfPostsSection e={e} adult={adult} onOpenImage={openImage} />}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Fact label={t("detail.booth")}>
            {e.booth ? <span className="font-mono">{e.booth}</span> : <span className="text-zinc-500">{t("card.boothTba")}</span>}
          </Fact>
          <Fact label={t("detail.halls")}>{e.hall ?? e.halls.replace("-", "–")}</Fact>
          <Fact label={t("detail.day")}>{DAYS[e.days].short[lang]}</Fact>
          <Fact label={t("detail.zone")}>{ZONES[e.zone].short[lang]}</Fact>
        </div>

        <Section title={t("detail.categories")} icon={Tag}>
          <div className="flex flex-wrap gap-1.5">
            {e.cats.map((c) => (
              <span key={c} className="rounded-lg bg-zinc-100 px-2.5 py-1 text-sm font-medium dark:bg-white/10">
                {CATEGORIES[c]?.icon} {CATEGORIES[c]?.[lang] ?? c}
                <span className="ml-1 text-xs text-zinc-400">({c})</span>
              </span>
            ))}
          </div>
        </Section>

        {(wfInfo || desc || e.bio) && (
          <Section title={wfInfo ? t("detail.wfInfo") : t("detail.about")} icon={BellRing}>
            {wfInfo && <p className="rounded-xl bg-brand-50 p-3 text-sm leading-relaxed text-brand-900 dark:bg-brand-500/10 dark:text-brand-100">{wfInfo}</p>}
            {desc && <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{desc}</p>}
            {e.bio && (
              <div className="rounded-xl border border-zinc-200 p-3 text-sm whitespace-pre-line text-zinc-600 dark:border-white/10 dark:text-zinc-300">
                {e.bio}
                {lang === "en" && (
                  <a href={translateUrl(e.bio, "en")} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 text-xs font-semibold text-brand-600">
                    <Languages className="size-3.5" /> {t("common.translate")}
                  </a>
                )}
              </div>
            )}
          </Section>
        )}

        <Section title={t("detail.links")} icon={Link2}>
          <div className="flex flex-wrap gap-2">
            {handles.map((h, i) => (
              <LinkButton key={h} href={`https://x.com/${h}`} accent={i === 0}>
                <XLogo className="size-3.5" /> @{h}
              </LinkButton>
            ))}
            {autoHandles.map((a) => (
              <LinkButton key={a.handle} href={`https://x.com/${a.handle}`} title={xAutoHint(a.source, lang)}>
                <XLogo className="size-3.5" /> @{a.handle}
                <span className="rounded bg-amber-500/15 px-1 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  {a.source === "ocr" ? "OCR" : lang === "ja" ? "要確認" : "Needs confirmation"}
                </span>
              </LinkButton>
            ))}
            {website && (
              <LinkButton href={website}>
                <Globe className="size-4" /> {new URL(website).hostname.replace(/^www\./, "")}
                {!e.website && <span className="rounded bg-amber-500/15 px-1 text-[10px] font-bold text-amber-700 dark:text-amber-300">OCR</span>}
              </LinkButton>
            )}
            {e.boothShop && (
              <LinkButton href={e.boothShop}>
                <BoothIcon className="size-4" /> BOOTH
              </LinkButton>
            )}
            {e.pixiv && (
              <LinkButton href={e.pixiv}>
                <PixivIcon className="size-4" /> pixiv
              </LinkButton>
            )}
            {e.instagram && (
              <LinkButton href={e.instagram}>
                <InstagramIcon className="size-4" /> Instagram
              </LinkButton>
            )}
            {e.youtube && (
              <LinkButton href={e.youtube}>
                <YoutubeIcon className="size-4" /> YouTube
              </LinkButton>
            )}
            {e.shop && (
              <LinkButton href={e.shop}>
                <Store className="size-4" /> Shop
              </LinkButton>
            )}
            {e.links?.map((l) => (
              <LinkButton key={l.url} href={l.url}>
                <ExternalLink className="size-4" /> {l.label}
              </LinkButton>
            ))}
          </div>
          {!handles.length && !autoHandles.length && !memberHandles.size && <p className="text-xs text-zinc-500">{t("detail.noX")}</p>}
          {autoHandles.length > 0 && (
            <p className="text-xs text-zinc-500">
              {lang === "ja"
                ? `要確認＝出展者名と同じ名前などから自動で見つけた候補、または過去のイベント記事などから見つかった候補です。OCR＝公式サイト掲載の出展者画像から自動で読み取ったアカウントです。いずれも出展者本人のアカウントかは確認できていません。正しいアカウントをご存じでしたら「${t("detail.suggest")}」からお知らせください。`
                : `Needs confirmation = found automatically (e.g. the account's name matches the dealer's) or in past event coverage. OCR = read automatically from the dealer's official WF image. Neither is confirmed to be this dealer's account — if you know the right one, please use “${t("detail.suggest")}”.`}
            </p>
          )}
        </Section>

        {members.length > 0 && (
          <Section title={t("detail.members")} icon={Users}>
            <ul className="flex flex-wrap gap-2">
              {members.map((m) => {
                const role = pick(lang, m.role);
                const label = (
                  <>
                    {m.name}
                    {role && <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">{role}</span>}
                  </>
                );
                return (
                  <li key={m.x ?? m.name}>
                    {m.x ? (
                      <LinkButton href={`https://x.com/${m.x}`}>
                        <XLogo className="size-3.5" /> {label}
                        <span className="font-normal text-zinc-500 dark:text-zinc-400">@{m.x}</span>
                      </LinkButton>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-zinc-300 px-3 py-2 text-sm font-semibold text-zinc-700 dark:border-white/15 dark:text-zinc-200">
                        {label}
                        <span className="text-xs font-normal text-zinc-400">{t("detail.memberNoX")}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        {artists.length > 0 && (
          <Section title={t("detail.artists")} icon={Palette}>
            {artistsPast && <p className="text-xs text-zinc-500">{t("detail.artistsPast")}</p>}
            <ul className="space-y-2">
              {artists.map((a) => {
                const works = pick(lang, a.works);
                return (
                  <li key={a.x ?? a.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-zinc-200 px-3 py-2 text-sm dark:border-white/10">
                    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${artistKindClass[a.kind]}`}>{t(`detail.artistKind.${a.kind}`)}</span>
                    {a.x ? (
                      <a href={`https://x.com/${a.x}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1.5 font-semibold hover:underline">
                        <XLogo className="size-3.5 shrink-0" />
                        <span className="break-all">{a.name}</span>
                        <span className="font-normal break-all text-zinc-500 dark:text-zinc-400">@{a.x}</span>
                      </a>
                    ) : (
                      <span className="font-semibold">
                        {a.name} <span className="text-xs font-normal text-zinc-400">{t("detail.memberNoX")}</span>
                      </span>
                    )}
                    {a.auto && (
                      <span
                        className={`rounded px-1 text-[10px] font-bold ${a.auto === "medium" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300"}`}
                      >
                        {a.auto === "medium" ? t("detail.artistCheck") : t("detail.artistAuto")}
                      </span>
                    )}
                    {a.event && a.event !== "WF2027W" && <span className="text-xs text-zinc-500">{t("detail.artistEvent", { e: eventLabel(a.event, lang) })}</span>}
                    {a.source && (
                      <a href={a.source} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
                        {t("detail.artistSource")} <ExternalLink className="size-3" />
                      </a>
                    )}
                    {works && <p className="w-full text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{works}</p>}
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-zinc-500">{t("detail.artistsNote")}</p>
          </Section>
        )}

        <Section title={t("detail.search")} icon={Search}>
          <div className="flex flex-wrap gap-2">
            {searches.map((s) => (
              <a
                key={s.href}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-600 transition hover:border-brand-300 hover:text-brand-600 dark:border-white/10 dark:text-zinc-300"
              >
                {s.icon} {s.label}
              </a>
            ))}
          </div>
        </Section>

        {(titles.length > 0 || e.genres?.length) && (
          <Section title={t("detail.titles")} icon={ImageIcon}>
            <div className="flex flex-wrap gap-1.5">
              {titles.map((ti) => (
                // Full navigation so the exhibitor list re-reads its filters from the URL.
                <a key={ti} href={`/${lang}?title=${encodeURIComponent(ti)}`} className="rounded-full bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300">
                  #{ti}
                </a>
              ))}
              {e.genres?.map((g) => (
                <span key={g} className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs dark:bg-white/10">
                  {g}
                </span>
              ))}
            </div>
          </Section>
        )}

        {(e.posts?.length || primaryHandle) && (
          <Section title={t("detail.posts")} icon={XLogo}>
            {e.posts && e.posts.length > 0 && (
              <div className={variant === "page" ? "lg:hidden" : ""}>
                <Posts e={e} />
              </div>
            )}
            {primaryHandle && <XTimeline handle={primaryHandle} />}
          </Section>
        )}

        {((e.past && e.past.length > 0) || (e.pastWorks && e.pastWorks.length > 0)) && (
          <Section title={t("detail.past")} icon={CalendarDays}>
            <p className="text-xs text-zinc-500">{t("detail.pastNote")}</p>
            {e.pastWorks && e.pastWorks.length > 0 && (
              <ul className="space-y-1.5">
                {e.pastWorks.map((w) => (
                  <li key={w} className="rounded-xl bg-zinc-50 px-3 py-2 text-xs leading-relaxed text-zinc-600 dark:bg-white/5 dark:text-zinc-300">
                    “{w}”
                  </li>
                ))}
              </ul>
            )}
            <ul className="space-y-2">
              {(e.past ?? []).map((p) => (
                <li key={p.event} className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-sm dark:border-white/10">
                  <span className="font-bold">{p.event.replace("WF", "WF ").replace(/S$/, " Summer").replace(/W$/, " Winter")}</span>
                  {p.booth && <span className="font-mono text-xs text-zinc-500">{p.booth}</span>}
                  {p.titles?.length ? <span className="text-xs text-zinc-500">#{p.titles.join(" #")}</span> : null}
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="ml-auto text-xs font-semibold text-brand-600 hover:underline">
                    {t("footer.official")} <ExternalLink className="inline size-3" />
                  </a>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title={t("detail.history")} icon={History}>
          {e.updates?.length ? (
            <ol className="relative space-y-3 border-l border-zinc-200 pl-4 dark:border-white/10">
              {e.updates.map((u, i) => (
                <li key={`${u.at}-${i}`} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-brand-500 ring-4 ring-white dark:ring-ink-950" />
                  <time className="text-xs text-zinc-500">{new Date(u.at).toLocaleString(lang === "ja" ? "ja-JP" : "en-US", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" })}</time>
                  <p className="font-medium">
                    {u.url ? (
                      <a href={u.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {pick(lang, u.summary)}
                      </a>
                    ) : (
                      pick(lang, u.summary)
                    )}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-zinc-500">{t("detail.noHistory")}</p>
          )}
          <p className="text-xs text-zinc-400">{t("detail.firstSeen", { d: e.firstSeen })} · {t("detail.officialSource")}</p>
        </Section>

        <div className="rounded-2xl border border-dashed border-zinc-300 p-4 dark:border-white/15">
          <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("detail.suggestNote")}</p>
          <a href={mailUrl} className="btn-ghost mt-2">
            <Pencil className="size-4" /> {t("detail.suggest")}
          </a>
        </div>
      </div>
      {viewing !== null && <Lightbox images={gallery} index={viewing} onClose={() => setViewing(null)} />}
    </article>
  );
}

function Posts({ e }: { e: Exhibitor }) {
  const { lang } = useI18n();
  return (
    <ul className="space-y-2">
      {e.posts!.map((p) => (
        <li key={p.id} className="rounded-xl border border-zinc-200 p-3 text-sm dark:border-white/10">
          <div className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
            <XLogo className="size-3" />@{p.handle} ·{" "}
            <time>{new Date(p.createdAt).toLocaleDateString(lang === "ja" ? "ja-JP" : "en-US", { timeZone: "Asia/Tokyo" })}</time>
            {p.wf && <span className="rounded bg-brand-500 px-1 text-[10px] font-bold text-white">WF</span>}
          </div>
          <p className="line-clamp-6 whitespace-pre-line">{p.text}</p>
          {p.media && p.media.length > 0 && !p.sensitive && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {p.media.slice(0, 4).map((m) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={m} src={m} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full rounded-lg object-cover" />
              ))}
            </div>
          )}
          <a href={p.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
            x.com <ExternalLink className="size-3" />
          </a>
        </li>
      ))}
    </ul>
  );
}
