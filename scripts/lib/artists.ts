/**
 * Artists whose works are sold at another exhibitor's table: prototypes a dealer credits (原型), consignment (委託)
 * and shared tables (合同卓 / 間借り). The X scan finds them in posts (x-process.ts → data/x-artists.json), the
 * nightly extraction step judges each find (x-extract.ts), x-plan.ts searches the artists' accounts and
 * build-data.ts lists them on the exhibitor's page next to the hand-curated ones (curated.json `artists`).
 */
import fs from "node:fs";
import path from "node:path";
import type { ArtistKind, LocalizedText } from "../../src/lib/types";
import { DATA_DIR } from "./store";

export const ARTISTS_FILE = path.join(DATA_DIR, "x-artists.json");

/** An artist the X scan found for an exhibitor (data/x-artists.json, keyed by exhibitor id). */
export interface AutoArtist {
  handle: string;
  /** Name the post gives ("Lilim111"), or the artist's X display name */
  name?: string;
  avatar?: string;
  kind: ArtistKind;
  /** "host": the exhibitor's own post names the artist; "artist": the artist's post names the exhibitor's table */
  via: "host" | "artist";
  /** high: the post says it plainly (a credit label, or 委託 / 合同卓 right next to the mention); medium: needs the check */
  confidence: "high" | "medium";
  /** The post that shows it, and its text (for the nightly check) */
  post: string;
  text: string;
  /** Post time (ISO) */
  at: string;
  /** The Wonder Festival the post is about: WF2027W, WF2026S, WF2026W */
  event: string;
  /** When the scan first found it (ISO) */
  foundAt: string;
  /** Verdict of the nightly check (x-extract.ts): "yes" confirms it, "no" hides it from the site for good */
  judged?: "yes" | "no";
  /** Items of theirs sold there, written by the nightly check */
  works?: LocalizedText;
}

export const loadAutoArtists = (): Record<string, AutoArtist[]> => {
  try {
    return JSON.parse(fs.readFileSync(ARTISTS_FILE, "utf8")) as Record<string, AutoArtist[]>;
  } catch {
    return {};
  }
};

/** Scan finds that count: not rejected by the nightly check. */
export const shownAutoArtists = (list?: AutoArtist[]) => (list ?? []).filter((a) => a.judged !== "no");
/** Scan finds certain enough to search the artist's account and put their WF posts on the exhibitor's page. */
export const trustedAutoArtists = (list?: AutoArtist[]) => shownAutoArtists(list).filter((a) => a.judged === "yes" || a.confidence === "high");

// ---------- reading posts ----------

/** Who a mentioned account is, seen from the post's author. */
export type ArtistRole =
  /** an artist whose works the author's table sells */
  | "guest"
  /** the table where the author's works are sold */
  | "host"
  /** "@x さんと合同卓": the two share a table, whichever of them is the dealer */
  | "either";

export interface ArtistHit {
  handle: string;
  /** The name the post gives the account ("Lilim111さん(@King_SeungH)" → "Lilim111") */
  name?: string;
  kind: ArtistKind;
  role: ArtistRole;
  /** The post says it plainly: a credit label, or a 委託 / 合同卓 phrase right next to the mention */
  strong: boolean;
}

const MENTION = /(?<![A-Za-z0-9_])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_]|\.[A-Za-z])/g;
/** Role labels in credit lists ("原型：", "原型/サンプル/撮影：", "彩色、撮影：", "Sculpted by:"). */
const ROLE_WORD =
  /原型(?:師|制作|製作|担当)?|prototype|sculpt(?:ed|or|ing)?(?:\s*by)?|塗装(?:見本)?|彩色|塗色|ペイント|paint(?:ed|ing)?(?:\s*by)?|イラスト|illust(?:ration|rator)?|原画|撮影|photo(?:graphy)?|企画|デザイン|design(?:ed)?(?:\s*by)?|監修|協力|作例|サンプル|原作/gi;
const CREDIT = /原型|prototype|sculpt/i;
/** The dealer sells someone else's works. "委託生産" (outsourced production) is not that. */
const CONSIGN = /委託(?!生産|製造|加工|量産|成型|塗装)|代理(?:販売|頒布)|(?:販売|頒布)代行/;
/** The artist sells at the dealer's table. ("連卓", neighbouring tables, is not a shared table.) */
const SHARED = /合同(?:卓|出展|サークル|参加|ブース|スペース|ディーラー)|共同出展|同卓|間借り|(?:卓|ブース|スペース)(?:の一部|の半分)?を(?:少し|半分)?お借り|(?:卓|ブース|スペース)にお邪魔/;
/** What follows a mention of the table the author sells at: "@x さんの卓で", "@x 卓にて", "@x さんより発売", "@x さんに委託". */
const HONORIFIC = String.raw`\s*[)」』】]*\s*(?:さん|様|さま|氏|先生|くん|ちゃん)?\s*[)」』】]*\s*`;
const HOST_TABLE = new RegExp(String.raw`^${HONORIFIC}(?:の\s*)?(?:卓|ブース|スペース|ところ|所)\s*(?:で|にて|に|を|より|から)?`);
const HOST_SELL = new RegExp(String.raw`^${HONORIFIC}(?:の\s*(?:卓|ブース)\s*)?(?:より|から)\s*(?:発売|頒布|販売)`);
const HOST_CONSIGN = new RegExp(String.raw`^${HONORIFIC}(?:の\s*(?:卓|ブース)\s*)?(?:で|にて|に|へ)\s*(?:委託|お邪魔|間借り)`);
/** After "@x さんの卓で": what the author does there. */
const AT_TABLE_VERB = /出します|出展|頒布|販売|委託|参加|お邪魔|お借り|間借り|並べ|置かせ|置いて|発売|共同|合同/;
const WITH = new RegExp(String.raw`^${HONORIFIC}(?:と|との|と一緒に|とで)`);
const CREDIT_AFTER = new RegExp(String.raw`^${HONORIFIC}[!！]*\s*(?:の|が|による)?\s*原型`);

/** Accounts that are never artists: the organiser, venues, shops and platforms. */
const NOT_ARTIST = /^(?:WF_officialinfo|wonfes_official|wonfes_info|wf_official|kaiyodo_PR|kaiyodo_info|HLO_kaiyodo|booth_pm|pixiv|pixiv_info|makuhari_messe|X|twitter|youtube|instagram)$/i;

/** The last role label in a stretch of a line: "原型/サンプル/撮影：…" → "原型/サンプル/撮影", "原型はボブズキさん" → "原型". */
function lastLabel(scope: string): string | undefined {
  const colon = scope.lastIndexOf(":");
  if (colon >= 0) {
    const m = scope.slice(0, colon).match(/([^\s:()「」『』【】<>]{1,18})\s*$/);
    if (m) return m[1];
  }
  const words = [...scope.matchAll(ROLE_WORD)];
  const last = words[words.length - 1];
  if (!last || last.index === undefined) return undefined;
  const between = scope.slice(last.index + last[0].length);
  // "原型はボブズキさん!(" or "原型師のCornbengal(": a short stretch, no full stop in between.
  return between.length <= 24 && !/[。]/.test(between) ? last[0] : undefined;
}

/** The name written just before a mention: "原型:Lilim111さん(" → "Lilim111", "楠井さん(" → "楠井". */
function nameBefore(scope: string): string | undefined {
  let s = scope;
  for (let prev = ""; prev !== s; ) {
    prev = s;
    s = s.replace(/[\s(「『【!?、,:・/~〜]+$/, "").replace(/(?:さん|様|さま|氏|先生|くん|ちゃん)$/, "");
  }
  // A Latin name of up to three words ("Entei Ryu"), not glued to what comes before ("L-211西4F tetto" → "tetto").
  let name = s.match(/(?<![A-Za-z0-9_.\-])([A-Za-z][A-Za-z0-9_.\-]*(?: [A-Za-z][A-Za-z0-9_.\-]*){0,2})$/)?.[1];
  if (!name) {
    const ja = s.match(/([^\s\x00-\x7f「」『』【】、。]{1,14})$/)?.[1];
    // Cut a leading phrase off at its last particle: "今回は楠井" → "楠井".
    name = ja?.replace(/^.*[はがをにでとも](?=[^はがをにでとも]{2,})/, "");
  }
  if (!name || name.length < 2 || /^[0-9._\-]+$/.test(name) || /^\p{Script=Hiragana}+$/u.test(name)) return undefined;
  return name;
}

/** The sentence of a line that holds a position (sentences end at 。 ! ?). */
function sentenceAt(line: string, pos: number): string {
  let start = 0;
  for (const m of line.matchAll(/[。!?]+/g)) {
    const end = (m.index ?? 0) + m[0].length;
    if (end > pos) return line.slice(start, end);
    start = end;
  }
  return line.slice(start);
}

/**
 * Accounts a post names as artists of a table, or as the table the author sells at. `own` are the author's
 * handles (never an artist of their own table). Only the post's text is read: whether it is about WF, and
 * whose accounts these are, is for the caller to judge.
 */
export function findArtists(rawText: string, own: string[] = []): ArtistHit[] {
  const text = rawText.normalize("NFKC");
  const ownSet = new Set(own.map((h) => h.toLowerCase()));
  const hits = new Map<string, ArtistHit>();
  const add = (h: ArtistHit) => {
    const k = h.handle.toLowerCase();
    if (ownSet.has(k) || NOT_ARTIST.test(h.handle)) return;
    const prev = hits.get(k);
    // Prefer a credit or a plain statement over a looser reading of the same account.
    if (!prev || (h.strong && !prev.strong) || (h.kind === "prototype" && prev.kind !== "prototype")) hits.set(k, { ...h, name: h.name ?? prev?.name });
  };
  for (const line of text.split(/\n+/)) {
    let label: string | undefined;
    let prev = 0;
    for (const m of line.matchAll(MENTION)) {
      const at = m.index ?? 0;
      const end = at + m[0].length;
      const handle = m[1];
      const scope = line.slice(prev, at);
      label = lastLabel(scope) ?? label;
      const after = line.slice(end, end + 48);
      const near = line.slice(Math.max(0, at - 40), Math.min(line.length, end + 40));
      const name = nameBefore(label ? scope.slice(scope.lastIndexOf(label) + label.length).replace(/^[\s:はの]+/, "") : scope);
      prev = end;
      // 1) Prototype credits: "原型：Lilim111さん(@King_SeungH)", "maeng_iiさん(@Maeng_ii)原型作".
      if (CREDIT_AFTER.test(after) || (label && CREDIT.test(label))) {
        add({ handle, name, kind: "prototype", role: "guest", strong: true });
        continue;
      }
      // 2) The table the author sells at: "楠井さん(@Quthee_614)の卓で共同出展", "左手工房@edo_lhc」より発売予定".
      if (HOST_SELL.test(after) || HOST_CONSIGN.test(after)) {
        add({ handle, name, kind: HOST_SELL.test(after) || CONSIGN.test(after) ? "consign" : "shared", role: "host", strong: true });
        continue;
      }
      if (HOST_TABLE.test(after)) {
        const rest = after.replace(HOST_TABLE, "").slice(0, 40);
        if (AT_TABLE_VERB.test(rest)) {
          add({ handle, name, kind: CONSIGN.test(rest) ? "consign" : "shared", role: "host", strong: true });
          continue;
        }
      }
      // 3) Artists of the author's table: "合同出展: @a @b", "@x さんの作品を委託販売", "@x さんと合同卓".
      const labelKind = label && (CONSIGN.test(label) ? "consign" : SHARED.test(label) ? "shared" : undefined);
      const nearKind = CONSIGN.test(near) ? "consign" : SHARED.test(near) ? "shared" : undefined;
      const kind = labelKind ?? nearKind;
      if (!kind) continue;
      // Plainly said when the words are in the same sentence: "「A(@a)」さん「B(@b)」さんとの合同出展となります。"
      const close = !!labelKind || (kind === "consign" ? CONSIGN : SHARED).test(sentenceAt(line, at));
      add({ handle, name, kind, role: WITH.test(after) ? "either" : "guest", strong: close });
    }
  }
  return [...hits.values()];
}

/** Words of a post about a show still to come. */
const FUTURE = /次回|予定|出します|出展します|参加します|お邪魔します|発売します|頒布します|申請中|準備中/;

/** The Wonder Festival a post is about: named in the text, else the next show after the post. */
export function eventOf(text: string, createdAt: string): string {
  const t = text.normalize("NFKC");
  const d = new Date(createdAt).toISOString().slice(0, 10);
  // The show coming up when the post was made.
  const next = d >= "2026-08-10" ? "WF2027W" : d >= "2026-02-10" ? "WF2026S" : "WF2026W";
  const named = /WF\s?2027|2027\s*冬|ワンフェス\s?2027|WF27|2027W/i.test(t)
    ? "WF2027W"
    : /WF\s?2026\s?S|WF\s?2026\s?夏|2026\s*夏|ワンフェス\s?2026\s?夏/i.test(t)
      ? "WF2026S"
      : /WF\s?2026\s?W|WF\s?2026\s?冬|2026\s*冬|ワンフェス\s?2026\s?冬/i.test(t)
        ? "WF2026W"
        : undefined;
  if (!named) return next;
  // A show already over, named in a post about the next one, is a slip ("次回の頒布は２月のワンフェス冬… #WF2026W"
  // posted in December 2026); a post that only looks back ("WF2026夏の新作") keeps it.
  return eventRank(named) < eventRank(next) && FUTURE.test(t) ? next : named;
}

/** Shows in order, for "is this evidence newer". */
export const eventRank = (ev?: string) => {
  const m = ev?.match(/^WF(\d{4})([SW])$/);
  return m ? Number(m[1]) * 2 + (m[2] === "S" ? 1 : 0) : 0;
};
