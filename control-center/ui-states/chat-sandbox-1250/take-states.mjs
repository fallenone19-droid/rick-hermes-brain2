/**
 * State screenshots of the Sandbox button on /chat in a real Chrome. Run: node ui-states/chat-sandbox-1250/take-states.mjs
 * A real Control Center on a temporary data folder, a real sandbox over a stand-in home folder, and a checking proxy that signs in
 * and adds one driver script. The driver clicks the real button (the real public/chat-sandbox.js) and reports what the page shows.
 * States: off (as the page loads), on (after one click), holding (on, and the sandbox holds two changed files),
 * kept (after "Keep changes" and a yes). Results: state-*.png and RESULTS.json here.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CC = path.join(HERE, "..", "..");
const CHROME = process.env.RICK_CHROME || "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe";
const SIZES = [["1920x1080", 1920, 1080], ["1366x768", 1366, 768], ["390x844", 390, 844]];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wsl = (p) => spawnSync("wslpath", ["-w", p], { encoding: "utf8" }).stdout.trim();
const listen = (server) => new Promise((r) => server.listen(0, "127.0.0.1", () => r(server.address().port)));
function runChrome(args) {
  return new Promise((resolve) => {
    const c = spawn(CHROME, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    const t = setTimeout(() => c.kill("SIGKILL"), 90_000);
    c.on("exit", () => (clearTimeout(t), resolve(out)));
  });
}

// The driver, served by the proxy as a file (the page policy allows no inline script).
const DRIVER = `(function () {
  var q = new URLSearchParams(location.search), state = q.get("__state");
  function rgb(s) { var m = /rgba?\\(([^)]+)\\)/.exec(s); if (!m) return null; var p = m[1].split(",").map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
  function lum(c) { return [c.r, c.g, c.b].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (s, v, i) { return s + v * [0.2126, 0.7152, 0.0722][i]; }, 0); }
  function solidBehind(el) { for (var e = el; e; e = e.parentElement) { var c = rgb(getComputedStyle(e).backgroundColor); if (c && c.a >= 0.99) return c; } return { r: 0, g: 0, b: 0, a: 1 }; }
  function contrast(sel) { var el = document.querySelector(sel); if (!el) return null; var f = rgb(getComputedStyle(el).color), b = solidBehind(el); var a = lum(f), c = lum(b); return Math.round(((Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05)) * 100) / 100; }
  function report() {
    var btn = document.getElementById("chat-sandbox-btn"), strip = document.getElementById("chat-sandbox-strip"), keep = document.getElementById("chat-sandbox-keep"), drop = document.getElementById("chat-sandbox-drop");
    document.getElementById("rick-chat-form").scrollIntoView(false); // on a phone the chat box is below the first screen
    var actions = btn.closest(".chat-composer-actions").getBoundingClientRect(), b = btn.getBoundingClientRect();
    var visible = b.top >= 0 && b.bottom <= window.innerHeight;
    fetch("/__report", { method: "POST", body: JSON.stringify({
      state: state, innerWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
      buttonText: btn.textContent, pressed: btn.getAttribute("aria-pressed"), buttonDisabled: btn.disabled, buttonOnScreen: visible, buttonInsideRow: b.left >= actions.left - 0.5 && b.right <= actions.right + 0.5,
      stripHidden: strip.hidden, stripShown: getComputedStyle(strip).display !== "none", stripText: document.getElementById("chat-sandbox-text").textContent,
      keepHidden: keep.hidden, dropHidden: drop.hidden, stripChildElements: document.getElementById("chat-sandbox-text").children.length,
      tabOrder: Array.prototype.map.call(document.querySelectorAll("#rick-chat-form textarea, #rick-chat-form button"), function (e) { return (e.id || e.tagName.toLowerCase()) + ":" + e.tabIndex + (e.hidden ? ":hidden" : ""); }),
      contrast: { button: contrast("#chat-sandbox-btn"), strip: strip.hidden ? null : contrast("#chat-sandbox-text"), keep: keep.hidden ? null : contrast("#chat-sandbox-keep"), send: contrast("#chat-send-btn") }
    }) });
  }
  window.confirm = function () { return true; };
  window.addEventListener("load", function () {
    try { localStorage.removeItem("chat-sandbox-on"); } catch (e) {}
    var btn = document.getElementById("chat-sandbox-btn");
    if (btn.getAttribute("aria-pressed") === "true") btn.click();
    var want = state === "holding" || state === "kept" ? 2 : 0, tries = 0;
    var t = setInterval(function () {
      tries += 1;
      var keep = document.getElementById("chat-sandbox-keep");
      if (want && keep.hidden && tries < 100) return; // wait for the first answer from the server
      clearInterval(t);
      if (state === "off") return report();
      btn.click();
      if (state !== "kept") return report();
      keep.click();
      var t2 = setInterval(function () { if (/Copied/.test(document.getElementById("chat-sandbox-text").textContent) || (tries += 1) > 300) { clearInterval(t2); report(); } }, 40);
    }, 40);
  });
})();`;

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "morty-states-"));
const home = path.join(dataDir, "home");
fs.mkdirSync(path.join(home, "app"), { recursive: true });
fs.writeFileSync(path.join(home, "app", "page.txt"), "real page\n");
const sandboxEnv = { CHAT_SANDBOX_HOME: home, CHAT_SANDBOX_DIR: path.join(dataDir, "sandbox") };
const { discardSandbox, executeToolInSandbox, sandboxConfig } = await import(pathToFileURL(path.join(CC, "lib/chat-sandbox.js")).href);
const sandbox = sandboxConfig(sandboxEnv);

const prep = path.join(dataDir, "_prep.mjs");
fs.writeFileSync(prep, `
  const { runMigrations, settingSet, closeDb } = await import(${JSON.stringify(pathToFileURL(path.join(CC, "lib/db.js")).href)});
  const { hashPassword } = await import(${JSON.stringify(pathToFileURL(path.join(CC, "lib/security.js")).href)});
  runMigrations(); settingSet('dashboard_password_hash', hashPassword('test-password-ok')); settingSet('session_secret', 'session_secret_test_value_32chars!!'); settingSet('setup_state', 'READY'); closeDb();`);
const rickRoot = path.join(dataDir, "rick");
fs.mkdirSync(path.join(rickRoot, ".hermes/development/supervisor"), { recursive: true });
fs.writeFileSync(path.join(rickRoot, ".hermes/development/CURRENT_CHECKPOINT.json"), JSON.stringify({ lastStage: "x", lastStatus: "PASS", safety: {} }));
const env = { ...process.env, ...sandboxEnv, RICK_MORTY_SHARED_DIR: path.join(dataDir, "shared"), CONTROL_CENTER_DATA_DIR: dataDir, RICK_ROOT: rickRoot, RICK_CC_HOME_SNAPSHOT: "0", RICK_CC_TEST_MODE: "1", HOST: "127.0.0.1" };
if (spawnSync(process.execPath, [prep], { env, encoding: "utf8" }).status !== 0) throw new Error("setup failed");
const probe = http.createServer();
const port = await listen(probe);
await new Promise((r) => probe.close(r));
const child = spawn(process.execPath, ["--no-warnings", "server.js"], { cwd: CC, env: { ...env, PORT: String(port) }, stdio: "ignore" });
const reports = [];
let proxy;
try {
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${base}/health`)).ok) break; } catch { /* not up yet */ } await sleep(150); }
  const login = await fetch(`${base}/login`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "password=test-password-ok" });
  const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("sign-in failed");
  proxy = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/__frame") { // Chrome will not make a window narrower than 500px: the phone shot is the page in a real 390px frame
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><body style="margin:0;background:#0b1118"><iframe src="${u.searchParams.get("path")}" width="${u.searchParams.get("w")}" height="${u.searchParams.get("h")}" style="border:0;display:block"></iframe></body>`);
      return;
    }
    if (u.pathname === "/__drive.js") { res.writeHead(200, { "Content-Type": "application/javascript" }); res.end(DRIVER); return; }
    if (u.pathname === "/__report") { let raw = ""; req.on("data", (d) => (raw += d)); req.on("end", () => { reports.push(JSON.parse(raw)); res.end("ok"); }); return; }
    const headers = { ...req.headers, host: `127.0.0.1:${port}`, cookie };
    delete headers["accept-encoding"];
    const up = http.request({ host: "127.0.0.1", port, path: req.url, method: req.method, headers }, (r) => {
      const h = { ...r.headers };
      delete h["x-frame-options"]; // this checking proxy only
      if (u.pathname !== "/chat") { res.writeHead(r.statusCode || 200, h); r.pipe(res); return; }
      let html = "";
      r.on("data", (d) => (html += d));
      r.on("end", () => { delete h["content-length"]; res.writeHead(r.statusCode || 200, h); res.end(html.replace("</body>", '<script src="/__drive.js"></script></body>')); });
    });
    up.on("error", () => res.end());
    req.pipe(up);
  });
  const proxyPort = await listen(proxy);
  for (const state of ["off", "on", "holding", "kept"]) {
    for (const [name, w, h] of SIZES) {
      const file = path.join(HERE, `state-${state}-${name}.png`);
      fs.rmSync(file, { force: true });
      discardSandbox(sandbox);
      fs.writeFileSync(path.join(home, "app", "page.txt"), "real page\n");
      fs.rmSync(path.join(home, "app", "new.txt"), { force: true });
      if (state === "holding" || state === "kept") {
        await executeToolInSandbox("write_file", { path: path.join(home, "app", "page.txt"), content: "sandbox page\n" }, { config: sandbox });
        await executeToolInSandbox("write_file", { path: path.join(home, "app", "new.txt"), content: "new\n" }, { config: sandbox });
      }
      const pagePath = `/chat?__state=${state}`;
      const url = w < 500 ? `http://127.0.0.1:${proxyPort}/__frame?w=${w}&h=${h}&path=${encodeURIComponent(pagePath)}` : `http://127.0.0.1:${proxyPort}${pagePath}`;
      const before = reports.length;
      for (let attempt = 0; attempt < 3 && (!fs.existsSync(file) || reports.length === before); attempt++) {
        await runChrome(["--headless=new", "--disable-gpu", "--hide-scrollbars", "--virtual-time-budget=8000", `--window-size=${Math.max(w, 500)},${h}`, `--screenshot=${wsl(file)}`, url]);
        if (!fs.existsSync(file)) await sleep(1500);
      }
      if (!fs.existsSync(file) || reports.length === before) throw new Error(`no screenshot or no report for ${state} ${name}`);
      reports[reports.length - 1].size = name;
      reports[reports.length - 1].realPage = fs.readFileSync(path.join(home, "app", "page.txt"), "utf8").trim();
    }
  }
  fs.writeFileSync(path.join(HERE, "RESULTS.json"), JSON.stringify({ taken: new Date().toISOString(), reports }, null, 1));
  const bad = [];
  const want = {
    off: { buttonText: "Sandbox: off", pressed: "false", stripShown: false, keepHidden: true, realPage: "real page" },
    on: { buttonText: "Sandbox: on", pressed: "true", stripShown: true, stripText: "Sandbox is on. Nothing Rick does changes the real PC.", keepHidden: true, realPage: "real page" },
    holding: { buttonText: "Sandbox: on", pressed: "true", stripShown: true, stripText: "Sandbox is on. Nothing Rick does changes the real PC. The sandbox holds 2 changed files.", keepHidden: false, dropHidden: false, realPage: "real page" },
    kept: { stripShown: true, stripText: "Sandbox is on. Nothing Rick does changes the real PC. Copied 2 changes onto the real PC.", keepHidden: true, realPage: "sandbox page" },
  };
  for (const r of reports) {
    const tag = `${r.state} ${r.size}`;
    if (r.scrollWidth > r.innerWidth) bad.push(`${tag}: the page is ${r.scrollWidth}px wide in a ${r.innerWidth}px window (sideways scroll)`);
    for (const [k, v] of Object.entries(want[r.state])) if (r[k] !== v) bad.push(`${tag}: ${k} is ${JSON.stringify(r[k])}, expected ${JSON.stringify(v)}`);
    if (!r.buttonOnScreen || !r.buttonInsideRow || r.stripChildElements !== 0) bad.push(`${tag}: the button is off screen or outside its row, or the status text holds markup`);
    for (const [k, v] of Object.entries(r.contrast)) if (v !== null && v < 4.5) bad.push(`${tag}: ${k} text contrast is ${v} (4.5 needed)`);
  }
  console.log(bad.length ? `STATES_FAILED\n${bad.join("\n")}` : `STATES_OK ${reports.length} screenshots`);
  process.exitCode = bad.length ? 1 : 0;
} finally {
  child.kill("SIGKILL");
  proxy?.close();
  discardSandbox(sandbox);
  fs.rmSync(dataDir, { recursive: true, force: true });
}
