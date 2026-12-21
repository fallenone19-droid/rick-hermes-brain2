/**
 * State screenshots of /morty-chat in a real Chrome: empty, answered, Morty down. Run: node ui-states/morty-chat-1254/take-states.mjs
 * A real Control Center on a temporary data folder, a stand-in for Morty's server, and a checking proxy that signs in and adds one
 * driver script. The driver types a question and clicks "Ask Morty" (the real button, the real public/morty-chat.js), then reports
 * what the page shows: widths, the answer as text, the button, and text contrast. Results: state-*.png and RESULTS.json here.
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
const LONG_ANSWER = ["My model runs on Michael's RTX 3090 PC. <b>not html</b>", "", "Here is a longer answer so the wrapping can be seen:", ...Array.from({ length: 14 }, (_, i) => `${i + 1}. A line of an answer that is long enough to wrap on a phone screen without any sideways scrolling at all.`), "", "averyveryverylongwordwithoutanyspaces_".repeat(6)].join("\n");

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
    var btn = document.getElementById("morty-quick-ask-send"), reply = document.getElementById("morty-quick-ask-reply"), card = reply.closest(".card").getBoundingClientRect(), r = reply.getBoundingClientRect();
    fetch("/__report", { method: "POST", body: JSON.stringify({
      state: state, innerWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
      status: document.getElementById("morty-quick-ask-status").textContent, replyHidden: reply.hidden, replyText: reply.textContent,
      replyChildElements: reply.children.length, replyInsideCard: r.left >= card.left - 0.5 && r.right <= card.right + 0.5, replyScrollsSideways: reply.scrollWidth > reply.clientWidth + 1,
      buttonDisabledDuringWait: window.__disabledDuringWait === true, buttonDisabledAfter: btn.disabled,
      tabOrder: Array.prototype.map.call(document.querySelectorAll(".morty-page a, .morty-page textarea, .morty-page button"), function (e) { return e.tagName.toLowerCase() + ":" + e.tabIndex; }),
      contrast: { heading: contrast(".morty-page h1"), lede: contrast(".morty-page .lede"), note: contrast(".morty-page .note"), label: contrast(".morty-form label"), button: contrast("#morty-quick-ask-send"), link: contrast(".morty-page a.btn"), reply: contrast("#morty-quick-ask-reply") },
    }) });
  }
  window.addEventListener("load", function () {
    if (state === "empty") return report();
    var btn = document.getElementById("morty-quick-ask-send");
    document.getElementById("morty-quick-ask-input").value = state === "answered" ? "Which machine does your model run on?" : "Are you there?";
    btn.click();
    window.__disabledDuringWait = btn.disabled;
    var t = setInterval(function () { if (!btn.disabled) { clearInterval(t); report(); } }, 40);
  });
})();`;

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "morty-states-"));
const tokenFile = path.join(dataDir, "internal-token.txt");
const mortyAsked = [];
const morty = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    mortyAsked.push(JSON.parse(raw).message);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, reply: LONG_ANSWER }));
  });
});
const mortyPort = await listen(morty);

const prep = path.join(dataDir, "_prep.mjs");
fs.writeFileSync(prep, `
  const { runMigrations, settingSet, closeDb } = await import(${JSON.stringify(pathToFileURL(path.join(CC, "lib/db.js")).href)});
  const { hashPassword } = await import(${JSON.stringify(pathToFileURL(path.join(CC, "lib/security.js")).href)});
  runMigrations(); settingSet('dashboard_password_hash', hashPassword('test-password-ok')); settingSet('session_secret', 'session_secret_test_value_32chars!!'); settingSet('setup_state', 'READY'); closeDb();`);
const rickRoot = path.join(dataDir, "rick");
fs.mkdirSync(path.join(rickRoot, ".hermes/development/supervisor"), { recursive: true });
fs.writeFileSync(path.join(rickRoot, ".hermes/development/CURRENT_CHECKPOINT.json"), JSON.stringify({ lastStage: "x", lastStatus: "PASS", safety: {} }));
const env = { ...process.env, CONTROL_CENTER_DATA_DIR: dataDir, RICK_ROOT: rickRoot, RICK_CC_HOME_SNAPSHOT: "0", RICK_CC_TEST_MODE: "1", HOST: "127.0.0.1", MORTY_INTERNAL_URL: `http://127.0.0.1:${mortyPort}/api/internal/ask`, MORTY_INTERNAL_TOKEN_FILE: tokenFile };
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
      if (u.pathname !== "/morty-chat") { res.writeHead(r.statusCode || 200, h); r.pipe(res); return; }
      let html = "";
      r.on("data", (d) => (html += d));
      r.on("end", () => { delete h["content-length"]; res.writeHead(r.statusCode || 200, h); res.end(html.replace("</body>", '<script src="/__drive.js"></script></body>')); });
    });
    up.on("error", () => res.end());
    req.pipe(up);
  });
  const proxyPort = await listen(proxy);
  for (const state of ["empty", "answered", "morty-down"]) {
    if (state === "morty-down") fs.rmSync(tokenFile, { force: true });
    else fs.writeFileSync(tokenFile, "tok_states\n");
    for (const [name, w, h] of SIZES) {
      const file = path.join(HERE, `state-${state}-${name}.png`);
      fs.rmSync(file, { force: true });
      const pagePath = `/morty-chat?__state=${state}`;
      const url = w < 500 ? `http://127.0.0.1:${proxyPort}/__frame?w=${w}&h=${h}&path=${encodeURIComponent(pagePath)}` : `http://127.0.0.1:${proxyPort}${pagePath}`;
      const before = reports.length;
      for (let attempt = 0; attempt < 3 && (!fs.existsSync(file) || reports.length === before); attempt++) {
        await runChrome(["--headless=new", "--disable-gpu", "--hide-scrollbars", "--virtual-time-budget=8000", `--window-size=${Math.max(w, 500)},${h}`, `--screenshot=${wsl(file)}`, url]);
        if (!fs.existsSync(file)) await sleep(1500);
      }
      if (!fs.existsSync(file) || reports.length === before) throw new Error(`no screenshot or no report for ${state} ${name}`);
      reports[reports.length - 1].size = name;
    }
  }
  fs.writeFileSync(path.join(HERE, "RESULTS.json"), JSON.stringify({ taken: new Date().toISOString(), questionsThatReachedMorty: mortyAsked, reports: reports.map((r) => ({ ...r, replyText: r.replyText.length > 90 ? `${r.replyText.slice(0, 90)}… (${r.replyText.length} characters)` : r.replyText })) }, null, 2) + "\n");
  const bad = [];
  for (const r of reports) {
    const tag = `${r.state} ${r.size}`;
    if (r.scrollWidth > r.innerWidth) bad.push(`${tag}: the page is ${r.scrollWidth}px wide in a ${r.innerWidth}px window (sideways scroll)`);
    if (r.state === "answered" && (r.replyHidden || !reports.find((x) => x === r).replyText.includes("<b>not html</b>") || r.replyChildElements !== 0 || !r.replyInsideCard || r.replyScrollsSideways || r.status !== "Morty answered:")) bad.push(`${tag}: the answer is not shown as wrapped text inside the card`);
    if (r.state === "morty-down" && (!/Morty is not running/.test(r.status) || !r.replyHidden)) bad.push(`${tag}: the error sentence is not shown`);
    if (r.state !== "empty" && (!r.buttonDisabledDuringWait || r.buttonDisabledAfter)) bad.push(`${tag}: the button was not off while waiting and on again after`);
    for (const [k, v] of Object.entries(r.contrast)) if (v !== null && v < 4.5) bad.push(`${tag}: ${k} text contrast is ${v} (4.5 needed)`);
  }
  console.log(bad.length ? `STATES_FAILED\n${bad.join("\n")}` : `STATES_OK ${reports.length} screenshots, ${mortyAsked.length} questions reached the stand-in Morty`);
  process.exitCode = bad.length ? 1 : 0;
} finally {
  child.kill("SIGKILL");
  proxy?.close();
  morty.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
