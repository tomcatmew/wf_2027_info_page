// WF2027 Navi – X harvester, injected into a logged-in https://x.com tab by the browser automation tool.
//
// It never calls X's APIs itself: it drives X's own web app (search box suggestions, in-app search
// navigation + scrolling) and captures the responses X's app receives. Results are posted to a local
// receiver window (scripts/x-browser/receiver.mjs) that writes them to disk.
//
// Usage (from the automation tool, in the x.com tab):
//   1. run this file's contents
//   2. click the orange "Open WF2027 data receiver" button (needs a real click for the popup)
//   3. window.__wf.runPlan()            // reads plan.json from the receiver and runs it (resumes an interrupted run)
//   4. poll JSON.stringify(window.__wf.status) until status.done
//
// It reads slowly (plan.gapMs between two result pages) and stops for good once it has read plan.budget pages
// (scripts/lib/pace.ts), at a human check, or when X refuses a search: status.ended says which. The next visit goes on
// with what is left.
//
// Keep the tab in the foreground: X only issues suggestion requests and loads more results while visible.
// In a background tab it still runs: it takes the first page of each search and records the search as cut
// short (searches.jsonl), so x-process.ts does not count it as a full history search.
(() => {
  const ALLOWED = 'TomCat_Chan'; // the only account this harvester may run on
  const ORIGIN = 'http://127.0.0.1:8787';
  window.__wf = window.__wf || {};
  const W = window.__wf;
  // Timers run in a worker: Chrome fires a background tab's own timers at most once a minute.
  if (!W.timer) {
    try {
      const src = 'onmessage = (e) => setTimeout(() => postMessage(e.data.id), e.data.ms);';
      W.timer = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      W.timerCbs = {};
      W.timerSeq = 0;
      W.timer.onmessage = (e) => { const cb = W.timerCbs[e.data]; delete W.timerCbs[e.data]; if (cb) cb(); };
    } catch (e) { W.timer = null; }
  }
  W.after = (ms, fn) => {
    if (!W.timer) return setTimeout(fn, ms);
    const id = ++W.timerSeq;
    W.timerCbs[id] = fn;
    W.timer.postMessage({ id, ms });
    return id;
  };
  W.sleep = (ms) => new Promise((r) => W.after(ms, r));
  W.inbox = W.inbox || [];
  W.rate = W.rate || {};
  W.acks = W.acks || {};
  W.got = W.got || {};
  W.waiters = W.waiters || [];
  W.status = W.status || { done: false };

  // The active account's handle. In a window narrower than about 1265px X shows only the avatar, so the
  // button has no text; the avatar's data-testid ("UserAvatar-Container-<handle>") still names the account.
  W.account = () => {
    const el = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
    if (!el) return null;
    const m = el.innerText.match(/@([A-Za-z0-9_]{1,15})/);
    if (m) return m[1];
    const av = el.querySelector('[data-testid^="UserAvatar-Container-"]');
    const h = av && av.getAttribute('data-testid').slice('UserAvatar-Container-'.length);
    return /^[A-Za-z0-9_]{1,15}$/.test(h || '') ? h : null;
  };
  // Ends the visit: nothing more is asked of X.
  W.end = (why) => { W.status.ended = W.status.ended || why; W.status.running = false; };
  W.guard = () => {
    if (location.pathname.startsWith('/account/access')) { W.end('human check'); return false; }
    const a = W.account();
    if (a && a !== ALLOWED) {
      W.status.stopped = 'wrong account: ' + a;
      W.status.running = false;
      return false;
    }
    return true;
  };

  // ---- capture X's own responses ----
  if (!W.respHooked) {
    const opOf = (url) => {
      try {
        const u = new URL(url, location.origin);
        if (!u.pathname.includes('/i/api/')) return null;
        return u.pathname.includes('/graphql/') ? u.pathname.split('/graphql/')[1].split('/')[1] : u.pathname.replace('/i/api/', '');
      } catch (e) {
        return null;
      }
    };
    const keep = new Set(['SearchTimeline', '1.1/search/typeahead.json']);
    const push = (op, url, status, hget, text) => {
      W.rate[op] = { remaining: hget('x-rate-limit-remaining'), limit: hget('x-rate-limit-limit'), reset: hget('x-rate-limit-reset'), status };
      if (!keep.has(op)) return;
      let json = null, vars = null, q = null;
      try { json = JSON.parse(text); } catch (e) {}
      try { const u = new URL(url, location.origin); vars = JSON.parse(u.searchParams.get('variables')); q = u.searchParams.get('q'); } catch (e) {}
      W.inbox.push({ op, status, vars, q, json, at: Date.now() });
      if (W.inbox.length > 200) W.inbox.splice(0, W.inbox.length - 200);
    };
    const O = XMLHttpRequest.prototype;
    const oOpen = O.open, oSend = O.send;
    O.open = function (m, url) { this.__wfu = url; return oOpen.apply(this, arguments); };
    O.send = function () {
      const x = this, url = x.__wfu, op = url && opOf(url);
      if (op) x.addEventListener('load', () => { try { push(op, url, x.status, (h) => x.getResponseHeader(h), x.responseText); } catch (e) {} });
      return oSend.apply(this, arguments);
    };
    const oFetch = window.fetch;
    window.fetch = async function (input, init) {
      const res = await oFetch.apply(this, arguments);
      try {
        const url = typeof input === 'string' ? input : input.url;
        const op = opOf(url);
        if (op) res.clone().text().then((t) => push(op, url, res.status, (h) => res.headers.get(h), t)).catch(() => {});
      } catch (e) {}
      return res;
    };
    window.addEventListener('message', (e) => {
      if (e.origin !== ORIGIN || !e.data) return;
      if (e.data.ack) W.acks[e.data.ack] = e.data.ok;
      if (e.data.got) W.got[e.data.got] = e.data.data;
    });
    W.respHooked = true;
  }
  // Resolve waiters as soon as a matching response arrives (no polling: works in background tabs too).
  if (W.inbox.push === Array.prototype.push) {
    W.inbox.push = function (...items) {
      const r = Array.prototype.push.apply(this, items);
      for (const it of items) for (const w of W.waiters.slice()) if (w.pred(it)) { W.waiters.splice(W.waiters.indexOf(w), 1); w.resolve(it); }
      return r;
    };
  }
  W.waitEvent = (pred, ms) => new Promise((resolve) => {
    const hit = W.inbox.find(pred);
    if (hit) return resolve(hit);
    const w = { pred, resolve };
    W.waiters.push(w);
    W.after(ms, () => { const i = W.waiters.indexOf(w); if (i >= 0) { W.waiters.splice(i, 1); resolve(null); } });
  });
  W.waitFor = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await W.sleep(150); } return null; };

  // ---- local receiver window ----
  // Re-attach to an already open receiver window (opening a new one needs the button click below).
  if (!W.recv || W.recv.closed) {
    try { W.recv = window.open('', 'wfrecv'); } catch (e) {}
    try { if (W.recv && W.recv.location.href === 'about:blank') { W.recv.close(); W.recv = null; } } catch (e) { /* cross-origin: it is the receiver */ }
  }
  W.send = (name, data, append) => W.recv && !W.recv.closed && W.recv.postMessage({ name, data, append: !!append }, ORIGIN);
  W.get = async (file) => {
    W.got[file] = undefined;
    W.recv.postMessage({ get: file }, ORIGIN);
    for (let i = 0; i < 60 && W.got[file] === undefined; i++) await W.sleep(200);
    return W.got[file];
  };
  if (!document.getElementById('wf-recv-btn')) {
    const b = document.createElement('button');
    b.id = 'wf-recv-btn';
    b.textContent = 'Open WF2027 data receiver';
    b.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:999999;padding:14px 22px;font:bold 16px system-ui;background:#f97316;color:#fff;border:0;border-radius:12px;box-shadow:0 4px 20px rgba(0,0,0,.3);cursor:pointer';
    b.onclick = () => {
      W.recv = window.open(ORIGIN + '/receiver.html', 'wfrecv', 'width=520,height=420');
      b.textContent = W.recv ? 'Receiver opened ✓' : 'Popup blocked';
      if (W.recv) setTimeout(() => b.remove(), 1500);
    };
    document.body.appendChild(b);
  }

  // ---- page helpers ----
  W.go = (path) => { history.pushState({}, '', path); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); };
  W.typeIn = async (text) => {
    const input = document.querySelector('input[data-testid="SearchBox_Search_Input"]');
    if (!input) return false;
    input.focus();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    set.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  W.readTypeaheadDom = () => {
    const lb = document.querySelector('[role="listbox"]');
    if (!lb) return [];
    return [...lb.querySelectorAll('[data-testid="TypeaheadUser"]')].map((el) => {
      const t = el.innerText.replace(/\s+/g, ' ').trim();
      const m = t.match(/^(.*)\s@([A-Za-z0-9_]{1,15})$/) || t.match(/^(.*?)\s*@([A-Za-z0-9_]{1,15})\b/);
      const img = el.querySelector('img');
      return m ? { h: m[2], n: m[1].trim(), id: null, v: false, img: img ? img.src.replace('_normal', '_200x200').split('?')[0] : undefined } : null;
    }).filter(Boolean);
  };
  W.userOf = (ur) => {
    const r = ur && (ur.result || ur);
    if (!r) return null;
    const c = r.core || {}, l = r.legacy || {};
    return { id: r.rest_id, handle: c.screen_name || l.screen_name, name: c.name || l.name, bio: l.description || (r.profile_bio && r.profile_bio.description) || '', avatar: ((r.avatar && r.avatar.image_url) || l.profile_image_url_https || '').replace('_normal', '_200x200'), followers: l.followers_count };
  };
  W.tweetOf = (tr) => {
    let t = tr && (tr.result || tr);
    if (!t) return null;
    if (t.__typename === 'TweetWithVisibilityResults') t = t.tweet;
    if (!t || !t.legacy) return null;
    const L = t.legacy, u = W.userOf(t.core && t.core.user_results);
    let text = (t.note_tweet && t.note_tweet.note_tweet_results && t.note_tweet.note_tweet_results.result && t.note_tweet.note_tweet_results.result.text) || L.full_text || '';
    const ms = (L.extended_entities && L.extended_entities.media) || [];
    for (const m of ms) text = text.replace(m.url, '');
    for (const x of (L.entities && L.entities.urls) || []) text = text.replace(x.url, x.expanded_url);
    const q = t.quoted_status_result ? W.tweetOf(t.quoted_status_result) : null;
    return { id: t.rest_id, user: u, text: text.trim(), createdAt: L.created_at, media: ms.map((m) => ({ type: m.type, url: (m.media_url_https || '').split('?')[0], w: m.original_info && m.original_info.width, h: m.original_info && m.original_info.height })), rt: !!L.retweeted_status_result, reply: L.in_reply_to_screen_name || null, sensitive: !!L.possibly_sensitive, likes: L.favorite_count, rts: L.retweet_count, views: t.views && t.views.count, quoted: q ? { id: q.id, handle: q.user && q.user.handle, text: q.text.slice(0, 300), media: q.media } : undefined };
  };
  W.parseTimeline = (json) => {
    const out = { tweets: [], users: [], bottom: null };
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (typeof o.entryId === 'string' && o.entryId.startsWith('cursor-bottom')) out.bottom = (o.content && o.content.value) || out.bottom;
      if (o.cursorType === 'Bottom' && o.value) out.bottom = o.value;
      if (o.tweet_results) { const t = W.tweetOf(o.tweet_results); if (t) out.tweets.push(t); return; }
      if (o.user_results && o.itemType === 'TimelineUser') { const u = W.userOf(o.user_results); if (u) out.users.push(u); return; }
      for (const k in o) walk(o[k]);
    };
    walk(json);
    return out;
  };

  // ---- jobs ----
  W.runTypeahead = async (list, st) => {
    let batch = [];
    const flush = () => { if (batch.length) { W.send('typeahead', batch, true); batch = []; } };
    for (let i = st.taDone || 0; i < list.length && st.running; i++) {
      if (!W.guard()) break;
      const d = list[i];
      // Hidden tab: X delays its suggestion requests, so the list on screen may still belong to the previous name.
      if (document.visibilityState === 'hidden') {
        st.taSkipped = (st.taSkipped || 0) + 1;
        batch.push({ id: d.id, q: d.q, ok: false, users: [] });
        st.taDone = i + 1;
        continue;
      }
      let users = null, ok = false;
      for (let a = 0; a < 2 && users === null && st.running; a++) {
        W.inbox.length = 0;
        const p = W.waitEvent((x) => x.op.includes('typeahead') && (x.q || '').trim() === d.q.trim(), 6000);
        if (!(await W.typeIn(d.q))) { await W.sleep(2000); continue; }
        const resp = await Promise.race([p, W.sleep(2800).then(() => null)]);
        if (resp && resp.status === 200) {
          users = ((resp.json && resp.json.users) || []).map((u) => ({ h: u.screen_name, n: u.name, id: u.id_str, v: !!(u.verified || u.is_blue_verified || u.ext_is_blue_verified), img: (u.profile_image_url_https || '').replace('_normal', '_200x200') }));
          ok = true;
        } else if (resp && resp.status !== 200 && st.budget) {
          W.end('X answered a lookup with ' + resp.status);
        } else if (resp && resp.status !== 200) {
          st.pauses = (st.pauses || 0) + 1; flush(); await W.sleep(180000);
        } else {
          const input = document.querySelector('input[data-testid="SearchBox_Search_Input"]');
          if (input && input.value === d.q) { users = W.readTypeaheadDom(); ok = true; }
        }
      }
      if (st.ended) break;
      batch.push({ id: d.id, q: d.q, ok, users: (users || []).slice(0, 8) });
      st.taDone = i + 1;
      if (batch.length >= 25) flush();
      await W.sleep(2000);
    }
    flush();
  };
  W.rlWait = async (st) => {
    const rl = W.rate['SearchTimeline'];
    if (rl && rl.remaining !== null && +rl.remaining <= 2 && rl.reset) {
      const ms = +rl.reset * 1000 - Date.now() + 5000;
      if (ms > 0) { st.waitingUntil = Date.now() + ms; await W.sleep(ms); st.waitingUntil = null; }
    }
  };
  // Waits until the next result page may be asked for.
  W.pace = async (st) => {
    const ms = (W.nextPageAt || 0) - Date.now();
    if (ms > 0) await W.sleep(ms);
    W.nextPageAt = Date.now() + (st.gapMs || 2000);
  };
  // `until`: posts before this time have been read by an earlier visit (0: none have). Only searches for recent posts
  // have it, and they also end at a short page: in 400 of them nothing ever came after one. An empty first page does not
  // count, X sometimes sends one before the results. History searches (no `until`) do have short pages in the middle.
  W.harvest = async (query, maxPages, tag, st, until) => {
    const seen = new Set();
    let pages = 0, last = 0, empty = 0, retries = 0, stalled = false, complete = false;
    const open = () => { W.inbox.length = 0; W.go('/search?q=' + encodeURIComponent(query) + '&src=typed_query&f=live'); };
    await W.rlWait(st);
    await W.pace(st);
    if (!W.guard()) return { query, stopped: true };
    open();
    const want = (x) => x.op === 'SearchTimeline' && !x.used && x.vars && x.vars.rawQuery === query;
    while (pages < maxPages && st.running) {
      let resp = await W.waitEvent(want, 15000);
      // No answer because the page turned into a human check: leave it alone.
      if (!resp && !W.guard()) { stalled = true; break; }
      for (let k = 0; !resp && k < 3 && document.visibilityState !== 'hidden'; k++) {
        window.scrollBy(0, -400); await W.sleep(300);
        window.scrollTo(0, document.body.scrollHeight);
        resp = await W.waitEvent(want, 8000);
      }
      // No answer: the first page never came, or more results could not load in a hidden tab.
      if (!resp) { if (!pages || document.visibilityState === 'hidden') stalled = true; break; }
      resp.used = true;
      // A small visit never needs to push: when X refuses a search, it ends.
      if (resp.status !== 200 && (st.budget || resp.status !== 429)) {
        stalled = true;
        if (st.budget || resp.status === 401 || resp.status === 403) W.end('X answered a search with ' + resp.status);
        break;
      }
      if (resp.status === 429) {
        // Rate limited: wait for the window to reset, then reload the same search (X does not retry after an error).
        st.r429 = (st.r429 || 0) + 1;
        if (++retries > 4) { stalled = true; break; }
        const rl = W.rate['SearchTimeline'];
        const until = rl && rl.reset ? +rl.reset * 1000 + 30000 : 0;
        const ms = Math.max(until - Date.now(), 180000);
        st.waitingUntil = Date.now() + ms; await W.sleep(ms); st.waitingUntil = null;
        open();
        continue;
      }
      const p = W.parseTimeline(resp.json);
      const fresh = p.tweets.filter((t) => !seen.has(t.id));
      fresh.forEach((t) => seen.add(t.id));
      if (fresh.length) W.send('search', { tag, query, page: pages, tweets: fresh }, true);
      pages++; st.pages = (st.pages || 0) + 1; st.tweets = (st.tweets || 0) + fresh.length;
      last = fresh.length;
      empty = last ? 0 : empty + 1;
      if (until !== undefined) {
        const oldest = Math.min(...p.tweets.map((t) => Date.parse(t.createdAt)).filter((t) => t > 0));
        complete = p.tweets.length > 0 && (p.tweets.length < 15 || oldest < until);
      }
      if (complete || empty >= 2 || !p.bottom || pages >= maxPages) break;
      // A hidden tab does not load more results on scroll: keep the first page and note the search as cut short.
      if (document.visibilityState === 'hidden') { stalled = true; break; }
      await W.rlWait(st);
      await W.pace(st);
      if (!W.guard()) { stalled = true; break; }
      window.scrollTo(0, document.body.scrollHeight);
    }
    if (stalled) st.stalled = (st.stalled || 0) + 1;
    // Stopped by the page limit with posts still coming (a page holds about 20): older posts were not read.
    const more = !complete && pages >= maxPages && last >= 10;
    if (more) st.full = (st.full || 0) + 1;
    W.send('searches', { query, tag, pages, tweets: seen.size, stalled, more, at: Date.now() }, true);
    return { query, pages, tweets: seen.size, stalled, more };
  };

  /** Run plan.json (served by the receiver): { budget?, gapMs?, typeahead: [{id,q}], searches: [[query, maxPages, tag, until?]] }.
   *  status.json is saved after every search, so after a page reload (or Chrome putting the tab to sleep)
   *  runPlan() resumes an unfinished run where it stopped; runPlan(n) starts at search n, runPlan(0) from the top. */
  W.runPlan = async (from) => {
    if (W.status.running) return 'already running';
    // Start only when the page positively shows the allowed account (guard() alone lets an unknown one through).
    if (W.account() !== ALLOWED) { W.status = { done: true, stopped: 'account is not @' + ALLOWED + ': ' + W.account() }; return W.status.stopped; }
    const plan = await W.get('plan.json');
    if (!plan) { W.status = { done: true, error: 'no plan.json from receiver' }; return W.status.error; }
    let read = 0; // pages this visit had read before a page reload
    if (from === undefined) {
      const prev = await W.get('status.json');
      from = prev && !prev.done && prev.searchDone > 0 ? prev.searchDone : 0;
      if (from) read = prev.pages || 0;
    }
    const typeahead = from > 0 ? [] : plan.typeahead || [];
    const searches = plan.searches || [];
    const st = (W.status = { running: true, done: false, startedAt: Date.now(), account: W.account(), taTotal: typeahead.length, taDone: 0, searchTotal: searches.length, searchDone: from, pages: read, tweets: 0, budget: plan.budget, gapMs: plan.gapMs });
    (async () => {
      try {
        if (!W.guard()) return;
        await W.runTypeahead(typeahead, st);
        for (const [q, max, tag, until] of searches.slice(from)) {
          if (st.budget && st.pages >= st.budget) { W.end('page budget used'); break; }
          if (!st.running || !W.guard()) break;
          st.current = q.slice(0, 80);
          try { await W.harvest(q, max, tag, st, until); } catch (e) { st.lastError = String(e); }
          if (st.ended || st.stopped) break;
          st.searchDone++;
          W.send('status', st);
        }
      } finally {
        st.running = false; st.done = true; st.doneAt = Date.now();
        W.send('status', st);
      }
    })();
    return 'started';
  };
  W.ready = true;
  return { ready: true, account: W.account(), receiver: !!(W.recv && !W.recv.closed) };
})();
