/**
 * Official Wonder Festival sources:
 *  - dealer list PDF(s) linked from the special site
 *  - the official dealer search (一般ディーラー / 企業ディーラー), published close to the event
 *  - news posts through the WordPress REST API
 */
import { createHash } from "node:crypto";
import { encodeUrl, fetchBytes, fetchText, HttpError, sleep } from "./http";
import { parseDealerListPdf, type ParseResult } from "./dealer-pdf";
import type { NewsItem } from "../../src/lib/types";

export const SPECIAL_SITE = process.env.WF_SITE_URL ?? "https://wonfes.jp/specialsite/";

export function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ");
}

export interface PdfLink {
  url: string;
  label: string;
}

/** Find dealer-list PDF links on the special site top page. */
export async function discoverDealerPdfs(siteUrl = SPECIAL_SITE): Promise<PdfLink[]> {
  const html = await fetchText(siteUrl);
  const links = new Map<string, PdfLink>();
  for (const m of html.matchAll(/href="([^"]+\.pdf)"/gi)) {
    const raw = decodeEntities(m[1]);
    const label = decodeURIComponent(raw.split("/").pop() ?? raw).normalize("NFC");
    if (!/ディーラーリスト|dealer/i.test(label)) continue;
    const url = encodeUrl(new URL(raw, siteUrl).toString());
    links.set(url, { url, label });
  }
  return [...links.values()];
}

export interface OfficialListResult extends ParseResult {
  source: PdfLink;
  hash: string;
}

/**
 * Download and parse the dealer list. Prefers the combined PDF (ディーラーリスト_WF2027W.pdf);
 * otherwise merges the per-zone PDFs.
 */
export async function fetchOfficialList(links: PdfLink[]): Promise<OfficialListResult[]> {
  const combined = links.filter((l) => !/_(一般|企業)/.test(l.label));
  const chosen = combined.length ? combined.slice(0, 1) : links;
  const results: OfficialListResult[] = [];
  for (const link of chosen) {
    const bytes = await fetchBytes(link.url, { timeoutMs: 60_000 });
    const hash = sha256(bytes);
    const parsed = await parseDealerListPdf(bytes);
    results.push({ ...parsed, source: link, hash });
  }
  return results;
}

export interface SearchEntry {
  name: string;
  booth?: string;
  hall?: number;
  image?: string;
  titles: string[];
  genres: string[];
  kind: "general" | "corporate";
  sourceUrl: string;
}

/** Parse one page of the official dealer search (c-archive02 list). */
export function parseDealerSearchPage(html: string, kind: SearchEntry["kind"], sourceUrl: string): SearchEntry[] {
  const out: SearchEntry[] = [];
  const blocks = html.split(/<li class="c-archive02__item">/).slice(1);
  for (const body of blocks) {
    const name = decodeEntities(body.match(/c-archive02__item-name">([\s\S]*?)<\/p>/)?.[1]?.trim() ?? "");
    if (!name) continue;
    const num = decodeEntities(body.match(/c-archive02__item-num">([\s\S]*?)<\/p>/)?.[1]?.trim() ?? "");
    const boothMatch = num.match(/(\d{1,2})-(\d{1,3})-(\d{1,3})/);
    const image = body.match(/c-archive02__item-img"><img src="([^"]+)"/)?.[1];
    const titles = [...body.matchAll(/c-archive02__item-works-list-item-link">#?([\s\S]*?)<\/a>/g)].map((m) => decodeEntities(m[1].trim()));
    const genres = [...body.matchAll(/c-archive02__item-cats-item">([\s\S]*?)<\/li>/g)].map((m) => decodeEntities(m[1].trim()));
    out.push({
      name,
      booth: boothMatch ? boothMatch[0] : num || undefined,
      hall: boothMatch ? Number(boothMatch[1]) : undefined,
      image: image && !/noimage|no_image|dummy/i.test(image) ? image : undefined,
      titles,
      genres,
      kind,
      sourceUrl,
    });
  }
  return out;
}

/**
 * Crawl the official dealer search for both kinds. Returns [] while the pages are not published.
 * `base` is the special-site root (current event) or an archive root such as .../archive/26summer/.
 */
export async function fetchDealerSearch(base = SPECIAL_SITE, maxPages = 120): Promise<SearchEntry[]> {
  const all: SearchEntry[] = [];
  const paths: [string, SearchEntry["kind"]][] = [
    ["general_dealer/", "general"],
    ["dealer/", "corporate"],
  ];
  // The current event may publish the search under another slug: discover it from the top page.
  if (base === SPECIAL_SITE) {
    try {
      const top = await fetchText(base, { retries: 1 });
      for (const m of top.matchAll(/href="(?:https:\/\/wonfes\.jp)?\/specialsite\/([a-z0-9_-]*dealer[a-z0-9_-]*\/)"/gi)) {
        const slug = m[1];
        if (!paths.some(([p]) => p === slug)) paths.push([slug, /general|ippan/i.test(slug) ? "general" : "corporate"]);
      }
    } catch {
      /* top page unavailable: use defaults */
    }
  }
  for (const [path, kind] of paths) {
    for (let page = 1; page <= maxPages; page++) {
      const url = new URL(page === 1 ? path : `${path}page/${page}/`, base).toString();
      let html: string;
      try {
        html = await fetchText(url, { retries: 1 });
      } catch (err) {
        if (err instanceof HttpError && err.status === 404) break;
        throw err;
      }
      const entries = parseDealerSearchPage(html, kind, url);
      if (!entries.length) break;
      all.push(...entries);
      if (!html.includes(`/page/${page + 1}/`)) break;
      await sleep(400);
    }
  }
  return all;
}

/** Official news: WordPress REST API, falling back to the /news/ HTML page (the API may refuse some networks). */
export async function fetchOfficialNews(base = SPECIAL_SITE, perPage = 20): Promise<NewsItem[]> {
  try {
    return await fetchNewsApi(base, perPage);
  } catch {
    return fetchNewsHtml(base);
  }
}

export function parseNewsHtml(html: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const block of html.split(/<li class="c-archive03__item">/).slice(1)) {
    const url = block.match(/<a href="([^"]+)"/)?.[1];
    const date = block.match(/c-meta01__date">\s*(\d{4})\.(\d{1,2})\.(\d{1,2})/);
    const title = block.match(/c-archive03__item-title">([\s\S]*?)<\/p>/)?.[1];
    if (!url || !title) continue;
    const id = url.match(/news-(\d+)/)?.[1] ?? url;
    const iso = date ? `${date[1]}-${date[2].padStart(2, "0")}-${date[3].padStart(2, "0")}T00:00:00` : "";
    items.push({ id, title: decodeEntities(title.replace(/<[^>]+>/g, "")).trim(), url, date: iso });
  }
  return items;
}

async function fetchNewsHtml(base: string): Promise<NewsItem[]> {
  return parseNewsHtml(await fetchText(new URL("news/", base).toString()));
}

async function fetchNewsApi(base: string, perPage: number): Promise<NewsItem[]> {
  const url = new URL(`wp-json/wp/v2/posts?per_page=${perPage}&_fields=id,date,modified,link,title`, base).toString();
  const json = JSON.parse(await fetchText(url)) as {
    id: number;
    date: string;
    modified: string;
    link: string;
    title: { rendered: string };
  }[];
  return json.map((p) => ({
    id: String(p.id),
    title: decodeEntities(p.title.rendered.replace(/<[^>]+>/g, "")).trim(),
    url: p.link,
    date: p.date,
    modified: p.modified,
  }));
}
