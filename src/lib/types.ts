/** Shared data types for the WF2027 Winter navigator (used by the app and the data scripts). */

export type ZoneKey = "general" | "adult" | "corporate" | "ultra";
export type DaysKey = "both" | "sun";
export type Locale = "ja" | "en";

export interface LocalizedText {
  ja?: string;
  en?: string;
}

export interface XPost {
  id: string;
  handle: string;
  text: string;
  /** ISO timestamp */
  createdAt: string;
  url: string;
  media?: string[];
  sensitive?: boolean;
  /** Mentions Wonder Festival explicitly */
  wf?: boolean;
}

export interface XProfile {
  handle: string;
  name: string;
  bio: string;
  avatar?: string;
  banner?: string;
  followers?: number;
  url?: string;
  location?: string;
  protected?: boolean;
}

export type UpdateType = "added" | "x_post" | "official" | "booth" | "website" | "profile" | "curated";

export interface UpdateEvent {
  /** ISO timestamp */
  at: string;
  type: UpdateType;
  summary: LocalizedText;
  url?: string;
}

/** Information from the official WF dealer search (published close to the event). */
export interface OfficialInfo {
  booth?: string;
  hall?: number;
  image?: string;
  /** 版権申請タイトル (licensed works applied for 当日版権) */
  titles?: string[];
  /** Genre labels as shown on the official search (オリジナル, 当日版権物, ...) */
  genres?: string[];
  sourceUrl?: string;
}

/** data/exhibitors.json — owned by the scanner. */
export interface ExhibitorRecord {
  id: string;
  name: string;
  zone: ZoneKey;
  days: DaysKey;
  halls: string;
  categories: string[];
  kana: string;
  /** Position in the official list (五十音順) inside its section */
  order: number;
  section: string;
  official?: OfficialInfo;
  /** YYYY-MM-DD the exhibitor first appeared in our dataset */
  firstSeen: string;
  /** YYYY-MM-DD the exhibitor was last present in the official list */
  lastSeen: string;
  withdrawn?: boolean;
  /** ISO timestamp of the latest detected new information */
  lastUpdated?: string;
  updates: UpdateEvent[];
}

/** A person in a circle that exhibits as a group, e.g. one of its sculptors. */
export interface Member {
  name: string;
  /** X handle without "@" (none when the circle lists the member without an account) */
  x?: string;
  role?: LocalizedText;
}

/**
 * How another artist's works come to be sold at an exhibitor's table:
 * prototype = the dealer credits the artist as 原型 (prototype sculptor) of an item it sells;
 * consign = 委託 (the dealer sells the artist's works on their behalf);
 * shared = 合同卓 / 間借り (the artist sells at the same table).
 */
export type ArtistKind = "prototype" | "consign" | "shared";

/** An artist whose works are sold at an exhibitor's table without being one of its members. */
export interface TableArtist {
  /** Name as the dealer or the artist gives it ("Lilim111") */
  name: string;
  /** X handle without "@" */
  x?: string;
  kind: ArtistKind;
  /** What of theirs is sold there */
  works?: LocalizedText;
  /** The show the information is from: "WF2027W", or the dealer's last lineup ("WF2026W") until WF2027 is announced */
  event?: string;
  /** Post or page that shows it */
  source?: string;
}

/** data/curated.json — owned by humans / research. Keyed by exhibitor id. */
export interface CuratedInfo {
  /** Name for readability of the JSON file (not used for matching) */
  name?: string;
  /** X (Twitter) handles without "@", primary first */
  x?: string[];
  /**
   * The circle's members, shown in their own section. Their X accounts count as the exhibitor's verified
   * accounts (the X scan reads their posts too: a member's account is often where the circle's items are
   * announced), so they are not repeated in `x`.
   */
  members?: Member[];
  /**
   * Artists whose works are sold at this table: credited prototypes, consignment (委託) and shared tables
   * (合同卓 / 間借り). Shown in their own section; the X scan searches their accounts and puts their WF posts
   * on this exhibitor's page (data/x-artists.json holds the ones the scan finds by itself).
   */
  artists?: TableArtist[];
  /** Handles found by research but not confirmed (shown as unverified) */
  xUnverified?: string[];
  website?: string;
  boothShop?: string;
  pixiv?: string;
  instagram?: string;
  youtube?: string;
  shop?: string;
  links?: { label: string; url: string }[];
  desc?: LocalizedText;
  /** What they announced for WF2027 Winter */
  wfInfo?: LocalizedText;
  /** Short notes on works shown at past WFs (from event coverage) */
  pastWorks?: string[];
  tags?: string[];
  confidence?: "high" | "medium" | "low";
  source?: string;
  sources?: string[];
}

/** data/x-state.json — scanner state per X handle (lowercase). */
export interface XState {
  profile?: XProfile;
  posts: XPost[];
  latestTweetId?: string;
  statuses?: number;
  lastScan?: string;
  lastOk?: string;
  error?: string;
}

export interface NewsItem {
  id: string;
  title: string;
  url: string;
  date: string;
  modified?: string;
}

export interface Meta {
  event: {
    name: LocalizedText;
    dates: string[];
    venue: LocalizedText;
  };
  baselineDate: string;
  lastScan?: string;
  lastOfficialCheck?: string;
  lastXScan?: string;
  sources: Record<string, { url: string; hash?: string; fetchedAt?: string; label?: string }>;
  boothNumbersPublished: boolean;
  officialSearchAvailable: boolean;
  listCreatedLabel?: string;
  counts: Record<string, number>;
}

/** Compact record shipped to the browser (public/data/exhibitors.json). */
export interface Exhibitor {
  id: string;
  /** Display name (full-width ASCII converted to half-width) */
  name: string;
  /** Name exactly as printed in the official list, when it differs from `name` */
  officialName?: string;
  zone: ZoneKey;
  days: DaysKey;
  halls: string;
  cats: string[];
  kana: string;
  /** Global official order (sections in official order, then 五十音 order) */
  rank: number;
  booth?: string;
  hall?: number;
  image?: string;
  titles?: string[];
  genres?: string[];
  /** Verified X handles: the exhibitor's own accounts first, then its members' */
  x?: string[];
  members?: Member[];
  /**
   * Artists sold at this table (curated first, then found by the X scan). `auto` marks a scan find: "high" when a
   * post says so plainly (or the nightly check confirmed it), "medium" when it still needs confirmation.
   */
  artists?: (TableArtist & { auto?: "high" | "medium" })[];
  /**
   * X handles not confirmed to be the dealer's ("needs confirmation" on the site): matched by the scanner on
   * the name alone ("name"), found by research or suggested by the scanner ("research"), or read by OCR from
   * the official images ("ocr").
   */
  xAuto?: { handle: string; source: "ocr" | "research" | "name"; image?: string }[];
  website?: string;
  /** Website auto-detected (OCR) from the official dealer images */
  webAuto?: { url: string; image: string };
  boothShop?: string;
  pixiv?: string;
  instagram?: string;
  youtube?: string;
  shop?: string;
  links?: { label: string; url: string }[];
  desc?: LocalizedText;
  wfInfo?: LocalizedText;
  pastWorks?: string[];
  tags?: string[];
  avatar?: string;
  displayName?: string;
  bio?: string;
  followers?: number;
  posts?: XPost[];
  /** Booth/image/titles from previous Wonder Festivals (official archive) */
  past?: PastAppearance[];
  /** WF2027 posts from the exhibitor's X account (newest first) */
  wfPosts?: WfPost[];
  /** Product photo used as the card thumbnail (from the latest sale post) */
  thumb?: { src: string; post: string };
  /** Short summary of what they sell at WF2027 (AI-extracted) */
  sells?: LocalizedText;
  firstSeen: string;
  lastUpdated?: string;
  updates?: UpdateEvent[];
  withdrawn?: boolean;
}

export interface PastAppearance {
  /** e.g. "WF2026S" */
  event: string;
  booth?: string;
  image?: string;
  titles?: string[];
  genres?: string[];
  url: string;
}

/** A WF2027-related X post by the exhibitor (sale info, licensed items, announcements). */
export interface WfPost {
  id: string;
  handle: string;
  url: string;
  createdAt: string;
  text: string;
  media: string[];
  kind: "sale" | "license" | "announce" | "other";
  prices?: string[];
  qty?: string[];
  likes?: number;
  sensitive?: boolean;
  /** AI-extracted item list (name, price, quantity) when available */
  items?: { name: string; price?: string; qty?: string; note?: string }[];
  summary?: LocalizedText;
}

export interface PublicData {
  generatedAt: string;
  meta: Meta;
  exhibitors: Exhibitor[];
  news: NewsItem[];
}
