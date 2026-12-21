/**
 * X (Twitter) scanner. Uses only sanctioned access:
 *  - the official X API v2 (X_BEARER_TOKEN), or
 *  - an RSS bridge you operate yourself (X_RSS_URL_TEMPLATE, e.g. a self-hosted RSSHub).
 * Without either, X scanning is skipped (the site still embeds each account's live timeline).
 */
import type { CuratedInfo, ExhibitorRecord, XPost, XState } from "../../src/lib/types";
import { extractImages, parseFeed, stripHtml, WF_STRONG } from "./feeds";
import { fetchWithRetry, sleep } from "./http";
import { xHandlesOf } from "./store";
import { pushUpdate } from "./sync-official";

interface Ctx {
  exhibitors: ExhibitorRecord[];
  curated: Record<string, CuratedInfo>;
  state: Record<string, XState>;
  nowIso: string;
  log: (msg: string) => void;
}

const MAX_POSTS = 8;
const API = "https://api.x.com/2";

function handleMap(exhibitors: ExhibitorRecord[], curated: Record<string, CuratedInfo>) {
  const map = new Map<string, ExhibitorRecord[]>();
  for (const e of exhibitors) {
    if (e.withdrawn) continue;
    for (const h of xHandlesOf(curated[e.id])) {
      const k = h.toLowerCase();
      map.set(k, [...(map.get(k) ?? []), e]);
    }
  }
  return map;
}

function idGreater(a: string, b?: string) {
  if (!b) return true;
  try {
    return BigInt(a) > BigInt(b);
  } catch {
    return a > b;
  }
}

/** Record fetched posts; emit update events for new WF-related posts. Returns number of new WF posts. */
function applyPosts(ctx: Ctx, handle: string, owners: ExhibitorRecord[], fetched: XPost[], newestId?: string) {
  const st = (ctx.state[handle] ??= { posts: [] });
  const firstScan = !st.latestTweetId;
  const fresh = fetched.filter((p) => idGreater(p.id, st.latestTweetId));
  const merged = [...fresh, ...st.posts.filter((p) => !fresh.some((f) => f.id === p.id))]
    .sort((a, b) => (idGreater(a.id, b.id) ? -1 : 1))
    // keep WF-related posts first, then recent ones
    .sort((a, b) => Number(!!b.wf) - Number(!!a.wf))
    .slice(0, MAX_POSTS)
    .sort((a, b) => (idGreater(a.id, b.id) ? -1 : 1));
  st.posts = merged;
  const newestSeen = [newestId, ...fetched.map((p) => p.id)].filter(Boolean).sort((a, b) => (idGreater(a!, b!) ? -1 : 1))[0];
  if (newestSeen && idGreater(newestSeen, st.latestTweetId)) st.latestTweetId = newestSeen;
  if (firstScan) return 0;
  const wfFresh = fresh.filter((p) => p.wf);
  for (const p of wfFresh.slice(0, 2).reverse()) {
    const snippet = p.text.replace(/\s+/g, " ").slice(0, 70);
    for (const e of owners) {
      pushUpdate(e, { at: ctx.nowIso, type: "x_post", summary: { ja: `Xで新しい投稿: ${snippet}`, en: `New post on X: ${snippet}` }, url: p.url });
    }
  }
  return wfFresh.length;
}

async function apiGet(path: string, token: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetchWithRetry(`${API}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      retries: 0,
      finalStatuses: [400, 401, 403, 404, 429],
    }).catch((err) => err);
    if (res instanceof Response) return res.json();
    const status = (res as { status?: number }).status;
    if (status === 429) {
      await sleep(60_000 * (attempt + 1));
      continue;
    }
    throw res;
  }
  throw new Error("X API rate limited");
}

async function scanViaApi(ctx: Ctx, handles: Map<string, ExhibitorRecord[]>, token: string) {
  const budget = Number(process.env.X_TWEET_BUDGET ?? 150);
  const all = [...handles.keys()];
  const ids = new Map<string, string>();
  const changed: string[] = [];
  for (let i = 0; i < all.length; i += 100) {
    const batch = all.slice(i, i + 100);
    const json = await apiGet(
      `/users/by?usernames=${batch.join(",")}&user.fields=description,profile_image_url,public_metrics,url,location,protected,most_recent_tweet_id,entities`,
      token,
    );
    for (const u of json.data ?? []) {
      const h = String(u.username).toLowerCase();
      const st = (ctx.state[h] ??= { posts: [] });
      ids.set(h, u.id);
      st.profile = {
        handle: u.username,
        name: u.name,
        bio: u.description ?? "",
        avatar: u.profile_image_url?.replace("_normal", "_400x400"),
        followers: u.public_metrics?.followers_count,
        url: u.entities?.url?.urls?.[0]?.expanded_url ?? u.url,
        location: u.location,
        protected: u.protected,
      };
      st.statuses = u.public_metrics?.tweet_count;
      st.lastOk = ctx.nowIso;
      delete st.error;
      if (u.most_recent_tweet_id && idGreater(u.most_recent_tweet_id, st.latestTweetId) && !u.protected) changed.push(h);
    }
    for (const err of json.errors ?? []) {
      const h = String(err.value ?? "").toLowerCase();
      if (h) (ctx.state[h] ??= { posts: [] }).error = err.detail ?? err.title;
    }
  }
  changed.sort((a, b) => (ctx.state[a].lastScan ?? "").localeCompare(ctx.state[b].lastScan ?? ""));
  let wfPosts = 0;
  for (const h of changed.slice(0, budget)) {
    const id = ids.get(h);
    if (!id) continue;
    try {
      const json = await apiGet(
        `/users/${id}/tweets?max_results=10&exclude=retweets,replies&tweet.fields=created_at,possibly_sensitive,entities,attachments&expansions=attachments.media_keys&media.fields=url,preview_image_url,type`,
        token,
      );
      const media = new Map<string, string>((json.includes?.media ?? []).map((m: { media_key: string; url?: string; preview_image_url?: string }) => [m.media_key, m.url ?? m.preview_image_url ?? ""]));
      const handle = ctx.state[h].profile?.handle ?? h;
      const posts: XPost[] = (json.data ?? []).map((t: { id: string; text: string; created_at: string; possibly_sensitive?: boolean; attachments?: { media_keys?: string[] }; entities?: { urls?: { url: string; expanded_url: string }[] } }) => {
        let text = t.text;
        for (const u of t.entities?.urls ?? []) text = text.replace(u.url, u.expanded_url?.includes(`/status/${t.id}/`) ? "" : u.expanded_url);
        return {
          id: t.id,
          handle,
          text: text.trim(),
          createdAt: t.created_at,
          url: `https://x.com/${handle}/status/${t.id}`,
          media: (t.attachments?.media_keys ?? []).map((k) => media.get(k)).filter(Boolean) as string[],
          sensitive: t.possibly_sensitive,
          wf: WF_STRONG.test(t.text),
        };
      });
      wfPosts += applyPosts(ctx, h, handles.get(h) ?? [], posts);
      ctx.state[h].lastScan = ctx.nowIso;
    } catch (err) {
      ctx.state[h].error = String(err).slice(0, 200);
    }
    await sleep(1100);
  }
  ctx.log(`X API: ${all.length} accounts looked up, ${changed.length} active, ${Math.min(changed.length, budget)} timelines fetched, ${wfPosts} new WF posts`);
}

async function scanViaRss(ctx: Ctx, handles: Map<string, ExhibitorRecord[]>, template: string) {
  const budget = Number(process.env.X_TWEET_BUDGET ?? 150);
  const order = [...handles.keys()].sort((a, b) => (ctx.state[a]?.lastScan ?? "").localeCompare(ctx.state[b]?.lastScan ?? ""));
  let wfPosts = 0;
  let errors = 0;
  for (const h of order.slice(0, budget)) {
    const st = (ctx.state[h] ??= { posts: [] });
    try {
      const xml = await (await fetchWithRetry(template.replace("{handle}", encodeURIComponent(h)), { retries: 1 })).text();
      const items = parseFeed(xml);
      const channelTitle = stripHtml(xml.match(/<channel>[\s\S]*?<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
      const avatar = xml.match(/<image>[\s\S]*?<url>([\s\S]*?)<\/url>/i)?.[1]?.trim();
      st.profile = {
        ...(st.profile ?? { handle: h, name: h, bio: "" }),
        name: channelTitle.replace(/^Twitter @|^X @/i, "").replace(/\s*\/\s*(X|Twitter)$/i, "") || st.profile?.name || h,
        ...(avatar ? { avatar } : {}),
      };
      const posts: XPost[] = items.flatMap((it): XPost[] => {
        const id = it.link.match(/status(?:es)?\/(\d+)/)?.[1];
        if (!id) return [];
        const text = stripHtml(it.html ?? it.title);
        return [
          {
            id,
            handle: h,
            text,
            createdAt: it.date ?? ctx.nowIso,
            url: `https://x.com/${h}/status/${id}`,
            media: extractImages(it.html).slice(0, 4),
            wf: WF_STRONG.test(text),
          },
        ];
      });
      wfPosts += applyPosts(ctx, h, handles.get(h) ?? [], posts);
      st.lastOk = ctx.nowIso;
      delete st.error;
    } catch (err) {
      st.error = String(err).slice(0, 200);
      errors++;
    }
    st.lastScan = ctx.nowIso;
    await sleep(800);
  }
  ctx.log(`X via RSS: ${Math.min(order.length, budget)} accounts, ${wfPosts} new WF posts, ${errors} errors`);
}

export async function scanX(ctx: Ctx) {
  const handles = handleMap(ctx.exhibitors, ctx.curated);
  const token = process.env.X_BEARER_TOKEN;
  const template = process.env.X_RSS_URL_TEMPLATE;
  if (!handles.size) return ctx.log("no X handles curated yet");
  if (token) return scanViaApi(ctx, handles, token);
  if (template) return scanViaRss(ctx, handles, template);
  ctx.log(`X scanning skipped for ${handles.size} accounts: set X_BEARER_TOKEN (official API) or X_RSS_URL_TEMPLATE (your own RSS bridge)`);
}
