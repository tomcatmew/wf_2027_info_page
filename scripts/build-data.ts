/**
 * Merge scanner data, curated research, X state and past appearances into the
 * public dataset the website reads: public/data/exhibitors.json
 * Runs automatically before `next dev` / `next build`.
 */
import fs from "node:fs";
import path from "node:path";
import type { CuratedInfo, Exhibitor, PastAppearance, PublicData, WfPost, XPost } from "../src/lib/types";
import { loadAutoArtists, shownAutoArtists } from "./lib/artists";
import { byWorth, isShown, loadChecks, MAX_POSTS, postIdOf } from "./lib/relevance";
import { DATA_DIR, loadCurated, loadExhibitors, loadMeta, loadNews, loadXState, readJson, ROOT, xHandlesOf } from "./lib/store";

const exhibitors = loadExhibitors();
const curated = loadCurated();
const xState = loadXState();
const meta = loadMeta();
const news = loadNews();
const past = readJson<Record<string, PastAppearance[]>>(path.join(DATA_DIR, "past.json"), {});
const ocr = readJson<Record<string, { handles: string[]; urls: string[]; okUrls?: string[] }>>(path.join(DATA_DIR, "ocr.json"), {});
const xAccounts = readJson<Record<string, { handle: string; name: string; avatar?: string; confidence: "high" | "medium"; source?: "typeahead" | "post" | "both" | "manual"; context?: boolean }>>(
  path.join(DATA_DIR, "x-accounts.json"),
  {},
);
const xPosts = readJson<Record<string, WfPost[]>>(path.join(DATA_DIR, "x-posts.json"), {});
const xItems = loadChecks();
const xUpdates = readJson<Record<string, Exhibitor["updates"]>>(path.join(DATA_DIR, "x-updates.json"), {});
const xSellsRaw = readJson<Record<string, { ja?: string; en?: string; posts?: string[] }>>(path.join(DATA_DIR, "x-sells.json"), {});
const xSells = Object.fromEntries(Object.entries(xSellsRaw).map(([k, v]) => [k, { ja: v.ja, en: v.en }]));
const xArtists = loadAutoArtists();

/**
 * Artists sold at the table: the curated list first, then the X scan's finds (not rejected by the nightly check) that
 * are neither listed by hand nor the exhibitor's own accounts. A find keeps `auto`: "high" when its post says it
 * plainly or the check confirmed it, "medium" while it needs confirmation.
 */
function artistsOf(id: string, c: CuratedInfo, own: string[]): Exhibitor["artists"] {
  const seen = new Set(own.map((h) => h.toLowerCase()));
  const list: NonNullable<Exhibitor["artists"]> = [];
  for (const a of c.artists ?? []) {
    const x = a.x?.replace(/^@/, "");
    if (x) seen.add(x.toLowerCase());
    list.push({ name: a.name, ...(x ? { x } : {}), kind: a.kind, ...(a.works ? { works: a.works } : {}), ...(a.event ? { event: a.event } : {}), ...(a.source ? { source: a.source } : {}) });
  }
  for (const a of shownAutoArtists(xArtists[id])) {
    if (seen.has(a.handle.toLowerCase())) continue;
    seen.add(a.handle.toLowerCase());
    list.push({
      name: a.name || a.handle,
      x: a.handle,
      kind: a.kind,
      ...(a.works ? { works: a.works } : {}),
      event: a.event,
      source: a.post,
      auto: a.judged === "yes" ? "high" : a.confidence,
    });
  }
  return list.length ? list : undefined;
}

const KIND_RANK: Record<WfPost["kind"], number> = { sale: 0, license: 1, announce: 2, other: 3 };
/** The exhibitor's posts about WF2027 Winter; posts about anything else stay out (lib/relevance.ts). */
function wfPostsOf(id: string, own: string[]): WfPost[] | undefined {
  const list = (xPosts[id] ?? [])
    .filter((p) => isShown(p, xItems))
    .sort(byWorth(xItems, new Set(own.map((h) => h.toLowerCase()))))
    .slice(0, MAX_POSTS)
    .map((p) => {
      const { items, summary } = xItems[p.id] ?? {};
      return { ...p, text: p.text.length > 700 ? `${p.text.slice(0, 700)}…` : p.text, ...(items ? { items } : {}), ...(summary ? { summary } : {}) };
    });
  return list.length ? list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : undefined;
}
const postText = new Map(Object.values(xPosts).flatMap((list) => list.map((p) => [p.id, p.text] as const)));
/** Update-history entries from X, without those whose post is not about WF2027 Winter. */
function xUpdatesOf(id: string): Exhibitor["updates"] {
  return xUpdates[id]?.filter((u) => {
    const post = postIdOf(u.url);
    // A post that is no longer kept is known by the start of its text, quoted in the entry.
    return !post || isShown({ id: post, text: postText.get(post) ?? u.summary?.ja?.replace(/^[^:]*:/, "") ?? "" }, xItems);
  });
}
function thumbOf(posts?: WfPost[]): Exhibitor["thumb"] {
  const withMedia = (posts ?? []).filter((p) => p.media.length && !p.sensitive && p.kind !== "other");
  // Prefer posts the extractor confirmed list items, then sale > licence > news, then newest.
  const best = withMedia.sort(
    (a, b) => Number(!!b.items?.length) - Number(!!a.items?.length) || KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.createdAt.localeCompare(a.createdAt),
  )[0];
  return best ? { src: best.media[0], post: best.url } : undefined;
}

/** OCR handles that are generic words or common misreads rather than an account. */
const GENERIC = /^(atelier|studio|works?|official|figures?|garage|garagekit|twitter|instagram|youtube|pixiv|booth|shop|store|mail|gmail|info|jack|wonfes|wonderfestival)$/i;

/** Images (official current + past) of an exhibitor. */
const imagesOf = (id: string, current?: string) => [current, ...(past[id] ?? []).map((p) => p.image)].filter(Boolean) as string[];

// A handle printed on images of many different exhibitors is not specific to one of them.
const handleOwners = new Map<string, Set<string>>();
for (const e of exhibitors) {
  for (const img of imagesOf(e.id, e.official?.image)) {
    for (const h of ocr[img]?.handles ?? []) {
      const k = h.toLowerCase();
      handleOwners.set(k, (handleOwners.get(k) ?? new Set()).add(e.id));
    }
  }
}

function autoLinks(id: string, current?: string) {
  const counts = new Map<string, { handle: string; image: string; n: number }>();
  let web: { url: string; image: string } | undefined;
  for (const img of imagesOf(id, current)) {
    const r = ocr[img];
    if (!r) continue;
    for (const h of r.handles) {
      const k = h.toLowerCase();
      const c = counts.get(k);
      if (c) c.n++;
      else counts.set(k, { handle: h, image: img, n: 1 });
    }
    if (!web && r.okUrls?.length) web = { url: r.okUrls[0], image: img };
  }
  const xAuto = [...counts.entries()]
    .filter(([k, c]) => c.handle.length >= 5 && (c.handle.length >= 6 || c.n >= 2) && !GENERIC.test(k) && (handleOwners.get(k)?.size ?? 0) <= 2)
    .sort((a, b) => b[1].n - a[1].n)
    .map(([, c]) => ({ handle: c.handle, image: c.image, source: "ocr" as const }));
  return { xAuto: xAuto.length ? xAuto : undefined, web };
}

/** Full-width ASCII (Ａｒｓｅｎａｌ) → half-width for readability; Japanese text is untouched. */
export function displayName(name: string): string {
  return name
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Official/scanner updates + X-derived updates, newest first. */
function mergedUpdates(base: Exhibitor["updates"], extra: Exhibitor["updates"], lastUpdated?: string) {
  const all = [...(base ?? []), ...(extra ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  const newsy = all.filter((u) => u.type !== "booth" && u.type !== "added");
  const last = [lastUpdated, newsy[0]?.at].filter(Boolean).sort().pop();
  return { updates: all.length ? all.slice(0, 10) : undefined, lastUpdated: last };
}

/** An explicit Wonder Festival mention in an X display name ("@WF2026W 6-22-18", "_WF3-19-15", "次回ワンフェス"). */
const WF_IN_NAME = /(?<![a-z])wf|ワンフェス|ワンダーフェス|wonfes/i;

/** Insertions, deletions and substitutions needed to turn a into b. */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/**
 * OCR often misreads the handle printed on a circle cut: "_" lost or read as "l", l/1 and O/0 swapped, the
 * handle cut short or followed by junk. Such a reading of a verified handle is that account, not another
 * candidate: "tomato3" on イヌミスタジオ's WF2026W image is @tomato3_9, which the dealer confirmed.
 */
function misreadOf(ocrHandle: string, verified: string[]): boolean {
  const a = ocrHandle.toLowerCase().replace(/_/g, "");
  return verified.some((v) => {
    const b = v.toLowerCase().replace(/_/g, "");
    if (Math.min(a.length, b.length) < 5) return false;
    if (a.startsWith(b) || b.startsWith(a)) return true;
    // Two differences only in longer handles: in a 5–7 character one they could be a different account.
    const d = editDistance(a, b);
    return d <= 1 || (d === 2 && Math.max(a.length, b.length) >= 8);
  });
}

/**
 * Unconfirmed candidates for the exhibitor's own account. `verified` holds its accounts and its table artists'
 * (an artist's handle printed on the circle cut, as on Daedalus Factory's, is that artist, not a candidate).
 */
function mergeAuto(nameOnly: string[], research: string[] | undefined, ocrList: Exhibitor["xAuto"], verified: string[]): Exhibitor["xAuto"] {
  const seen = new Set(verified.map((h) => h.toLowerCase()));
  const list: NonNullable<Exhibitor["xAuto"]> = [];
  for (const handle of nameOnly) {
    if (!seen.has(handle.toLowerCase())) list.push({ handle, source: "name" });
    seen.add(handle.toLowerCase());
  }
  for (const h of research ?? []) {
    const handle = h.replace(/^@/, "");
    if (!seen.has(handle.toLowerCase())) list.push({ handle, source: "research" });
    seen.add(handle.toLowerCase());
  }
  for (const o of ocrList ?? []) {
    if (!seen.has(o.handle.toLowerCase()) && !misreadOf(o.handle, verified)) list.push(o);
    seen.add(o.handle.toLowerCase());
  }
  return list.length ? list : undefined;
}

const out: Exhibitor[] = exhibitors.map((e, rank) => {
  const c = curated[e.id] ?? {};
  const xa = xAccounts[e.id];
  const curatedX = xHandlesOf(c);
  // A scanner match counts as the dealer's account only with evidence: a WF post naming the exhibitor
  // (source post / both), the user's confirmation (manual), or a display name that names WonFes next to the
  // matching name ("犬丸@アーカム工房_WF3-19-15"). A name match alone ("typeahead") can be a namesake, so it is
  // listed as "needs confirmation" until such evidence turns up.
  const xaNameOnly =
    xa?.confidence === "high" &&
    xa.source === "typeahead" &&
    !WF_IN_NAME.test(xa.name) &&
    !curatedX.some((h) => h.toLowerCase() === xa.handle.toLowerCase());
  const xaConfirmed = xa?.confidence === "high" && !xaNameOnly;
  const handles = [...new Set([...curatedX, ...(xaConfirmed ? [xa.handle] : [])])];
  // Unconfirmed suggestions are shown only with some tie to the figure scene (see XAccountMatch.context).
  const unverified = [...(c.xUnverified ?? []), ...(xa && xa.confidence !== "high" && xa.context ? [xa.handle] : [])];
  const wfPosts = wfPostsOf(e.id, handles);
  const states = handles.map((h) => xState[h.toLowerCase()]).filter(Boolean);
  const profile = states[0]?.profile;
  const posts: XPost[] = states
    .flatMap((s) => s.posts ?? [])
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);
  const auto = autoLinks(e.id, e.official?.image);
  const artists = artistsOf(e.id, c, handles);
  const artistHandles = (artists ?? []).flatMap((a) => (a.x ? [a.x] : []));
  const rec: Exhibitor = {
    id: e.id,
    name: displayName(e.name),
    officialName: displayName(e.name) !== e.name ? e.name : undefined,
    zone: e.zone,
    days: e.days,
    halls: e.halls,
    cats: e.categories,
    kana: e.kana,
    rank,
    booth: e.official?.booth,
    hall: e.official?.hall,
    image: e.official?.image,
    titles: e.official?.titles,
    genres: e.official?.genres,
    x: handles.length ? handles : undefined,
    members: c.members?.length
      ? c.members.map((m) => ({ name: m.name, ...(m.x ? { x: m.x.replace(/^@/, "") } : {}), ...(m.role ? { role: m.role } : {}) }))
      : undefined,
    artists,
    // Unconfirmed candidates (name-only scanner matches, research leads, OCR of official images).
    xAuto: mergeAuto(xaNameOnly && xa ? [xa.handle] : [], unverified, auto.xAuto, [...handles, ...artistHandles]),
    website: c.website,
    webAuto: c.website ? undefined : auto.web,
    boothShop: c.boothShop,
    pixiv: c.pixiv,
    instagram: c.instagram,
    youtube: c.youtube,
    shop: c.shop,
    links: c.links,
    desc: c.desc,
    wfInfo: c.wfInfo,
    pastWorks: c.pastWorks,
    tags: c.tags,
    avatar: profile?.avatar ?? xa?.avatar,
    displayName: profile?.name ?? (xaConfirmed ? xa.name : undefined),
    bio: profile?.bio,
    followers: profile?.followers,
    posts: posts.length ? posts : undefined,
    past: past[e.id]?.length ? past[e.id] : undefined,
    wfPosts,
    thumb: thumbOf(wfPosts),
    sells: xSells[e.id],
    firstSeen: e.firstSeen,
    ...mergedUpdates(e.updates, xUpdatesOf(e.id), e.lastUpdated),
    withdrawn: e.withdrawn || undefined,
  };
  // Drop undefined keys to keep the payload small.
  return Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== undefined)) as unknown as Exhibitor;
});

const data: PublicData = { generatedAt: new Date().toISOString(), meta, exhibitors: out, news };
const target = path.join(ROOT, "public", "data", "exhibitors.json");
// Compact output for the browser.
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(data));
console.log(`public/data/exhibitors.json: ${out.length} exhibitors, ${(fs.statSync(target).size / 1024).toFixed(0)} KiB`);
