import { NextResponse, type NextRequest } from "next/server";

const LOCALES = ["ja", "en"] as const;

function preferredLocale(req: NextRequest): (typeof LOCALES)[number] {
  const cookie = req.cookies.get("NEXT_LOCALE")?.value;
  if (cookie === "ja" || cookie === "en") return cookie;
  const accept = req.headers.get("accept-language") ?? "";
  // Pick the first supported language in the Accept-Language list (default: Japanese).
  for (const part of accept.split(",")) {
    const tag = part.split(";")[0].trim().toLowerCase();
    if (tag.startsWith("ja")) return "ja";
    if (tag.startsWith("en")) return "en";
  }
  return "ja";
}

/** Redirect locale-less paths (e.g. "/", "/map") to the visitor's language. */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (LOCALES.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const url = req.nextUrl.clone();
  url.pathname = `/${preferredLocale(req)}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip Next internals, static data and files with an extension.
  matcher: ["/((?!_next|data|api|.*\\..*).*)"],
};
