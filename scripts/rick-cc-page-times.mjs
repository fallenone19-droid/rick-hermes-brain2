#!/usr/bin/env node
/**
 * How long each main Command Center page takes, and which files it reads on the way. Starts a real Control Center on a temp
 * data folder (its own port, a throwaway password), signed in, reading the real Hermes folder and the real checkout like the
 * live one does; nothing live is touched. Every synchronous file read of the server is traced (scripts/lib/fs-trace.cjs), so a
 * slow page comes with the files behind it.
 *
 *   node scripts/rick-cc-page-times.mjs [--max-ms 2000] [--pages /,/health,...] [--rick-root <checkout>] [--json <file>] [--repo <checkout>] [--no-snapshot]
 *
 * Like the live server, the home snapshot runs in the background (pages do not wait for it); --no-snapshot makes every page
 * read its sources itself, which shows the shell's own cost.
 *
 * Prints one line per page (two passes: first and second click) and the slowest reads; exits 1 when a page's second pass is
 * over --max-ms (the nightly check), 2 when the server did not start.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SELF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, dflt = "") => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : dflt; };
const ROOT = path.resolve(arg("repo", SELF_ROOT));
const CC = path.join(ROOT, "control-center");
const MAX_MS = Number(arg("max-ms", 2000));
/** The pages in the sidebar (control-center/lib/nav.js), the ones Michael clicks between. */
export const MAIN_PAGES = ["/", "/system", "/multi-ai", "/controller", "/roadmap", "/workers", "/permanent-ai-team", "/tasks/command", "/tasks", "/projects", "/chat", "/studio", "/approvals", "/human-gate-policy", "/event-stream", "/activity", "/reports", "/income", "/health", "/runtime-sync", "/settings", "/night-shift", "/system/sync", "/logs", "/evidence", "/budget"];
const pages = arg("pages") ? arg("pages").split(",") : MAIN_PAGES;
const LIVE_ROOT = "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain";
const rickRootArg = arg("rick-root", fs.existsSync(LIVE_ROOT) ? LIVE_ROOT : "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}
async function waitUp(base) {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/login`); if (r.status < 500) return; } catch { /* not yet */ }
    await sleep(150);
  }
  throw new Error("the Control Center did not start");
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-page-times-"));
const rickRoot = rickRootArg || path.join(dataDir, "rick");
if (!rickRootArg) {
  fs.mkdirSync(path.join(rickRoot, ".hermes/development/supervisor"), { recursive: true });
  fs.writeFileSync(path.join(rickRoot, ".hermes/development/CURRENT_CHECKPOINT.json"), JSON.stringify({ lastStage: "x", lastStatus: "PASS", safety: {} }));
}
const prep = `
  import { pathToFileURL } from 'node:url';
  process.env.CONTROL_CENTER_DATA_DIR = ${JSON.stringify(dataDir)};
  const root = ${JSON.stringify(CC)};
  const { runMigrations, settingSet, closeDb } = await import(pathToFileURL(root + '/lib/db.js').href);
  const { hashPassword } = await import(pathToFileURL(root + '/lib/security.js').href);
  runMigrations();
  settingSet('dashboard_password_hash', hashPassword('test-password-ok'));
  settingSet('session_secret', 'session_secret_test_value_32chars!!');
  settingSet('setup_state', 'READY');
  closeDb();
`;
const prepFile = path.join(dataDir, "_prep.mjs");
fs.writeFileSync(prepFile, prep);
const pre = spawnSync(process.execPath, [prepFile], { cwd: ROOT, env: { ...process.env, CONTROL_CENTER_DATA_DIR: dataDir }, encoding: "utf8" });
if (pre.status !== 0) { console.error(pre.stderr || pre.stdout); process.exit(2); }

const trace = path.join(dataDir, "fs-trace.jsonl");
const port = await freePort();
const child = spawn(process.execPath, ["--no-warnings", "server.js"], {
  cwd: CC,
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", CONTROL_CENTER_DATA_DIR: dataDir, RICK_ROOT: rickRoot, RICK_CC_HOME_SNAPSHOT: process.argv.includes("--no-snapshot") ? "0" : "1", RICK_CC_TEST_MODE: "1", NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} --require ${path.join(ROOT, "scripts", "lib", "fs-trace.cjs")}`.trim(), RICK_FS_TRACE: trace },
  stdio: ["ignore", "ignore", "pipe"],
});
let errTail = "";
child.stderr.on("data", (d) => { errTail = (errTail + d).slice(-2000); });
const results = [];
try {
  const base = `http://127.0.0.1:${port}`;
  await waitUp(base);
  const login = await fetch(`${base}/login`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "password=test-password-ok" });
  const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("sign-in failed");
  const readTrace = () => (fs.existsSync(trace) ? fs.readFileSync(trace, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  for (const p of pages) {
    const passes = [];
    for (let pass = 0; pass < 2; pass++) {
      const before = readTrace().length;
      const t0 = Date.now();
      const r = await fetch(`${base}${p}`, { headers: { cookie }, redirect: "manual" });
      const body = await r.text();
      const ms = Date.now() - t0;
      const reads = readTrace().slice(before);
      const byFile = new Map();
      for (const e of reads) {
        const k = e.path;
        const v = byFile.get(k) || { path: k, n: 0, ms: 0, bytes: 0 };
        v.n += 1; v.ms += e.ms; v.bytes += Math.max(0, e.bytes);
        byFile.set(k, v);
      }
      const top = [...byFile.values()].sort((a, b) => b.ms - a.ms).slice(0, 5);
      // The same reads grouped by folder: a page that reads a whole folder shows up as one line with its count.
      const byDir = new Map();
      for (const e of reads) {
        const k = e.op === "readdirSync" ? `${e.path} (listing)` : path.dirname(e.path);
        const v = byDir.get(k) || { dir: k, n: 0, ms: 0, bytes: 0 };
        v.n += 1; v.ms += e.ms; v.bytes += Math.max(0, e.bytes);
        byDir.set(k, v);
      }
      const dirs = [...byDir.values()].sort((a, b) => b.ms - a.ms).slice(0, 6);
      passes.push({ ms, status: r.status, bytes: Buffer.byteLength(body), reads: reads.length, readMs: Number(reads.reduce((a, e) => a + e.ms, 0).toFixed(0)), readBytes: reads.reduce((a, e) => a + Math.max(0, e.bytes), 0), top, dirs });
    }
    results.push({ page: p, first: passes[0], second: passes[1] });
  }
} catch (e) {
  console.error(`PAGE_TIMES_ERROR ${e.message} ${errTail.slice(-400)}`);
  child.kill("SIGKILL");
  process.exit(2);
}
child.kill("SIGKILL");

const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
let slow = 0;
for (const r of results) {
  const s = r.second;
  if (s.ms > MAX_MS) slow += 1;
  console.log(`${s.ms > MAX_MS ? "SLOW" : "ok  "} ${r.page.padEnd(20)} first ${String(r.first.ms).padStart(5)} ms, second ${String(s.ms).padStart(5)} ms, status ${s.status}, page ${mb(s.bytes)}, ${s.reads} file reads (${s.readMs} ms, ${mb(s.readBytes)})`);
  for (const t of s.top.filter((t) => t.ms >= 20 || t.bytes >= 262144)) console.log(`       ${t.ms.toFixed(0).padStart(5)} ms  ${mb(t.bytes).padStart(8)}  ${t.n}x  ${t.path.replace(/^\/mnt\/c\/Users\/falle\//, "~/")}`);
  for (const d of s.dirs.filter((d) => d.n >= 20 || d.ms >= 100)) console.log(`       folder ${d.n}x ${d.ms.toFixed(0)} ms ${mb(d.bytes)}  ${d.dir.replace(/^\/mnt\/c\/Users\/falle\//, "~/")}`);
}
const worst = results.reduce((a, r) => (r.second.ms > a.second.ms ? r : a), results[0]);
console.log(`PAGE_TIMES=${slow ? "SLOW" : "OK"} ${results.length} pages, slowest ${worst.page} ${worst.second.ms} ms (limit ${MAX_MS} ms), ${slow} over the limit`);
if (arg("json")) fs.writeFileSync(arg("json"), JSON.stringify({ at: new Date().toISOString(), maxMs: MAX_MS, results }, null, 1));
process.exit(slow ? 1 : 0);
