# WF2027 Winter Navi — ワンダーフェスティバル2027[冬] 出展者ナビ

An unofficial, bilingual (日本語 / English) guide to **every exhibitor at Wonder Festival 2027 [Winter]**
(Feb 13–14, 2027 · Makuhari Messe Halls 1–8). Built with Next.js and hosted on Vercel.

**Live site: https://wf2027infopage.vercel.app** ([日本語](https://wf2027infopage.vercel.app/ja) · [English](https://wf2027infopage.vercel.app/en))

- **All 2,522 exhibitors** from the official dealer list (general / adult / Sunday-only / corporate zones and the
  "Return of Ultra Kaiju WF" area), with zone, day, hall range, exhibit type and the official 五十音 order.
- **Large card view with powerful filters**: full-text search (Japanese-aware: full/half width, kana), zone, day,
  exhibit type, hall, 五十音 row, licensed titles (当日版権), status (NEW / new info / favorites / has X / website / image /
  past WF), live facet counts, 7 sort orders (official order, booth number, latest news, recently added, name, followers, random),
  card or list view, shareable filter URLs, detail modal with ←/→ navigation.
- **Exhibitor pages** (statically generated, SEO-friendly) with booth, links (X, website, BOOTH, pixiv…), one-click
  searches (X posts / X accounts / Google / BOOTH / pixiv), licensed titles, official X timeline embed, past
  Wonder Festival appearances (official images, booths, titles), update history and a "suggest info" link.
- **Favorites per visitor** stored in the browser (local storage + cookie, no account): memo, visited check, grouping
  by day / zone / hall, print view and a share link to move the list to another device.
- **Interactive venue map** based on the official area map: click a zone to list its exhibitors. When booth numbers are
  published (January 2027) each hall automatically becomes a clickable booth layout generated from the booth numbers.
- **NEW** label for exhibitors that were not on the list before, **UPDATED / 新着情報** label for exhibitors with new
  information (official image or licensed titles, booth changes, WF-related X posts, website posts).
- **Nightly scan** (GitHub Actions, 03:00 JST) that refreshes everything and commits the data; Vercel redeploys on push.
- **X (Twitter) sale info**: each exhibitor's X account is found on x.com (search-box suggestions + WF booth tags in display
  names + post evidence), and their WF2027 posts — items, photos, prices, quantities, 当日版権 approvals — are collected
  once a day per account, in small visits every 4 hours. The latest sale photo becomes the card thumbnail; the detail view shows every photo, the posts and an AI-extracted
  item list (name / price / quantity) with a one-line "what they sell" summary in Japanese and English.
  See [scripts/x-browser/README.md](scripts/x-browser/README.md).
- **Artists at a table** (原型師・委託・合同卓): when a dealer sells other creators' works (prototypes it produces,
  consigned kits, or creators sharing the table), its page lists each artist with their X account and works, and their
  WF posts appear among the dealer's posts, tagged with the artist's name. The X scan finds new cases in posts
  (「〇〇さんの卓で」, 委託, 合同卓…) and checks each one from its post.

## Data sources

| Source | What | How |
| --- | --- | --- |
| Official dealer list PDF (wonfes.jp) | names, zones, days, halls, exhibit types, order | `scripts/lib/dealer-pdf.ts` parses the PDF with pdf.js (column-aware) |
| Official dealer search (wonfes.jp, published near the event) | booth numbers, exhibit images, 当日版権 titles | `scripts/lib/official.ts`, picked up automatically once online |
| Official archives (WF2026 Winter / Summer) | past booth, image, licensed titles for 1,931 exhibitors | `scripts/import-past.ts` |
| Official news (WordPress REST API) | latest official news on the home page | `scripts/lib/official.ts` |
| Exhibitor websites | new posts via RSS/Atom (robots.txt respected) | `scripts/lib/web.ts` |
| X (Twitter) — browser harvest | exhibitor accounts, WF2027 sale posts, photos, prices, quantities | `scripts/x-browser/*` + `scripts/x-process.ts` + `scripts/x-extract.ts`, run every 4 hours by a local Claude scheduled task in Chrome with a dedicated X account |
| X (Twitter) — API (optional) | profile + WF-related posts | `scripts/lib/x.ts` — official X API (`X_BEARER_TOKEN`) or your own RSS bridge (`X_RSS_URL_TEMPLATE`) in GitHub Actions |
| OCR of the official exhibitor images | X handles / URLs printed on the circle cuts (shown as unverified) | `scripts/ocr-images.ts` (tesseract.js, cached in `data/ocr.json`) |
| Research & contributions | confirmed X accounts, websites, descriptions | `data/curated.json` (edit by PR or via the issue form) |

x.com and X's embed endpoints disallow bots in robots.txt, so the scanner never scrapes X. Without an X API token the site
still shows each exhibitor's live timeline through X's official embed widget (rendered in the visitor's browser).

## Project layout

```
data/                    committed dataset (updated by the scans)
  exhibitors.json        scanner-owned records (official info, firstSeen, updates…)
  curated.json           human/research-owned links & descriptions, keyed by exhibitor id
  past.json              past WF appearances from the official archives
  ocr.json               OCR cache per official image
  x-accounts.json        exhibitor → X account (confidence, evidence)       ┐
  x-posts.json           exhibitor → WF2027 posts (text, photos, prices)     │ written by the local
  x-items.json           post → is it about WF2027 (wf), items, prices       │ X scan
  x-sells.json           exhibitor → "what they sell" summary (ja/en)        │
  x-artists.json         exhibitor → artists sold at its table (checked)     │
  x-busy.json            accounts that post too much to share an X search    │
  x-redo.json            accounts whose older posts are to be searched again │
  x-updates.json         X-derived UPDATED events                            ┘
  news.json, meta.json, x-state.json, web-state.json
scripts/
  scan.ts                nightly scanner (official → websites → X)
  build-data.ts          merges data/* into public/data/exhibitors.json (runs before dev/build)
  import-past.ts         one-off import of past WF archives
  ocr-images.ts          OCR of official images
src/app/[lang]/          pages: exhibitors (/), exhibitors/[id], map, favorites, about
src/components/          UI
src/proxy.ts             redirects "/" to /ja or /en (cookie / Accept-Language)
```

## Local development

```bash
npm install
npm run dev          # builds public/data/exhibitors.json, then starts Next.js on http://localhost:3000
npm run scan         # run the nightly scanner locally (add -- --only=official, --skip=x,web, --force)
npm run ocr          # OCR new official images
npm run typecheck && npm run lint
```

## Deploy to Vercel

1. Import this GitHub repository in Vercel (framework preset: Next.js, no settings needed —
   `npm run build` regenerates the dataset first).
2. The production URL defaults to https://wf2027infopage.vercel.app (`SITE_URL` in `src/lib/constants.ts`, used for the
   sitemap, robots.txt and Open Graph). If you add a custom domain, set `NEXT_PUBLIC_SITE_URL` in Vercel.
3. Every push to `main` — including the nightly data commits — redeploys automatically.

## Nightly scan (GitHub Actions)

`.github/workflows/nightly-scan.yml` runs at 03:00 JST (and on demand from the Actions tab). It needs
**Settings → Actions → General → Workflow permissions: Read and write** so it can push data commits.

Optional configuration:

| Name | Type | Purpose |
| --- | --- | --- |
| `X_BEARER_TOKEN` | repository **secret** | Official X API v2 token: profile lookups (avatar, bio, followers) for all curated handles and recent posts for active accounts (`X_TWEET_BUDGET`, default 150 accounts / night). |
| `X_RSS_URL_TEMPLATE` | repository **variable** | Alternative: an RSS bridge you operate, e.g. `https://rsshub.example.com/twitter/user/{handle}`. |

Labels: NEW = first seen within 14 days (after the initial import on 2026-12-18); UPDATED = new information within 7 days.
Both are computed in the browser, so they expire on time even when nothing is redeployed.

## Contributing exhibitor info

Open an issue with the **Exhibitor info** form (linked from every exhibitor page) or edit `data/curated.json`:

```json
"028db5c64c": {
  "name": "アーセナルモケイ",
  "x": ["arsenalmokei"],
  "website": "https://example.com/",
  "desc": { "ja": "…", "en": "…" },
  "wfInfo": { "ja": "WF2027冬の新作…", "en": "New at WF2027W…" }
}
```

A dealer that sells other creators' works lists them in `artists`: `kind` is `prototype` (原型師), `consign` (委託) or
`shared` (合同卓・間借り), and `event` the show the information is from.

```json
"bc51906638": {
  "x": ["edo_lhc"],
  "artists": [
    { "name": "maeng_ii", "x": "Maeng_ii", "kind": "prototype", "works": { "ja": "…", "en": "…" }, "event": "WF2026S",
      "source": "https://x.com/Maeng_ii/status/2079527026810323071" }
  ]
}
```

## Disclaimer

Unofficial fan project, not affiliated with the Wonder Festival Executive Committee or Kaiyodo. Exhibitor images are
linked from the official Wonder Festival website. Always check [the official site](https://wonfes.jp/specialsite/) for
the latest information.
