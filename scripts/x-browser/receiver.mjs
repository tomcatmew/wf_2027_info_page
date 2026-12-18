// Local receiver for the X harvester (scripts/x-browser/harvester.js).
// The x.com tab cannot connect to localhost directly (its CSP forbids it), so it opens this page as a
// popup and sends data with window.postMessage; the page forwards it here and we write it to disk.
//
//   node scripts/x-browser/receiver.mjs <run-dir>
// Serves <run-dir>/*.json (e.g. plan.json) to the harvester and writes its output into <run-dir>.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? "x-raw/manual");
fs.mkdirSync(dir, { recursive: true });
const PORT = Number(process.env.WF_RECEIVER_PORT ?? 8787);

const page = `<!doctype html><meta charset="utf-8"><title>WF2027 Navi – data receiver (keep open)</title>
<body style="font:14px system-ui;padding:20px;background:#111;color:#eee">
<h2>WF2027 Navi – X data receiver</h2><p>Keep this window open while the harvest runs. You can minimise it.</p><pre id="log"></pre>
<script>
const log = (m) => { const el = document.getElementById('log'); el.textContent = (new Date().toLocaleTimeString() + ' ' + m + '\\n' + el.textContent).slice(0, 20000); };
window.addEventListener('message', async (e) => {
  if (e.origin !== 'https://x.com' || !e.data) return;
  if (e.data.get) {
    const r = await fetch('/' + e.data.get);
    const data = r.ok ? await r.json() : null;
    e.source && e.source.postMessage({ got: e.data.get, data }, 'https://x.com');
    log('served ' + e.data.get);
    return;
  }
  if (!e.data.name) return;
  try {
    const r = await fetch('/save?name=' + encodeURIComponent(e.data.name) + (e.data.append ? '&append=1' : ''), { method: 'POST', body: JSON.stringify(e.data.data) });
    log('saved ' + e.data.name + ' (' + r.status + ')');
    e.source && e.source.postMessage({ ack: e.data.name, ok: r.ok }, 'https://x.com');
  } catch (err) { log('error ' + err); }
});
log('ready');
</script>`;

http
  .createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    if (req.method === "GET" && u.pathname === "/receiver.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(page);
    }
    if (req.method === "GET" && /^\/[a-z0-9_-]+\.json$/i.test(u.pathname)) {
      const file = path.join(dir, u.pathname.slice(1));
      if (fs.existsSync(file)) {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(fs.readFileSync(file));
      }
      res.writeHead(404);
      return res.end();
    }
    if (req.method === "POST" && u.pathname === "/save") {
      const name = (u.searchParams.get("name") || "data").replace(/[^a-zA-Z0-9_.-]/g, "_");
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const file = path.join(dir, name + (u.searchParams.get("append") ? ".jsonl" : ".json"));
        if (u.searchParams.get("append")) fs.appendFileSync(file, body + "\n");
        else fs.writeFileSync(file, body);
        console.log(new Date().toISOString(), "saved", name, body.length);
        res.writeHead(200);
        res.end("ok");
      });
      return;
    }
    res.writeHead(404);
    res.end();
  })
  .listen(PORT, "127.0.0.1", () => console.log(`receiver on http://127.0.0.1:${PORT}/receiver.html → ${dir}`));
