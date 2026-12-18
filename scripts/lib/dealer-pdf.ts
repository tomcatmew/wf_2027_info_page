/**
 * Parser for the official Wonder Festival dealer list PDF (ディーラーリスト).
 *
 * Each A4 page has three columns. Every column is a list of rows:
 *   [dealer name] .......... [category codes]
 * Single-kana rows ("あ", "か", ...) are 五十音 index headers. Zone headers
 * ("両日出展・一般ゾーン（2 〜 6 ホール）" etc.) are printed in a larger font at the
 * top of a column (or in the middle of one) and switch the zone for everything
 * that follows in reading order (column by column, top to bottom).
 */
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import path from "node:path";
import { createRequire } from "node:module";

export type ZoneKey = "general" | "adult" | "corporate" | "ultra";
export type DaysKey = "both" | "sun";

export interface SectionDef {
  zone: ZoneKey;
  days: DaysKey;
  /** Hall range as printed, e.g. "2-6", "1-2", "7-8", "7" */
  halls: string;
  /** Original section label as printed */
  section: string;
}

export interface ParsedDealer extends SectionDef {
  name: string;
  /** Category codes: O L D Sc T So E A (or 展示 / 販売 / PR in the Ultra Kaiju area) */
  categories: string[];
  /** 五十音 index header the entry was listed under (あ, か, ...) */
  kana: string;
  /** Position in the official list (五十音順) within its section, 1-based */
  order: number;
  page: number;
  /** Booth number such as "3-19-15", once the list includes them */
  booth?: string;
}

export interface ParseResult {
  dealers: ParsedDealer[];
  warnings: string[];
  /** e.g. "2026 年 11 月 26 日作成" */
  createdLabel?: string;
  boothNumbersPublished: boolean;
}

interface Item {
  s: string;
  x: number;
  y: number;
  w: number;
  size: number;
}

const CATEGORY_TOKENS = new Set(["O", "L", "D", "Sc", "T", "So", "E", "A", "展示", "販売", "PR", "サイン会"]);
const KANA_HEADER = /^[ぁ-ゖァ-ヺ]$/;
const HEADER_FONT = 7.8;
const BOOTH_RE = /(?<![0-9０-９])[0-9０-９]{1,2}[-‐－―][0-9０-９]{2,3}[-‐－―][0-9０-９]{2,3}(?![0-9０-９])/;
const STD_CAT_X = [164, 342.4, 520.8];

export function cleanText(s: string): string {
  return s.replace(/\u3000/g, " ").replace(/\s+/g, " ").trim();
}

/** Detect a zone header and return its definition. */
export function detectSection(text: string): SectionDef | null {
  const t = text.replace(/\s+/g, "").normalize("NFKC");
  if (!t.includes("ホール")) return null;
  const m = t.match(/\((\d+)(?:[〜~～-](\d+))?ホール\)/);
  const halls = m ? [m[1], m[2]].filter(Boolean).join("-") : "";
  const section = cleanText(text);
  if (t.includes("ウルトラ怪獣")) return { zone: "ultra", days: "both", halls: halls || "7", section };
  if (t.includes("企業ゾーン")) return { zone: "corporate", days: "both", halls: halls || "7-8", section };
  if (t.includes("ゾーン")) {
    return {
      zone: t.includes("成人向け") ? "adult" : "general",
      days: t.includes("日曜のみ") ? "sun" : "both",
      halls,
      section,
    };
  }
  return null;
}

function assetDir(): string {
  const require = createRequire(import.meta.url);
  return path.dirname(require.resolve("pdfjs-dist/package.json")).replace(/\\/g, "/");
}

function groupLines(items: Item[], tolerance = 1.6): Item[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Item[][] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].y - it.y) <= tolerance) last.push(it);
    else lines.push([it]);
  }
  for (const l of lines) l.sort((a, b) => a.x - b.x);
  return lines;
}

/** Join text fragments of one row; whitespace fragments and clearly separated fragments become one space. */
function joinFragments(items: Item[]): string {
  let out = "";
  let prevEnd = -Infinity;
  for (const it of items) {
    if (it.s.trim() === "") {
      if (out && !out.endsWith(" ")) out += " ";
      prevEnd = Math.max(prevEnd, it.x + it.w);
      continue;
    }
    const gap = it.x - prevEnd;
    if (out && !out.endsWith(" ") && gap > it.size * 1.5) out += " ";
    out += it.s;
    prevEnd = it.x + it.w;
  }
  return cleanText(out);
}

function clusterX(xs: number[]): number[] {
  const res: number[] = [];
  for (const x of [...xs].sort((a, b) => a - b)) if (!res.length || Math.abs(res[res.length - 1] - x) > 20) res.push(x);
  return res;
}

export async function parseDealerListPdf(data: Uint8Array): Promise<ParseResult> {
  const dir = assetDir();
  const doc = await getDocument({
    data,
    cMapUrl: `${dir}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${dir}/standard_fonts/`,
    verbosity: 0,
  }).promise;

  const dealers: ParsedDealer[] = [];
  const warnings: string[] = [];
  let createdLabel: string | undefined;
  let boothNumbersPublished = true;
  // Mutable parse state (an object so TypeScript does not narrow it across closures).
  const st: { current: SectionDef | null; kana: string } = { current: null, kana: "" };
  const orderBySection = new Map<string, number>();
  const switchSection = (def: SectionDef) => {
    if (!st.current || st.current.section !== def.section) st.kana = "";
    st.current = def;
  };

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items: Item[] = [];
    for (const raw of tc.items) {
      if (!("str" in raw) || raw.str === "") continue;
      const [a, b, , , e, f] = raw.transform as number[];
      items.push({ s: raw.str, x: e, y: f, w: raw.width, size: Math.hypot(a, b) });
    }
    const pageText = items.map((i) => i.s).join("");
    if (/ブース番号は.*公開予定/.test(pageText)) boothNumbersPublished = false;
    const created = pageText.match(/(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)\s*作成/);
    if (created && !createdLabel) createdLabel = created[1].replace(/\s+/g, "");

    // Column geometry from the "出展内容" column headers.
    const catHeaderX = clusterX(items.filter((i) => i.s.trim() === "出展内容").map((i) => i.x));
    const catX = catHeaderX.length >= 3 ? catHeaderX.slice(0, 3).map((x, i) => Math.min(x - 5.5, STD_CAT_X[i])) : STD_CAT_X;
    // Dealer names start ~128pt left of the category codes of the same column.
    const columns = catX.map((cx) => ({ nameStart: cx - 133, catStart: cx - 2.5, catEnd: cx + 62 }));
    const colOf = (x: number) => {
      const c = columns.findIndex((col) => x >= col.nameStart && x < col.catStart);
      if (c >= 0) return c;
      return columns.findIndex((col) => x >= col.catStart && x < col.catEnd);
    };

    // Topmost row of column headers: dealer rows are below it.
    const nameHeaderYs = items.filter((i) => i.s.trim() === "ディーラー名").map((i) => i.y);
    const rowCutoff = (nameHeaderYs.length ? Math.max(...nameHeaderYs) : 752) - 2;

    // Zone headers (large font), split by column.
    const headers: { col: number; y: number; def: SectionDef }[] = [];
    for (const line of groupLines(items.filter((i) => i.size >= HEADER_FONT && i.s.trim()))) {
      const byCol = new Map<number, Item[]>();
      for (const it of line) {
        const c = colOf(it.x);
        if (c < 0) continue;
        byCol.set(c, [...(byCol.get(c) ?? []), it]);
      }
      // A header string may start in one column and run into the next: merge runs.
      const cols = [...byCol.keys()].sort();
      for (const c of cols) {
        const def = detectSection(byCol.get(c)!.map((i) => i.s).join(""));
        if (def) headers.push({ col: c, y: line[0].y, def });
        else if (c > 0 && byCol.has(c - 1)) {
          const merged = detectSection([...byCol.get(c - 1)!, ...byCol.get(c)!].map((i) => i.s).join(""));
          if (merged && !headers.some((h) => h.col === c - 1 && Math.abs(h.y - line[0].y) < 1)) headers.push({ col: c - 1, y: line[0].y, def: merged });
        }
      }
    }

    // Assign every row fragment to a column: category codes by the code region,
    // everything else (names, kana headers) by the name region.
    const colItems: { it: Item; isCat: boolean }[][] = columns.map(() => []);
    for (const it of items) {
      if (it.y >= rowCutoff || it.size >= HEADER_FONT) continue;
      const tok = it.s.trim();
      let c = -1;
      let isCat = false;
      if (CATEGORY_TOKENS.has(tok)) {
        c = columns.findIndex((col) => it.x >= col.catStart && it.x < col.catEnd);
        isCat = c >= 0;
      }
      if (c < 0) c = columns.findIndex((col) => it.x >= col.nameStart && it.x < col.catStart);
      if (c < 0) {
        if (tok && !/^(ディーラー名|出展内容)$/.test(tok)) warnings.push(`p${p}: unassigned fragment "${tok}" at x=${it.x.toFixed(1)} y=${it.y.toFixed(1)}`);
        continue;
      }
      colItems[c].push({ it, isCat });
    }

    for (let c = 0; c < columns.length; c++) {
      const events = headers.filter((h) => h.col === c).sort((a, b) => b.y - a.y);
      const catSet = new Set(colItems[c].filter((e) => e.isCat).map((e) => e.it));
      const rows = groupLines(colItems[c].map((e) => e.it));
      let last: { dealer: ParsedDealer; y: number } | null = null;

      for (const line of rows) {
        const y = line[0].y;
        while (events.length && events[0].y > y) {
          switchSection(events.shift()!.def);
          last = null;
        }
        const nameItems = line.filter((i) => !catSet.has(i));
        const catItems = line.filter((i) => catSet.has(i));
        // Booth numbers ("3-19-15") may be printed next to the name once they are published.
        let booth: string | undefined;
        let name = joinFragments(nameItems).replace(BOOTH_RE, (m) => {
          booth = m.normalize("NFKC").replace(/[‐－―]/g, "-");
          return " ";
        });
        name = cleanText(name);
        const categories = [
          ...new Set(
            catItems
              .flatMap((i) => i.s.split(/[\s\u3000]+/))
              .map((t) => t.trim())
              .filter((t) => CATEGORY_TOKENS.has(t)),
          ),
        ];
        if (!name && !categories.length) continue;
        if (/^(ディーラー名|出展内容)/.test(name) || /^[※【]/.test(name)) continue;
        const inlineSection = !categories.length ? detectSection(name) : null;
        if (inlineSection) {
          switchSection(inlineSection);
          last = null;
          continue;
        }
        if (!categories.length && KANA_HEADER.test(name)) {
          st.kana = name;
          last = null;
          continue;
        }
        if (!st.current) {
          warnings.push(`p${p} c${c}: row before any zone header: ${name}`);
          continue;
        }
        if (!name) {
          if (last && last.y - y < 9.5) {
            last.dealer.categories = [...new Set([...last.dealer.categories, ...categories])];
          } else warnings.push(`p${p} c${c}: categories without name at y=${y.toFixed(1)}: ${categories.join(" ")}`);
          continue;
        }
        if (!categories.length && last && last.y - y < 8.5) {
          warnings.push(`p${p} c${c}: joined wrapped name "${last.dealer.name}" + "${name}"`);
          last.dealer.name = cleanText(last.dealer.name + name);
          continue;
        }
        if (!categories.length) warnings.push(`p${p} c${c}: dealer without categories: ${name}`);
        const current = st.current;
        const order = (orderBySection.get(current.section) ?? 0) + 1;
        orderBySection.set(current.section, order);
        const dealer: ParsedDealer = { ...current, name, categories, kana: st.kana, order, page: p, ...(booth ? { booth } : {}) };
        dealers.push(dealer);
        last = { dealer, y };
      }
      // Headers below the last row still switch the zone for the next column.
      while (events.length) switchSection(events.shift()!.def);
    }
  }
  return { dealers, warnings, createdLabel, boothNumbersPublished };
}
