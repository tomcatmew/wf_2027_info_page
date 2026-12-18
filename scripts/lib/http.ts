export const USER_AGENT =
  "Mozilla/5.0 (compatible; WF2027-Navi/1.0; +https://github.com/tomcatmew/wf_2027_info_page)";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  /** Treat these statuses as final (no retry), e.g. 404 */
  finalStatuses?: number[];
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public url: string,
  ) {
    super(`HTTP ${status} for ${url}`);
  }
}

export async function fetchWithRetry(url: string, opts: FetchOptions = {}): Promise<Response> {
  const { timeoutMs = 30_000, retries = 2, headers = {}, finalStatuses = [400, 401, 403, 404, 410] } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, "Accept-Language": "ja,en;q=0.8", ...headers },
        signal: ctrl.signal,
        redirect: "follow",
      });
      if (res.ok) return res;
      if (finalStatuses.includes(res.status)) throw new HttpError(res.status, url);
      lastErr = new HttpError(res.status, url);
      // Back off harder on rate limiting.
      await sleep(res.status === 429 ? 15_000 * (attempt + 1) : 1500 * (attempt + 1));
    } catch (err) {
      if (err instanceof HttpError && finalStatuses.includes(err.status)) throw err;
      lastErr = err;
      await sleep(1500 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

export async function fetchText(url: string, opts?: FetchOptions): Promise<string> {
  const res = await fetchWithRetry(url, opts);
  return res.text();
}

export async function fetchBytes(url: string, opts?: FetchOptions): Promise<Uint8Array> {
  const res = await fetchWithRetry(url, opts);
  return new Uint8Array(await res.arrayBuffer());
}

/** Percent-encode a URL that may contain raw non-ASCII characters (keeps existing escapes). */
export function encodeUrl(url: string): string {
  return encodeURI(decodeURI(url));
}
