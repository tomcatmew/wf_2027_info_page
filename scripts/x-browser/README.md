# X (Twitter) scan — browser harvester

Exhibitors announce what they will sell at Wonder Festival (items, photos, prices, quantities, licensed
titles) on X. X cannot be read from GitHub Actions without a paid API key, so this scan runs **on your PC,
in your Chrome, logged in to the dedicated X account `@TomCat_Chan`** (never the main account). The
harvester refuses to run under any other account.

How it works:

1. `scripts/x-plan.ts` writes `x-raw/<date>/plan.json`:
   - search-box suggestion lookups for exhibitors that have no confirmed X account yet (finds e.g. `EnteiRyu → @BadZrlwt`),
   - searches for the event hashtags (`#WF2027W`, `#ワンフェス2027冬`, …),
   - batched `(from:a OR from:b …) (ワンフェス OR 頒布 OR 新作 OR 円 …) since:` searches covering every known exhibitor account.
2. `scripts/x-browser/receiver.mjs` serves the plan and writes results to disk (x.com's CSP blocks direct
   connections to localhost, so the page talks to a small popup window on `127.0.0.1:8787`).
3. `scripts/x-browser/harvester.js` is injected into an x.com tab. It does not call X's API itself — it
   drives X's own web app (search box, in-app search navigation, scrolling) and captures the responses,
   pacing itself under X's search limit (50 searches / 15 min). Keep the tab in the foreground.
4. `scripts/x-process.ts` matches accounts to exhibitors (name/handle scoring, WF booth tags in display
   names, post evidence) and keeps each exhibitor's WF2027 posts → `data/x-accounts.json`,
   `data/x-posts.json`, `data/x-updates.json` (UPDATED labels).
5. `scripts/x-extract.ts prep|merge` hands sale posts to an AI extractor (Claude) that lists the items with
   price and quantity and writes a one-line "what they sell" summary → `data/x-items.json`, `data/x-sells.json`.
6. `npm run data` + commit + push → Vercel redeploys.

## Run it manually

```bash
npx tsx scripts/x-plan.ts --daily          # prints the run dir, e.g. x-raw/2026-12-19
node scripts/x-browser/receiver.mjs x-raw/2026-12-19
# in Chrome (x.com, logged in as @TomCat_Chan): run harvester.js, click the orange button,
# then window.__wf.runPlan() and wait until window.__wf.status.done
npx tsx scripts/x-process.ts x-raw/2026-12-19
npx tsx scripts/x-extract.ts prep x-raw/2026-12-19/extract   # then extract, then:
npx tsx scripts/x-extract.ts merge x-raw/2026-12-19/extract
npm run data && git add data && git commit -m "data: X scan" && git push
```

The nightly Claude scheduled task (`wf2027-x-scan`, 04:30 local time) performs exactly these steps.
