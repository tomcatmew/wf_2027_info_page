import type { DaysKey, Locale, ZoneKey } from "./types";

export const LOCALES: Locale[] = ["ja", "en"];
export const DEFAULT_LOCALE: Locale = "ja";

export const SITE_NAME = { ja: "WF2027冬 ナビ", en: "WF2027 Winter Navi" };
/** Contact address shown on the site (About page, footer, correction links). */
export const CONTACT_EMAIL = "tomchancat@gmail.com";
/** Tip pages for the developer (About page): the OFUSE letter form and the Ko-fi page. */
export const SUPPORT_LINKS = {
  ofuse: "https://ofuse.me/8fa99a1d/letter",
  ofuseProfile: "https://ofuse.me/8fa99a1d",
  kofi: "https://ko-fi.com/tomcatmew",
};
/** Production URL (override with NEXT_PUBLIC_SITE_URL, e.g. for a custom domain). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://wf2027infopage.vercel.app").replace(/\/$/, "");
export const OFFICIAL_SITE = "https://wonfes.jp/specialsite/";
export const OFFICIAL_X = "WF_officialinfo";

/** Exhibitors first seen within this many days (after the baseline import) get the NEW label. */
export const NEW_DAYS = 14;
/** Exhibitors with new information within this many days get the UPDATED label. */
export const UPDATED_DAYS = 7;

export const EVENT_START = "2027-02-13T10:00:00+09:00";

export const ZONES: Record<ZoneKey, { ja: string; en: string; short: { ja: string; en: string }; color: string }> = {
  general: {
    ja: "一般ゾーン",
    en: "General zone",
    short: { ja: "一般", en: "General" },
    color: "emerald",
  },
  adult: {
    ja: "成人向けゾーン",
    en: "Adult zone (19+)",
    short: { ja: "成人向け", en: "Adult 19+" },
    color: "rose",
  },
  corporate: {
    ja: "企業ゾーン",
    en: "Corporate zone",
    short: { ja: "企業", en: "Corporate" },
    color: "sky",
  },
  ultra: {
    ja: "帰ってきたウルトラ怪獣WF",
    en: "Return of Ultra Kaiju WF",
    short: { ja: "ウルトラ怪獣WF", en: "Ultra Kaiju WF" },
    color: "violet",
  },
};

export const DAYS: Record<DaysKey, { ja: string; en: string; short: { ja: string; en: string } }> = {
  both: { ja: "両日出展（2/13土・2/14日）", en: "Both days (Sat 2/13 & Sun 2/14)", short: { ja: "両日", en: "Sat+Sun" } },
  sun: { ja: "日曜のみ出展（2/14日）", en: "Sunday only (Sun 2/14)", short: { ja: "日曜のみ", en: "Sun only" } },
};

export const CATEGORIES: Record<string, { ja: string; en: string; icon: string }> = {
  O: { ja: "オリジナル", en: "Original", icon: "✦" },
  L: { ja: "版権もの", en: "Licensed", icon: "©" },
  D: { ja: "ドール", en: "Doll", icon: "◍" },
  Sc: { ja: "スケール", en: "Scale model", icon: "⚙" },
  T: { ja: "中古プラモ・TOY", en: "Used kits / toys", icon: "♺" },
  So: { ja: "ソフビ", en: "Soft vinyl", icon: "◉" },
  E: { ja: "その他", en: "Other", icon: "…" },
  A: { ja: "成人向け", en: "Adult", icon: "⚠" },
  展示: { ja: "展示", en: "Exhibit", icon: "◇" },
  販売: { ja: "販売", en: "Sales", icon: "¥" },
  PR: { ja: "PR", en: "PR", icon: "📣" },
  サイン会: { ja: "サイン会", en: "Signing", icon: "✍" },
};

export const MAIN_CATEGORIES = ["O", "L", "D", "Sc", "T", "So", "E", "A"];
export const ULTRA_CATEGORIES = ["展示", "販売", "PR", "サイン会"];

export const KANA_ROWS = ["あ", "か", "さ", "た", "な", "は", "ま", "や", "ら", "わ"];
export const KANA_ROW_LABEL: Record<string, { ja: string; en: string }> = {
  あ: { ja: "あ行", en: "A" },
  か: { ja: "か行", en: "Ka" },
  さ: { ja: "さ行", en: "Sa" },
  た: { ja: "た行", en: "Ta" },
  な: { ja: "な行", en: "Na" },
  は: { ja: "は行", en: "Ha" },
  ま: { ja: "ま行", en: "Ma" },
  や: { ja: "や行", en: "Ya" },
  ら: { ja: "ら行", en: "Ra" },
  わ: { ja: "わ行", en: "Wa" },
};

export const HALLS = [1, 2, 3, 4, 5, 6, 7, 8];
