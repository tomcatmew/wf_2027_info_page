import fs from "node:fs";
import path from "node:path";
import type { Exhibitor, PublicData } from "./types";

let cached: PublicData | null = null;

/** Server-side access to the generated dataset (public/data/exhibitors.json). */
export function getPublicData(): PublicData {
  if (!cached) {
    const file = path.join(process.cwd(), "public", "data", "exhibitors.json");
    cached = JSON.parse(fs.readFileSync(file, "utf8")) as PublicData;
  }
  return cached;
}

let byId: Map<string, Exhibitor> | null = null;

export function getExhibitor(id: string): Exhibitor | undefined {
  if (!byId) byId = new Map(getPublicData().exhibitors.map((e) => [e.id, e]));
  return byId.get(id);
}
