import { createHash } from "node:crypto";

/** NFKC + lowercase + strip whitespace: used for stable IDs. */
export function idKey(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/[\s\u3000]+/g, "");
}

const PUNCT = /[・･\-‐‑–—―－ー_.,，、。/／\\()（）「」『』【】[\]{}!！?？~〜～:：;；'"’‘”“&＆+＋*＊#＃@＠|｜<>＜＞=＝%％$＄^＾`´]/g;

/** Looser key for matching names coming from different sources. */
export function matchKey(name: string): string {
  return katakanaToHiragana(idKey(name)).replace(PUNCT, "");
}

export function katakanaToHiragana(s: string): string {
  return s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export function makeId(name: string, zone: string): string {
  const key = zone === "ultra" ? `${idKey(name)}|ultra` : idKey(name);
  return createHash("sha1").update(key).digest("hex").slice(0, 10);
}

/** Similarity between two names (0..1) using bigram Dice coefficient on match keys. */
export function nameSimilarity(a: string, b: string): number {
  const x = matchKey(a);
  const y = matchKey(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length >= 2 && y.includes(x)) return 0.92;
  if (y.length >= 2 && x.includes(y)) return 0.85;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const gx = grams(x);
  const gy = grams(y);
  let inter = 0;
  for (const [g, n] of gx) inter += Math.min(n, gy.get(g) ?? 0);
  const total = Math.max(1, x.length - 1 + (y.length - 1));
  return (2 * inter) / total;
}

/** The 五十音 row (行) of a kana header char. */
export function kanaRow(kana: string): string {
  const h = katakanaToHiragana(kana);
  const rows: [string, string][] = [
    ["あ", "あいうえおぁぃぅぇぉゔ"],
    ["か", "かきくけこがぎぐげご"],
    ["さ", "さしすせそざじずぜぞ"],
    ["た", "たちつてとだぢづでどっ"],
    ["な", "なにぬねの"],
    ["は", "はひふへほばびぶべぼぱぴぷぺぽ"],
    ["ま", "まみむめも"],
    ["や", "やゆよゃゅょ"],
    ["ら", "らりるれろ"],
    ["わ", "わをんゎ"],
  ];
  for (const [row, chars] of rows) if (chars.includes(h)) return row;
  return "";
}
