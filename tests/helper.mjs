// Runs index.html in a real headless Chromium over the DevTools protocol. No packages needed.
// Run with: node --test --test-concurrency=1 tests/*.test.mjs   (set CHROME_PATH if no browser is found)
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".webmanifest": "application/json" };
export const LIB = "noesis.reader.v2.library", CURRENT = "noesis.reader.v2.current", INS = "noesis.reader.v7.insights";
export const paperKey = (id) => `noesis.reader.v4.paper.${id}`;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const dir of [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright")]) {
    if (!existsSync(dir)) continue;
    for (const d of readdirSync(dir).filter((x) => /^chromium-/.test(x)).sort().reverse()) {
      for (const p of ["chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium", "chrome-linux/chrome"]) {
        const bin = join(dir, d, p);
        // A half-cleared cache keeps the launcher but loses the framework next to it.
        if (existsSync(bin) && (!bin.includes(".app/") || existsSync(join(bin, "../../Frameworks")))) return bin;
      }
    }
  }
  return ["/usr/bin/chromium", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(existsSync);
}

export async function start() {
  const bin = findChrome();
  if (!bin) throw new Error("No Chromium found; set CHROME_PATH.");
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    try {
      const body = await readFile(join(ROOT, path === "/" ? "index.html" : path));
      res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "text/html" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = mkdtempSync(join(tmpdir(), "noesis-test-"));
  // Nothing outside this machine is reachable, so no test can call a real service.
  const proc = spawn(bin, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--use-mock-keychain", "--disable-background-networking", "--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "--lang=zh-CN"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let out = "";
    proc.stderr.on("data", (d) => { out += d; const m = out.match(/ws:\/\/\S+/); if (m) resolve(m[0]); });
    proc.on("exit", () => reject(new Error(`Chromium quit: ${out.slice(0, 400)}`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => { ws.onopen = r; });
  let next = 1;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data), w = waiting.get(d.id);
    if (!w) return;
    waiting.delete(d.id);
    d.error ? w.reject(new Error(d.error.message)) : w.resolve(d.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    waiting.set(next, { resolve, reject });
    ws.send(JSON.stringify({ id: next++, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  // One profile per test; tabs opened from it share localStorage like real tabs.
  async function profileWith(seed = {}, size = [1280, 900]) {
    const { browserContextId } = await send("Target.createBrowserContext");
    async function tab(path = "/index.html") {
      const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      await send("Emulation.setDeviceMetricsOverride", { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false }, sessionId);
      const run = async (fn, ...args) => {
        const expression = typeof fn === "string" ? fn : `(${fn})(...${JSON.stringify(args)})`;
        const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      const go = async (p) => {
        await send("Page.navigate", { url: origin + p }, sessionId);
        for (let k = 0; k < 200; k++) {
          await new Promise((r) => setTimeout(r, 25));
          if (await run(`location.pathname + location.search === ${JSON.stringify(p)} && document.readyState === "complete"`).catch(() => false)) return;
        }
        throw new Error(`${p} did not load`);
      };
      if (path) await go(path);
      return { run, go, reload: () => go("/index.html"), close: () => send("Target.closeTarget", { targetId }) };
    }
    const seeder = await tab("/manifest.webmanifest");
    await seeder.run((s) => { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v))); }, seed);
    return { tab, read: (key) => seeder.run((k) => JSON.parse(localStorage.getItem(k)), key), readRaw: (key) => seeder.run((k) => localStorage.getItem(k), key), dispose: () => send("Target.disposeBrowserContext", { browserContextId }) };
  }
  async function stop() {
    const gone = proc.exitCode == null ? new Promise((r) => proc.once("exit", r)) : null;
    send("Browser.close").catch(() => {});   // the socket may close before it answers
    const force = setTimeout(() => proc.kill("SIGKILL"), 5000);
    await gone; clearTimeout(force);
    ws.close(); server.closeAllConnections(); server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  return { profileWith, stop };
}

// A library of papers without a PDF, so nothing is downloaded.
export const papers = (...ids) => ids.map((id) => ({ id, source: "url", title: `Paper ${id}`, meta: "", link: "", plate: { author: id.toUpperCase(), year: "2020" }, addedAt: "2026-01-01T00:00:00.000Z" }));
export const note = (id, text, extra = {}) => ({ id, kind: "note", page: 1, rects: [], y: 0, quote: "", text, created: "2026-01-01T00:00:00.000Z", ...extra });
export const until = async (check, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = await check(); if (v) return v; if (Date.now() > end) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 25)); } };
