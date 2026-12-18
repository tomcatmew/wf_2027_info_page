/** Exhibitor website scanner: follows RSS/Atom feeds and records new posts (respects robots.txt). */
import type { CuratedInfo, ExhibitorRecord } from "../../src/lib/types";
import { fetchText, sleep, USER_AGENT } from "./http";
import { discoverFeed, parseFeed, WF_STRONG } from "./feeds";
import type { WebState } from "./store";
import { pushUpdate } from "./sync-official";

const SOCIAL = /(^|\.)(x\.com|twitter\.com|instagram\.com|pixiv\.net|booth\.pm|youtube\.com|youtu\.be|fanbox\.cc|tiktok\.com|facebook\.com|lit\.link|linktr\.ee|potofu\.me|bsky\.app|threads\.net|misskey\.io)$/i;

export function isSocialUrl(url: string): boolean {
  try {
    return SOCIAL.test(new URL(url).hostname);
  } catch {
    return true;
  }
}

const robotsCache = new Map<string, { allow: string[]; disallow: string[] } | null>();

/** Minimal robots.txt check for our user agent (falls back to the "*" group). */
export async function robotsAllowed(url: string): Promise<boolean> {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let rules: { allow: string[]; disallow: string[] } | null = null;
    try {
      const txt = await fetchText(`${u.origin}/robots.txt`, { retries: 0, timeoutMs: 10_000 });
      rules = parseRobots(txt, USER_AGENT);
    } catch {
      rules = null; // no robots.txt → allowed
    }
    robotsCache.set(u.origin, rules);
  }
  const rules = robotsCache.get(u.origin);
  if (!rules) return true;
  const path = u.pathname + u.search;
  const longest = (list: string[]) =>
    Math.max(-1, ...list.filter((p) => p && matchesRobots(path, p)).map((p) => p.length));
  const a = longest(rules.allow);
  const d = longest(rules.disallow);
  return d < 0 || a >= d;
}

function matchesRobots(path: string, pattern: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp("^" + body.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""));
  return re.test(path);
}

export function parseRobots(txt: string, ua: string): { allow: string[]; disallow: string[] } {
  const groups: { agents: string[]; allow: string[]; disallow: string[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], allow: [], disallow: [] };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === "allow") cur.allow.push(val);
    if (key === "disallow") cur.disallow.push(val);
  }
  // Our product token, e.g. "wf2027-navi" from "Mozilla/5.0 (compatible; WF2027-Navi/1.0; …)".
  const product = (ua.match(/compatible;\s*([^/;\s]+)/)?.[1] ?? ua).toLowerCase();
  const specific = groups.find((g) => g.agents.some((a) => a.length >= 3 && a !== "*" && product.startsWith(a)));
  const star = groups.find((g) => g.agents.includes("*"));
  const g = specific ?? star;
  return g ? { allow: g.allow, disallow: g.disallow } : { allow: [], disallow: [] };
}

interface Ctx {
  exhibitors: ExhibitorRecord[];
  curated: Record<string, CuratedInfo>;
  state: Record<string, WebState>;
  nowIso: string;
  log: (msg: string) => void;
}

export async function scanWebsites({ exhibitors, curated, state, nowIso, log }: Ctx) {
  const limit = Number(process.env.WEB_SCAN_LIMIT ?? 400);
  const targets = exhibitors
    .filter((e) => !e.withdrawn && curated[e.id]?.website && !isSocialUrl(curated[e.id].website!))
    .map((e) => ({ e, url: curated[e.id].website! }))
    .sort((a, b) => (state[a.url]?.lastScan ?? "").localeCompare(state[b.url]?.lastScan ?? ""))
    .slice(0, limit);
  if (!targets.length) {
    log("no exhibitor websites to scan");
    return;
  }
  let updates = 0;
  let errors = 0;
  const queue = [...targets];
  const worker = async () => {
    while (queue.length) {
      const { e, url } = queue.shift()!;
      const st: WebState = state[url] ?? { url };
      try {
        if (!(await robotsAllowed(url))) {
          st.error = "disallowed by robots.txt";
        } else {
          if (st.feedUrl === undefined) {
            const html = await fetchText(url, { retries: 1, timeoutMs: 20_000 });
            st.feedUrl = discoverFeed(html, url) ?? "";
          }
          if (st.feedUrl && (await robotsAllowed(st.feedUrl))) {
            const items = parseFeed(await fetchText(st.feedUrl, { retries: 1, timeoutMs: 20_000 }));
            const newest = items[0];
            if (newest) {
              const isNew = st.lastItemId && newest.id !== st.lastItemId && (!st.lastItemDate || (newest.date ?? nowIso) > st.lastItemDate);
              if (isNew) {
                const title = newest.title.slice(0, 80);
                const wf = WF_STRONG.test(`${newest.title} ${newest.html ?? ""}`);
                pushUpdate(e, {
                  at: nowIso,
                  type: "website",
                  summary: { ja: `${wf ? "WF関連の" : ""}サイト更新: ${title}`, en: `${wf ? "WF-related " : ""}website post: ${title}` },
                  url: newest.link || url,
                });
                updates++;
              }
              st.lastItemId = newest.id;
              st.lastItemTitle = newest.title;
              st.lastItemDate = newest.date;
            }
          }
          st.lastOk = nowIso;
          delete st.error;
        }
      } catch (err) {
        st.error = String(err).slice(0, 200);
        errors++;
      }
      st.lastScan = nowIso;
      state[url] = st;
      await sleep(500);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  log(`websites: ${targets.length} checked, ${updates} new posts, ${errors} errors`);
}
