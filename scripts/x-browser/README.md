# X (Twitter) scan — browser harvester

Exhibitors announce what they will sell at Wonder Festival (items, photos, prices, quantities, licensed
titles) on X. X cannot be read from GitHub Actions without a paid API key, so this scan runs **on your PC,
in your Chrome, logged in to the dedicated X account `@TomCat_Chan`** (never the main account). The
harvester refuses to run under any other account.

How it works:

1. `scripts/x-plan.ts` writes `x-raw/<date>/plan.json`:
   - search-box suggestion lookups for exhibitors that have no confirmed X account yet (finds e.g. `EnteiRyu → @BadZrlwt`),
   - searches for the event hashtags (`#WF2027W`, `#ワンフェス2027冬`, …),
   - searches for posts about artists sold at a dealer's table (委託, 合同卓, 間借り, 「〇〇さんの卓で」, 「〇〇から発売」…),
   - `(from:a OR from:b …) (ワンフェス OR 頒布 OR 新作 OR 円 …) since:` searches covering every known exhibitor account and
     the artists at their tables, 16 accounts to a search. A new account is first searched for everything since October
     (its history: `backfilled` in `data/x-accounts.json`, or `data/x-backfill.json`), after that for the last three
     days. Accounts listed in `data/x-redo.json` get their history searched once more, in that order, after the new
     ones. All this takes about 200 pages a night; the rest waits for the next night,
   - searches of their own for accounts that fill the ones they share (`data/x-busy.json`): magazines, makers, and
     accounts named like "…@次はWF", because X matches the keywords against display names too and returns every post
     they make. A search for a single account also returns its reposts, so these leave them out.
2. `scripts/x-browser/receiver.mjs` serves the plan and writes results to disk (x.com's CSP blocks direct
   connections to localhost, so the page talks to a small popup window on `127.0.0.1:8787`).
3. `scripts/x-browser/harvester.js` is injected into an x.com tab. It does not call X's API itself — it
   drives X's own web app (search box, in-app search navigation, scrolling) and captures the responses,
   pacing itself under X's search limit (50 searches / 15 min). Keep the tab in the foreground: in a
   background tab X loads only the first page of each search, so the harvester keeps that page, notes the
   search as cut short in `searches.jsonl` and skips the suggestion lookups (the list on screen could still
   belong to the previous name). After a reload, `runPlan()` resumes from `status.json`.
4. `scripts/x-process.ts` matches accounts to exhibitors (name/handle scoring, WF booth tags in display
   names, post evidence) and collects each exhibitor's posts that may be about WF2027 → `data/x-accounts.json`,
   `data/x-posts.json`, `data/x-updates.json` (UPDATED labels). An account is "confirmed" (high) by an exact
   or distinctive name match or by a WF post that names the exhibitor; otherwise it is a suggestion (medium),
   shown on the site as "@handle?" only when something ties it to the figure scene (Japanese or WF-marked
   display name, or posts found by the keyword searches). A short name that is only part of the exhibitor's
   name ("28" in "モンスターメーカー 28") is not a match. Accounts whose history search was cut short are
   searched again the next night, and so are those in a shared history search that stopped at its page limit
   with posts still coming (`more` in `searches.jsonl`). The accounts that filled it go into `data/x-busy.json`
   and are searched alone for the next 14 days. Finished accounts leave `data/x-redo.json`. It also reads the posts for artists sold at an exhibitor's table (the exhibitor
   naming a partner, 「@a さんとの合同卓」 or 「原型: @a」, or an artist naming the table they sell at, 「@host さんの卓で」)
   → `data/x-artists.json`, and keeps those artists' WF posts with the exhibitor's. Posts that reply to another
   account are not kept; a reply to one's own post (a thread) is.
5. `scripts/x-extract.ts prep|merge` hands every new post to an AI checker (Claude), which decides whether it is about
   the exhibitor at WF2027 Winter (`wf`; the rules are in `nightly-task.md`, step 9 a), lists the items with price and
   quantity and writes a one-line "what they sell" summary → `data/x-items.json`, `data/x-sells.json`. The keyword
   filter of step 4 lets much else through (exhibitions, other shows, shop news): `merge` takes rejected posts and
   their update-history entries out again, and x-process.ts never collects them a second time. Until a post is
   judged, the site shows it only if it names Wonder Festival (`scripts/lib/relevance.ts`).
   It also hands over the artist finds not checked yet (`artists.json`): the checker confirms or rejects each one
   from its post (`artists-result.json`), and `merge` stores the verdicts in `data/x-artists.json`. Rejected finds
   are hidden on the site.
6. `npm run data` + commit + push → Vercel redeploys.

## Run it manually

```bash
npx tsx scripts/x-plan.ts --daily          # prints the run dir, e.g. x-raw/2026-12-19 (-2 for a second run that day)
node scripts/x-browser/receiver.mjs x-raw/2026-12-19
# in Chrome (x.com, logged in as @TomCat_Chan): run harvester.js, click the orange button,
# then window.__wf.runPlan() and wait until window.__wf.status.done
npx tsx scripts/x-process.ts x-raw/2026-12-19
npx tsx scripts/x-extract.ts prep x-raw/2026-12-19/extract   # then extract, then:
npx tsx scripts/x-extract.ts merge x-raw/2026-12-19/extract
npm run data && git add data && git commit -m "data: X scan" && git push
```

The Claude scheduled task (`wf2027-x-scan`, every 12 hours, about 03:10 and 15:10 JST) performs exactly these steps.
Its prompt pulls from GitHub and then follows `nightly-task.md`, so edit that file to change what a
run does. It needs the Mac awake, Chrome open with the Claude extension, and
`@TomCat_Chan` logged in on x.com.
