Nightly X scan for the WF2027 Winter Navi site (repo `~/Documents/wf2027-info-page` on the Mac, live at https://wf2027infopage.vercel.app).
Goal: refresh exhibitors' X accounts and their WF2027 sale posts (items, photos, prices, quantities), then deploy.

RULES
- Use ONLY the X account @TomCat_Chan in the user's Chrome (Claude in Chrome tools). Never use @tomcatmew or any other account. If the active X account is not TomCat_Chan, stop and report.
- Do not post, like, follow, reply or change anything on X. Read-only browsing.
- Keep the x.com tab in the foreground while the harvester runs.
- Use only the Chrome on this Mac. Claude in Chrome can also be connected to another computer's Chrome (the old Windows PC's), and the receiver listens on this Mac's 127.0.0.1:8787, which a browser elsewhere cannot reach. If no Chrome on this Mac is connected, stop and report.

STEPS
1. In a shell in the project folder: `git pull --rebase --autostash`, then `npm install --no-audit --no-fund` if package.json changed.
2. `npx tsx scripts/x-plan.ts --daily` → prints the run directory (x-raw/<date>). Remember it as RUN.
3. Start the receiver in the background: `node scripts/x-browser/receiver.mjs RUN` (port 8787).
4. Claude in Chrome: load the tools (list_connected_browsers, select_browser, tabs_context_mcp, navigate, computer, javascript_tool, find, tabs_close_mcp in one ToolSearch). Call list_connected_browsers and, unless the browser in use is already this Mac's, select_browser the one on this Mac (macOS, onThisComputer). Open https://x.com/home in a new tab.
   Check the account with javascript_tool: `(() => { const b = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]'); const av = b && b.querySelector('[data-testid^="UserAvatar-Container-"]'); return (b ? b.innerText : '') + ' @' + (av ? av.getAttribute('data-testid').slice(21) : ''); })()` must contain `@TomCat_Chan`. If not, stop. (In a window narrower than about 1265px X shows only the avatar, so the button has no text; the avatar's data-testid still names the account.)
5. Read scripts/x-browser/harvester.js and run its full contents with javascript_tool in that tab.
   An orange button "Open WF2027 data receiver" appears at the top centre: take a screenshot and click it (a real click is needed for the popup).
   Then run `await window.__wf.runPlan()` (returns "started").
6. Every ~3 minutes run `JSON.stringify(window.__wf.status)` until `done` is true (allow up to 3 hours; X limits searches to 50 per 15 minutes, the harvester waits by itself). If the page reloads, or Chrome puts the tab to sleep (the tools report a 0x0 page or the tab leaves the group), open https://x.com/home in a new tab, check the account and repeat step 5: `runPlan()` resumes where the interrupted run stopped (it reads RUN/status.json; already-saved results stay on disk).
7. Close the x.com tab and the receiver window; stop the receiver process.
8. `npx tsx scripts/x-process.ts RUN`
9. Extraction: `npx tsx scripts/x-extract.ts prep RUN/extract 1`. Read RUN/extract/chunk-0.json. For every post of kind "sale" or "license" with `extracted: false`, list the items it announces for Wonder Festival 2027 Winter: `{ "name", "price"?, "qty"?, "note"? }` (name in the post's language; price like "¥8,000"; qty like "20個" / "限定10"), plus a one-sentence summary in Japanese and English. For each exhibitor, write a one-sentence "what they sell at WF2027" summary (ja + en) from all its posts. Only use facts in the posts; skip posts that are not about items. Write RUN/extract/result-0.json as `{ "items": { "<postId>": { "items": [...], "summary": { "ja", "en" } } }, "sells": { "<exhibitorId>": { "ja", "en" } } }`, then `npx tsx scripts/x-extract.ts merge RUN/extract`.
10. `npx tsx scripts/build-data.ts`, then `git add data` and commit "data: X scan <date>" and `git push` (pull --rebase first if the push is rejected). Vercel deploys automatically.
11. Reply with one line: accounts matched, new posts, exhibitors with sale info.
