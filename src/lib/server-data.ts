import fs from "node:fs";
import path from "node:path";
import type { Exhibitor, PublicData } from "./types";

const FILE = path.join(process.cwd(), "public", "data", "exhibitors.json");
let cached: PublicData | null = null;
let cachedMtime = 0;
let byId: Map<string, Exhibitor> | null = null;

/** Server-side access to the generated dataset (public/data/exhibitors.json). */
export function getPublicData(): PublicData {
  // In development the dataset is regenerated while the server runs: reload when the file changes.
  const mtime = process.env.NODE_ENV === "production" && cached ? cachedMtime : fs.statSync(FILE).mtimeMs;
  if (!cached || mtime !== cachedMtime) {
    cached = JSON.parse(fs.readFileSync(FILE, "utf8")) as PublicData;
    cachedMtime = mtime;
    byId = null;
  }
  return cached;
}

export function getExhibitor(id: string): Exhibitor | undefined {
  const data = getPublicData();
  if (!byId) byId = new Map(data.exhibitors.map((e) => [e.id, e]));
  return byId.get(id);
}
