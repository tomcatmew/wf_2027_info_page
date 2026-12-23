/**
 * Which X posts belong on the site: only those about the exhibitor at Wonder Festival 2027 Winter.
 *
 * The keyword filter in x-process.ts only collects candidates ("新作" with a photo may just as well be an art
 * exhibition, another show or a shop's catalogue). The check in the nightly task reads each candidate and stores its
 * verdict as `wf` in data/x-items.json (x-extract.ts). The posts on a page, its update history and the limit of posts
 * kept per exhibitor all follow that verdict.
 */
import path from "node:path";
import type { UpdateEvent, WfPost } from "../../src/lib/types";
import { DATA_DIR, readJson } from "./store";

export const ITEMS_FILE = path.join(DATA_DIR, "x-items.json");
/** Posts shown per exhibitor. */
export const MAX_POSTS = 12;

/** What the check found in a post (data/x-items.json, keyed by post id). */
export interface PostCheck {
  /** Is the post about the exhibitor at WF2027 Winter? Missing: not judged yet. */
  wf?: boolean;
  items?: WfPost["items"];
  summary?: WfPost["summary"];
}
export type PostChecks = Record<string, PostCheck>;
export const loadChecks = (): PostChecks => readJson<PostChecks>(ITEMS_FILE, {});

/** "ワンフェス", "冬WF", "WFにて", "WF2027W"; not "WFC" or "wfh". */
const WF_NAME = /ワンフェス|ワンダーフェス|wonder\s*festival|wonfes|(?<![a-z0-9])wf(?![a-z])/i;
/** Does the text itself name Wonder Festival? Links and @handles do not count, full-width letters (ＷＦ２０２７) do. */
export const namesWf = (text: string) => WF_NAME.test(text.normalize("NFKC").replace(/https?:\/\/\S+|@\w+/g, " "));

type Post = Pick<WfPost, "id" | "text" | "kind" | "handle" | "createdAt">;

export const isRejected = (id: string, checks: PostChecks) => checks[id]?.wf === false;
/** Shown on the site: judged relevant or, until it is judged, a post that names Wonder Festival itself. */
export const isShown = (p: Pick<WfPost, "id" | "text">, checks: PostChecks) => checks[p.id]?.wf ?? namesWf(p.text);

const KIND_RANK: Record<WfPost["kind"], number> = { sale: 0, license: 1, announce: 2, other: 3 };
/**
 * Order in which posts are kept when an exhibitor has too many: posts that list items, then sale, licence and news
 * posts, the exhibitor's own before its artists', newest first.
 */
export function byWorth(checks: PostChecks, own: Set<string>) {
  const rank = (p: Post) => (checks[p.id]?.items?.length ? -1 : KIND_RANK[p.kind]);
  const guest = (p: Post) => Number(!own.has(p.handle.toLowerCase()));
  return (a: Post, b: Post) => rank(a) - rank(b) || guest(a) - guest(b) || b.createdAt.localeCompare(a.createdAt);
}

export const postIdOf = (url?: string) => url?.match(/\/status\/(\d+)/)?.[1];

/** Take rejected posts and their update-history entries out of the datasets. Returns how many posts went. */
export function dropRejected(posts: Record<string, { id: string }[]>, updates: Record<string, UpdateEvent[]>, checks: PostChecks): number {
  let n = 0;
  for (const [id, list] of Object.entries(posts)) {
    const left = list.filter((p) => !isRejected(p.id, checks));
    n += list.length - left.length;
    if (left.length) posts[id] = left;
    else delete posts[id];
  }
  for (const [id, list] of Object.entries(updates)) {
    const left = list.filter((u) => !isRejected(postIdOf(u.url) ?? "", checks));
    if (left.length) updates[id] = left;
    else delete updates[id];
  }
  return n;
}
