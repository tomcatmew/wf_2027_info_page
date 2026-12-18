/** Minimal RSS / Atom parsing (no dependencies). */

export interface FeedItem {
  id: string;
  title: string;
  link: string;
  date?: string;
  html?: string;
}

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .trim();
}

function tag(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : undefined;
}

export function parseFeed(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.split(isAtom ? /<entry[\s>]/i : /<item[\s>]/i).slice(1);
  for (const raw of blocks) {
    const block = raw.split(isAtom ? /<\/entry>/i : /<\/item>/i)[0];
    const title = tag(block, "title") ?? "";
    let link = tag(block, "link") ?? "";
    if (isAtom || !link) {
      const href = block.match(/<link[^>]*?href="([^"]+)"[^>]*?(?:rel="alternate")?[^>]*>/i)?.[1];
      if (href) link = decode(href);
    }
    const date = tag(block, "pubDate") ?? tag(block, "published") ?? tag(block, "updated") ?? tag(block, "dc:date");
    const id = tag(block, "guid") ?? tag(block, "id") ?? link ?? title;
    const html = tag(block, "description") ?? tag(block, "content:encoded") ?? tag(block, "content") ?? tag(block, "summary");
    const parsedDate = date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : undefined;
    items.push({ id, title: stripHtml(title), link, date: parsedDate, html });
  }
  return items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

export function stripHtml(s: string): string {
  return decode(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractImages(html = ""): string[] {
  return [...html.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => decode(m[1])).filter((u) => /^https:\/\//.test(u));
}

/** Discover a feed URL from an HTML page. */
export function discoverFeed(html: string, pageUrl: string): string | undefined {
  const m =
    html.match(/<link[^>]+type="application\/(?:rss|atom)\+xml"[^>]*href="([^"]+)"/i) ??
    html.match(/<link[^>]+href="([^"]+)"[^>]*type="application\/(?:rss|atom)\+xml"/i);
  if (m) return new URL(decode(m[1]), pageUrl).toString();
  return undefined;
}

/** Posts that talk about Wonder Festival. */
export const WF_STRONG =
  /ワンフェス|ワンダーフェスティバル|wonder\s*festival|wonfes|#?WF\s*20(?:2[6-9])|WF2027|WF27|当日版権|卓番|ブース番号|お品書き|おしながき/i;
