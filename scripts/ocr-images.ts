/**
 * OCR the official dealer images ("circle cuts") published on wonfes.jp to discover
 * X handles and website URLs printed on them. Results are cached per image URL in
 * data/ocr.json, so each image is processed only once.
 *
 *   npx tsx scripts/ocr-images.ts            # all images not yet processed
 *   OCR_LIMIT=200 npx tsx scripts/ocr-images.ts
 */
import path from "node:path";
import { createWorker } from "tesseract.js";
import type { ExhibitorRecord, PastAppearance } from "../src/lib/types";
import { fetchBytes, fetchWithRetry, sleep } from "./lib/http";
import { DATA_DIR, files, readJson, writeJson } from "./lib/store";

export interface OcrResult {
  handles: string[];
  urls: string[];
  /** URLs that answered with HTTP 2xx/3xx when checked */
  okUrls?: string[];
  at: string;
  error?: string;
}

const OCR_FILE = path.join(DATA_DIR, "ocr.json");
const IGNORE_HANDLES = new Set(["wf_officialinfo", "wfnakanohito", "gmail", "yahoo", "icloud", "outlook", "hotmail", "docomo", "ezweb", "softbank"]);

export function extractHandles(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/(^|[^A-Za-z0-9._%+-])@\s?([A-Za-z0-9_]{3,15})(?![A-Za-z0-9_]*\.[a-z]{2,})/g)) found.add(m[2]);
  for (const m of text.matchAll(/(?:twitter|x)\.com\/(?:#!\/)?([A-Za-z0-9_]{3,15})/gi)) found.add(m[1]);
  return [...found].filter((h) => !IGNORE_HANDLES.has(h.toLowerCase()) && !/^\d+$/.test(h));
}

export function extractUrls(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\b((?:https?:\/\/)?(?:www\.)?[a-z0-9][a-z0-9-]{1,62}(?:\.[a-z0-9-]{2,62})*\.(?:com|jp|net|org|info|shop|store|me|io|co\.jp|ne\.jp|or\.jp|xyz|art|studio)(?:\/[^\s"'<>、。）)]*)?)/gi)) {
    let u = m[1].replace(/[.,]+$/, "");
    if (/(?:twitter|x)\.com|wonfes\.jp|gmail\.com|yahoo\.co\.jp/i.test(u)) continue;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    found.add(u.toLowerCase().startsWith("https://www.") ? u : u);
  }
  return [...found].slice(0, 3);
}

function isImage(b: Uint8Array): boolean {
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const gif = b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46;
  return (jpeg || png || gif) && b.length > 1024;
}

async function urlWorks(url: string): Promise<boolean> {
  try {
    const res = await fetchWithRetry(url, { retries: 0, timeoutMs: 8000 });
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  const cache = readJson<Record<string, OcrResult>>(OCR_FILE, {});
  const exhibitors = readJson<ExhibitorRecord[]>(files.exhibitors, []);
  const past = readJson<Record<string, PastAppearance[]>>(path.join(DATA_DIR, "past.json"), {});
  const images = new Set<string>();
  for (const e of exhibitors) if (e.official?.image) images.add(e.official.image);
  for (const list of Object.values(past)) for (const p of list) if (p.image) images.add(p.image);
  const todo = [...images].filter((u) => !cache[u]);
  const limit = Number(process.env.OCR_LIMIT ?? todo.length);
  console.log(`OCR: ${images.size} images, ${todo.length} new, processing ${Math.min(limit, todo.length)}`);
  if (!todo.length) return;

  const worker = await createWorker("eng");
  let done = 0;
  let withHandle = 0;
  for (const url of todo.slice(0, limit)) {
    try {
      const bytes = await fetchBytes(url, { retries: 1, timeoutMs: 20_000 });
      if (!isImage(bytes)) throw new Error("not a decodable image");
      // Mark as in-progress first: if the OCR worker crashes on this image, the next run skips it.
      cache[url] = { handles: [], urls: [], at: new Date().toISOString(), error: "crashed during OCR" };
      writeJson(OCR_FILE, cache);
      const { data } = await worker.recognize(Buffer.from(bytes));
      const handles = extractHandles(data.text);
      const urls = extractUrls(data.text);
      const okUrls: string[] = [];
      for (const u of urls) if (await urlWorks(u)) okUrls.push(u);
      cache[url] = { handles, urls, okUrls, at: new Date().toISOString() };
      if (handles.length) withHandle++;
    } catch (err) {
      cache[url] = { handles: [], urls: [], at: new Date().toISOString(), error: String(err).slice(0, 120) };
    }
    done++;
    if (done % 25 === 0) {
      writeJson(OCR_FILE, cache);
      console.log(`  ${done}/${Math.min(limit, todo.length)} done, ${withHandle} with handles`);
    }
    await sleep(150);
  }
  await worker.terminate();
  writeJson(OCR_FILE, cache);
  console.log(`OCR finished: ${done} images, ${withHandle} with X handles`);
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("ocr-images.ts")) {
  await main();
}
