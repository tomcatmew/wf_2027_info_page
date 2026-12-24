# WF2027 Winter Navi — guide for Claude

Unofficial bilingual (日本語 / English) guide to every exhibitor at Wonder Festival 2027 [Winter] (Feb 13–14, 2027, Makuhari Messe).

- Live site: https://wf2027infopage.vercel.app. Vercel redeploys on every push to `main`.
- Repository: https://github.com/tomcatmew/wf_2027_info_page (branch `main`).
- Next.js 16, React 19, Tailwind v4, TypeScript. Read AGENTS.md: this Next.js differs from older versions. Data scripts run with `npx tsx`.
- README.md describes the features and data sources; scripts/x-browser/README.md describes the X harvest.

## Moved to this Mac on 2026-12-21

The project, its nightly X scan task and Claude's notes were packed on the old Windows PC (`J:\140.wf2027_info_page`, commit `d0b219e`).

- `handover/MAC-SETUP.md` is the setup checklist. While it has unticked steps, offer to continue it, and tick each step once it is done.
- In the first session, save the notes in `handover/memory/` into your memory: they hold the background and the user's decisions.
- `handover/nightly-x-scan/` has the nightly task's prompt and settings, and how to create it on this Mac.

## How the data flows

- `data/*.json` is committed and is the source of truth. `scripts/build-data.ts` merges it into `public/data/exhibitors.json` (gitignored). It runs before `npm run dev` and `npm run build`, or on its own with `npm run data`.
- Official info (dealer list PDF, booth numbers and images from January 2027, news) and exhibitor websites: the GitHub Actions workflow `nightly-scan.yml` runs at 03:00 JST on GitHub and commits `data/` itself. Nothing runs locally for it.
- X (Twitter) info: the local scheduled task `wf2027-x-scan` (every 4 hours, around 03:10, 07:10, 11:10, 15:10, 19:10 and 23:10 JST) drives x.com in Chrome through Claude in Chrome and writes `data/x-*.json`. It also reads posts for artists sold at a dealer's table (委託・合同卓・原型) and judges each find (`data/x-artists.json`). Its instructions are `scripts/x-browser/nightly-task.md`: the task's own prompt only pulls and then follows that file, so change the scan there.
- The X scan reads little on purpose, because X answered long runs with a human check: at most 30 result pages a visit and about 180 a day, each post once, the longest waiting first. After a check it leaves X alone for 24 hours (`x-plan.ts` prints SKIP). The limits are in `scripts/lib/pace.ts`, what was read when in `data/x-scan.json` (kept by the scan). Don't raise the limits or add runs without the user's OK, and never make the scan imitate a person to get past X's checks.
- Human and research info: `data/curated.json`, keyed by exhibitor id.

## Rules

- Automate X only as **@TomCat_Chan** in Chrome. Check `[data-testid="SideNav_AccountSwitcher_Button"]` first and stop on any other account. Never use the user's main account (named in `handover/memory/x-account-rule.md`). Stay read-only and within the limits of `scripts/lib/pace.ts`; searches made by hand count too. Never call X's API yourself: let x.com's own app make the requests and capture the responses, as `scripts/x-browser/harvester.js` does.
- Commit and push only when the user asks. The nightly task commits only `data/`.
- After data edits, run `npx tsx scripts/build-data.ts` and compare `public/data/exhibitors.json` before and after: only the intended exhibitors may change. After code edits, run `npm run typecheck` and `npx eslint <files>`, and check pages in the dev server (`.claude/launch.json`: "wf2027-dev", port 3000).
- Edit the data JSON files with node: `JSON.stringify(obj, null, 2) + "\n"` reproduces them exactly.

## Dealer corrections

The user forwards emails sent through the 「情報を提供・修正する」 link on each exhibitor page (exhibitor, ID, X account, website, items, notes).

- Confirmed info goes into `data/curated.json`: `x` (handles without @), `website`, `wfInfo` {ja, en}, `sources`, `confidence: "high"`.
- A wrong scanner match in `data/x-accounts.json`: if you know the right account's X display name and avatar, replace the entry with the right handle and `source: "manual"` (the X scan never overwrites manual entries). Otherwise delete the entry and put the right handle in curated `x`.
- Name-only X matches show as 要確認 / "Needs confirmation". Handles read by OCR from the official images show an "OCR" badge; OCR misreads of a verified handle are hidden (`misreadOf` in scripts/build-data.ts).
- Circles with several creators: curated `members: [{ name, x?, role }]` adds a Members section. Member accounts count as the exhibitor's own for the X scan (`xHandlesOf` in scripts/lib/store.ts), so don't repeat them in `x`.
- Artists sold at a dealer's table go into curated `artists: [{ name, x?, kind, works?: {ja, en}, event?, source? }]`. `kind` is "prototype" (原型師 whose works the dealer sells), "consign" (委託) or "shared" (合同卓, or 間借り by a creator who shares the booth). They show in the 原型師・委託・合同卓 section with their X accounts, and their WF posts appear among the dealer's posts, tagged with the artist's name. `event` is the show the information is from (e.g. WF2026S for a past lineup) and `source` the post that says so. Never put an artist's account in `x` or `members`.
- The X scan finds such artists itself (scripts/lib/artists.ts → `data/x-artists.json`), and the nightly task judges each find from its post. Curated `artists` override finds for the same handle; to hide a wrong find, set its `judged` to "no".
- Only posts about the exhibitor at WF2027 Winter belong on the site, in its posts and in its update history alike. The nightly task judges every new post by the rules in step 9 a) of `scripts/x-browser/nightly-task.md` and stores the verdict as `wf` in `data/x-items.json` (scripts/lib/relevance.ts). To hide a post the user reports, set its `wf` to false: the site drops the post and its history entry, and the next scan takes them out of the data. To bring one back, set `wf` to true and run `npx tsx scripts/x-process.ts x-raw/<run that found it>`. If the same kind of mistake can recur, change the rules too.
- Hand-added handles get a one-time history search (everything since October) in one of the next X visits, tracked in `data/x-backfill.json`. To repeat it for an account, add its handle in lowercase to `data/x-redo.json`: the scan works through that list after the new accounts and takes finished ones off.
- The X scan maintains `data/x-busy.json` itself: accounts that fill the searches they share are searched alone.
