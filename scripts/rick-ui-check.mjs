#!/usr/bin/env node
/**
 * UI check for a PR: real screenshots of the LIVE page (a real Control Center server on a temp data folder with realistic
 * seeded chats) at 1920x1080, 1366x768 and phone width, put next to the approved mockup, so the Inspector (and Michael) can compare.
 *
 *   node scripts/rick-ui-check.mjs --pr 776 --mockup "<path to the approved mockup png>" [--path /chat] [--out <folder>] [--seed chat] [--repo <checkout>] [--height <px>] [--extra-path /second/page] [--extra-label detail]
 *
 * --height <px>: a taller window for the desktop shots (same widths), for a panel that sits below the fold of a long page such
 * as Health; the file names keep the standard size labels so the Inspector finds them.
 *
 * --extra-path <path> [--extra-label <label>]: also screenshot a second page (e.g. a detail view with no mockup of its own) at
 * all three sizes, written as shot-<label>-WxH.png (label defaults to "detail") into the same --out folder. No mockup/compare
 * is made for it; it's judged only for clipping/legibility/leaked internals, not mockup match. {{jobId}} works in either path.
 *
 * Output (default RickVault/02 Current State/Claude Handoff/ui-checks/<pr>/): shot-1920x1080.png, shot-1366x768.png,
 * shot-390x844.png, mockup.png, compare.png (mockup left, 1920 shot right), CHECK.md. Nothing here touches the live Control Center:
 * its own data folder, its own port, a throwaway password. Uses Windows Chrome (headless) through WSL's localhost.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SELF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, dflt = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
// --repo <folder>: check another checkout (a PR's worktree) with this script.
const ROOT = path.resolve(arg("repo", SELF_ROOT));
const CC = path.join(ROOT, "control-center");
const pr = arg("pr", "local");
const mockup = arg("mockup");
let pagePath = arg("path", "/chat");
let extraPath = arg("extra-path", "");
const extraLabel = arg("extra-label", "detail");
const seed = arg("seed", "chat");
// A check without its mockup proves nothing: stop at once instead of starting a server and reporting success.
if (!mockup || !fs.existsSync(mockup)) {
  console.error(`UI_CHECK_FAILED: the approved mockup was not found (--mockup ${mockup || "missing"}); a UI check needs it`);
  process.exit(2);
}
const CHROME = process.env.RICK_CHROME || "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe";
const outDir = arg("out", `/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Claude Handoff/ui-checks/${pr}`);
const SIZES = [
  ["1920x1080", 1920, 1080],
  ["1366x768", 1366, 768],
  ["390x844", 390, 844],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Run Chrome without blocking this process (the proxy below lives in it). */
function runChrome(args, timeoutMs = 90_000) {
  return new Promise((resolve) => {
    const c = spawn(CHROME, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    const t = setTimeout(() => c.kill("SIGKILL"), timeoutMs);
    c.on("exit", () => {
      clearTimeout(t);
      resolve(out);
    });
  });
}
const wsl = (p) => spawnSync("wslpath", ["-w", p], { encoding: "utf8" }).stdout.trim();

function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function waitHealth(base) {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${base}/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(150);
  }
  throw new Error("the Control Center did not start");
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ui-check-"));
const rickRoot = path.join(dataDir, "rick");
fs.mkdirSync(path.join(rickRoot, ".hermes/development/supervisor"), { recursive: true });
fs.writeFileSync(path.join(rickRoot, ".hermes/development/CURRENT_CHECKPOINT.json"), JSON.stringify({ lastStage: "x", lastStatus: "PASS", safety: {} }));

// 1) password + setup, then the seed (chats shaped like Michael's real ones)
const prep = `
  import { pathToFileURL } from 'node:url';
  import nodeFs from 'node:fs';
  process.env.CONTROL_CENTER_DATA_DIR = ${JSON.stringify(dataDir)};
  const root = ${JSON.stringify(CC)};
  const { runMigrations, settingSet, getDbInternal, closeDb } = await import(pathToFileURL(root + '/lib/db.js').href);
  const { hashPassword } = await import(pathToFileURL(root + '/lib/security.js').href);
  runMigrations();
  settingSet('dashboard_password_hash', hashPassword('test-password-ok'));
  settingSet('session_secret', 'session_secret_test_value_32chars!!');
  settingSet('setup_state', 'READY');
  const seedFile = ${JSON.stringify(path.join(SELF_ROOT, "scripts", "ui-check-seeds", `${seed}.mjs`))};
  try { const m = await import(pathToFileURL(seedFile).href); await m.default({ root, pathToFileURL }); } catch (e) { console.error('seed failed: ' + (e && e.message)); process.exitCode = 3; }
  // Best-effort: if the seed created any chat_jobs rows, drop the first one's id so --path can reference it via {{jobId}}.
  try {
    const row = getDbInternal().prepare('SELECT job_id FROM chat_jobs ORDER BY created_at ASC LIMIT 1').get();
    if (row) nodeFs.writeFileSync(${JSON.stringify(path.join(dataDir, "_first_job_id.txt"))}, row.job_id);
  } catch {}
  closeDb();
`;
const prepFile = path.join(dataDir, "_prep.mjs");
fs.writeFileSync(prepFile, prep);
const pre = spawnSync(process.execPath, [prepFile], { cwd: ROOT, env: { ...process.env, CONTROL_CENTER_DATA_DIR: dataDir }, encoding: "utf8" });
if (pre.status !== 0) {
  console.error(pre.stderr || pre.stdout);
  process.exit(2);
}
// --path (and --extra-path) can reference "{{jobId}}", filled in with the first chat_jobs row the seed created.
function resolveJobId(p) {
  if (!p.includes("{{jobId}}")) return p;
  const idFile = path.join(dataDir, "_first_job_id.txt");
  if (!fs.existsSync(idFile)) {
    console.error("UI_CHECK_FAILED: a --path used {{jobId}} but the seed did not create any job");
    process.exit(2);
  }
  return p.replace("{{jobId}}", fs.readFileSync(idFile, "utf8").trim());
}
pagePath = resolveJobId(pagePath);
if (extraPath) extraPath = resolveJobId(extraPath);

const port = await freePort();
const child = spawn(process.execPath, ["--no-warnings", "server.js"], {
  cwd: CC,
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", CONTROL_CENTER_DATA_DIR: dataDir, RICK_ROOT: rickRoot, RICK_CC_HOME_SNAPSHOT: "0", RICK_CC_TEST_MODE: "1" },
  stdio: ["ignore", "ignore", "pipe"],
});
let proxy;
try {
  const base = `http://127.0.0.1:${port}`;
  await waitHealth(base);
  // 2) sign in once; a tiny proxy adds the session cookie to every request so a plain browser sees the signed-in page
  const login = await fetch(`${base}/login`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "password=test-password-ok" });
  const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("sign-in failed");
  const proxyPort = await freePort();
  proxy = http.createServer((req, res) => {
    // Chrome will not make a window narrower than 500px, so the phone shot shows the page in a 390px frame (its own, real 390px viewport).
    if ((req.url || "").startsWith("/__frame")) {
      const q = new URL(req.url, "http://x").searchParams;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><body style="margin:0;background:#0b1118"><iframe src="${q.get("path")}" width="${q.get("w")}" height="${q.get("h")}" style="border:0;display:block"></iframe></body>`);
      return;
    }
    const up = http.request({ host: "127.0.0.1", port, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${port}`, cookie } }, (r) => {
      const headers = { ...r.headers };
      delete headers["x-frame-options"]; // this checking proxy only: lets the phone-width frame show the page
      res.writeHead(r.statusCode || 200, headers);
      r.pipe(res);
    });
    up.on("error", () => res.end());
    req.pipe(up);
  });
  await new Promise((r) => proxy.listen(proxyPort, "127.0.0.1", r));

  fs.mkdirSync(outDir, { recursive: true });
  // prefix "" for the main --path; a non-empty prefix (e.g. "detail-") for an optional --extra-path, written into
  // the same folder as its own shot-<prefix><WxH>.png files so the Inspector can open a second page's evidence too.
  async function shootPage(forPath, prefix) {
    const url = `http://127.0.0.1:${proxyPort}${forPath}`;
    const out = [];
    for (const [name, w, h] of SIZES) {
      const file = path.join(outDir, `shot-${prefix}${name}.png`);
      fs.rmSync(file, { force: true });
      // Chrome sometimes exits without a file (a leftover process holding its profile): try again, up to three times.
      let log = "";
      // --height makes every shot taller (the phone frame too), so a panel below the fold of a long page is in the picture.
      const winH = Number(arg("height", 0)) > h ? Number(arg("height", 0)) : h;
      const shotUrl = w < 500 ? `http://127.0.0.1:${proxyPort}/__frame?w=${w}&h=${winH}&path=${encodeURIComponent(forPath)}` : url;
      const winW = Math.max(w, 500);
      for (let attempt = 0; attempt < 3 && !fs.existsSync(file); attempt++) {
        log = await runChrome(["--headless=new", "--disable-gpu", "--hide-scrollbars", "--virtual-time-budget=6000", `--window-size=${winW},${winH}`, `--screenshot=${wsl(file)}`, shotUrl]); // --virtual-time-budget: a page that fills itself from a fetch (the Right Now panel) is finished before the picture;
        if (!fs.existsSync(file)) await sleep(1500);
      }
      if (!fs.existsSync(file)) throw new Error(`no screenshot for ${prefix}${name}: ${log}`.slice(0, 600));
      out.push({ name, file, w, h });
    }
    return out;
  }
  const shots = await shootPage(pagePath, "");
  const extraShots = extraPath ? await shootPage(extraPath, `${extraLabel}-`) : null;
  // 3) side by side with the approved mockup
  // A check without its mockup proves nothing: stop instead of reporting success.
  if (!mockup || !fs.existsSync(mockup)) throw new Error(`the approved mockup was not found (--mockup ${mockup || "missing"}); a UI check needs it`);
  const mock = path.join(outDir, "mockup.png");
  fs.copyFileSync(mockup, mock);
  const html = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#111;color:#eee;font:14px sans-serif">
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px;width:2400px">
    <div><h3 style="margin:4px">Approved mockup</h3><img src="file:///${wsl(mock).replace(/\\/g, "/")}" style="width:100%"></div>
    <div><h3 style="margin:4px">Live page at 1920x1080 (PR ${pr})</h3><img src="file:///${wsl(shots[0].file).replace(/\\/g, "/")}" style="width:100%"></div>
  </div></body>`;
  const cmp = path.join(outDir, "compare.html");
  fs.writeFileSync(cmp, html);
  await runChrome(["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=2420,1130", "--allow-file-access-from-files", `--screenshot=${wsl(path.join(outDir, "compare.png"))}`, `file:///${wsl(cmp).replace(/\\/g, "/")}`], 60_000);
  fs.rmSync(cmp, { force: true });
  // The patch these screenshots were taken from (what the branch adds on top of origin/main): the Inspector checks it is the PR's current patch.
  let patchId = "";
  try {
    const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
    const base = spawnSync("git", ["merge-base", "origin/main", head], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
    const diff = spawnSync("git", ["diff", base, head], { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).stdout;
    patchId = spawnSync("git", ["patch-id", "--stable"], { cwd: ROOT, input: diff, encoding: "utf8" }).stdout.split(/\s+/)[0] || "";
  } catch {
    patchId = "";
  }
  if (!patchId) throw new Error("could not work out this checkout's patch id (is origin/main fetched?); the check is not written without it");
  const extraNote = extraShots
    ? `\n\nAlso attached, page ${extraPath} (no separate approved mockup for this page — judge only for clipping/legibility/leaked internals, not mockup match):\n- shot-${extraLabel}-1920x1080.png, shot-${extraLabel}-1366x768.png, shot-${extraLabel}-390x844.png\n`
    : "";
  fs.writeFileSync(path.join(outDir, "CHECK.md"), `# UI check, PR ${pr}\n\nPATCH_ID: ${patchId}\n\nTaken ${new Date().toISOString()} from a real Control Center on a temp data folder (seed: ${seed}), page ${pagePath}.\n\n- shot-1920x1080.png, shot-1366x768.png: the live page; shot-390x844.png: the page in a real 390px-wide frame (the image is 500px wide because Chrome cannot make a narrower window)\n- mockup.png: the approved mockup\n- compare.png: mockup (left) and the 1920x1080 shot (right)${extraNote}\n\nThe Inspector compares these; a UI PR that does not match its mockup does not pass.\n`);
  console.log(`UI_CHECK_OK ${outDir}`);
} finally {
  child.kill("SIGTERM");
  proxy?.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
