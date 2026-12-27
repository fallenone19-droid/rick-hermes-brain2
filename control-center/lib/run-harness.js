/**
 * The test and run harness (Michael, 2026-12-22, item 2 of the missing tools): three things the assistant needs to prove
 * a build works instead of saying it does.
 *
 *   run_tests   Runs a project's tests and returns a STRUCTURED result: pass or fail, how many, which tests failed and
 *               why (first lines), and the tail of the output. Detects the runner: package.json "test" script, vitest,
 *               jest, mocha, node --test, pytest, go test, cargo test, gradle test. Or a command he gives.
 *   dev_server  Starts a project's server detached (npm run dev / start / vite / a static server for a folder of html /
 *               python / a command he gives), waits until the port answers, keeps its log, lists, tails, stops. The URL it
 *               returns is what look_at_page then opens. Servers are remembered in a file, so a later message can stop them;
 *               a server older than 3 hours is stopped on the next call.
 *   build_android / run_android are in android-harness.js (this file is the web and general half).
 *
 * Everything runs as this user with a bare environment (no secrets from the server's own env). Output is bounded.
 */
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

export const TEST_TIMEOUT_MS = 10 * 60_000;
export const SERVER_START_TIMEOUT_MS = 60_000;
export const SERVER_MAX = 4;
export const SERVER_MAX_AGE_MS = 3 * 60 * 60_000;

const bareEnv = (extra = {}) => ({
  HOME: process.env.HOME || os.homedir(), PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin", USER: process.env.USER || "", LANG: "C.UTF-8",
  CI: "1", FORCE_COLOR: "0", NO_COLOR: "1", TERM: "dumb", ...extra,
});

function run(cmd, args, { cwd, timeout = TEST_TIMEOUT_MS, env } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    execFile(cmd, args, { cwd, timeout, env: env || bareEnv(), maxBuffer: 64 * 1024 * 1024, killSignal: "SIGKILL" }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, timedOut: !!(err && err.killed), out: `${stdout || ""}${stderr ? `\n${stderr}` : ""}`, spawnError: err && err.code === "ENOENT" ? err.message : "", ms: Date.now() - t0 });
    });
  });
}

const exists = (p) => { try { fs.statSync(p); return true; } catch { return false; } };
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };

/* ----------------------------------------------------------------- run_tests */

/** What would run the tests in this folder: { kind, cmd, args, why } or { kind: "none", why }. */
export function detectTestCommand(folder) {
  const pkg = readJson(path.join(folder, "package.json"));
  const bin = (name) => path.join(folder, "node_modules", ".bin", name);
  if (pkg) {
    const script = String(pkg.scripts?.test || "");
    if (script && !/no test specified/i.test(script)) {
      const npm = exists(path.join(folder, "pnpm-lock.yaml")) ? "pnpm" : exists(path.join(folder, "yarn.lock")) ? "yarn" : "npm";
      return { kind: "npm-test", cmd: npm, args: ["test", "--silent"], why: `package.json "test": ${script.slice(0, 80)}` };
    }
    for (const r of ["vitest", "jest", "mocha"]) if (exists(bin(r))) return { kind: r, cmd: bin(r), args: r === "vitest" ? ["run", "--reporter=basic"] : r === "jest" ? ["--ci"] : [], why: `${r} is installed in node_modules` };
    const testFiles = listTestFiles(folder, [".test.js", ".test.mjs", ".test.cjs", ".spec.js", ".spec.mjs"]);
    if (testFiles.length) return { kind: "node-test", cmd: process.execPath, args: ["--test", ...testFiles.slice(0, 200)], why: `${testFiles.length} *.test.js files, run with node --test` };
    const ts = listTestFiles(folder, [".test.ts", ".test.mts", ".spec.ts"]);
    if (ts.length && exists(bin("tsx"))) return { kind: "node-test", cmd: bin("tsx"), args: ["--test", ...ts.slice(0, 200)], why: `${ts.length} *.test.ts files, run with tsx --test` };
  }
  if (exists(path.join(folder, "go.mod"))) return { kind: "go", cmd: "go", args: ["test", "./..."], why: "go.mod" };
  if (exists(path.join(folder, "Cargo.toml"))) return { kind: "cargo", cmd: "cargo", args: ["test", "--quiet"], why: "Cargo.toml" };
  if (exists(path.join(folder, "gradlew"))) return { kind: "gradle", cmd: "./gradlew", args: ["test", "--offline", "--console=plain"], why: "gradlew" };
  const pyTests = listTestFiles(folder, ["_test.py"]).length || listPrefixed(folder, "test_", ".py").length;
  if (pyTests || ((exists(path.join(folder, "pytest.ini")) || exists(path.join(folder, "pyproject.toml"))) && listTestFiles(folder, [".py"]).length)) {
    return { kind: "pytest", cmd: "python3", args: ["-m", "pytest", "-q", "-x", "--no-header", "-p", "no:cacheprovider"], why: "a Python project with tests" };
  }
  if (exists(path.join(folder, "index.html")) && !pkg) return { kind: "none", why: "a static page folder has no test runner: use look_at_page (and try_page for click-through cases) instead" };
  return { kind: "none", why: "no test runner found (no package.json test script, vitest/jest/mocha, *.test.js, pytest, go, cargo or gradle); give a command" };
}

function listTestFiles(root, suffixes, depth = 4) {
  const out = [];
  const walk = (dir, d) => {
    if (d > depth || out.length > 500) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "dist" || e.name === "build") continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, d + 1);
      else if (suffixes.some((s) => e.name.endsWith(s))) out.push(path.relative(root, p));
    }
  };
  walk(root, 0);
  return out.sort();
}
function listPrefixed(root, prefix, suffix) {
  return listTestFiles(root, [suffix]).filter((f) => path.basename(f).startsWith(prefix));
}

/** Pulls counts and failing test names out of the runner's output. Best effort; the raw tail is always kept. */
export function parseTestOutput(kind, out) {
  const o = String(out || "");
  const r = { passed: null, failed: null, failures: [] };
  const num = (re) => { const m = re.exec(o); return m ? Number(m[1]) : null; };
  if (kind === "node-test" || /^# (tests|pass|fail) \d+/m.test(o)) {
    r.passed = num(/^# pass (\d+)/m); r.failed = num(/^# fail (\d+)/m);
    const re = /^not ok \d+ - (.+)$/gm; let m;
    while ((m = re.exec(o)) && r.failures.length < 12) {
      const after = o.slice(m.index, m.index + 1500);
      let err = /error: \|?-?\s*\n?\s*(.+)/.exec(after)?.[1] || "";
      err = err.trim().replace(/^'(.*)'$/, "$1");
      r.failures.push(`${m[1].trim()}${err ? ` — ${err.slice(0, 160)}` : ""}`);
    }
  } else if (/Tests:\s+/.test(o)) { // jest
    r.failed = num(/Tests:[^\n]*?(\d+) failed/); r.passed = num(/Tests:[^\n]*?(\d+) passed/);
    const re = /✕ (.+?)(?: \(\d+ ms\))?$/gm; let m; while ((m = re.exec(o)) && r.failures.length < 12) r.failures.push(m[1].trim());
  } else if (/Test Files|Tests\s+\d+/.test(o)) { // vitest
    r.failed = num(/Tests\s+(?:[^\n]*?)(\d+) failed/); r.passed = num(/Tests\s+(?:[^\n]*?)(\d+) passed/);
    const re = /(?:×|✗|FAIL)\s+(.+?)(?:\s+\d+ms)?$/gm; let m; while ((m = re.exec(o)) && r.failures.length < 12) r.failures.push(m[1].trim());
  } else if (/passing|failing/.test(o) && /\d+ (passing|failing)/.test(o)) { // mocha
    r.passed = num(/(\d+) passing/); r.failed = num(/(\d+) failing/) ?? 0;
    const re = /^\s+\d+\) (.+)$/gm; let m; while ((m = re.exec(o)) && r.failures.length < 12) r.failures.push(m[1].trim());
  } else if (/test result:/.test(o)) { // cargo
    r.passed = num(/test result:[^\n]*?(\d+) passed/); r.failed = num(/test result:[^\n]*?(\d+) failed/);
    const re = /^---- (\S+) stdout ----/gm; let m; while ((m = re.exec(o)) && r.failures.length < 12) r.failures.push(m[1]);
  } else if (/tests completed|BUILD (SUCCESSFUL|FAILED)|^> Task :\S+test/im.test(o) && !/^# (tests|pass|fail) \d+/m.test(o)) { // gradle
    r.failed = num(/(\d+) failed/) ?? (/BUILD FAILED/.test(o) ? null : 0);
    const total = num(/(\d+) tests? completed/);
    if (total != null && r.failed != null) r.passed = total - r.failed;
    else if (/BUILD SUCCESSFUL/.test(o)) r.passed = null;
    const re = /^(\S+ > \S.*?) FAILED$/gm; let m; while ((m = re.exec(o)) && r.failures.length < 12) r.failures.push(m[1]);
  } else if (/\d+ passed|\d+ failed|no tests ran/.test(o)) { // pytest
    r.passed = num(/(\d+) passed/) ?? 0; r.failed = num(/(\d+) failed/) ?? (/(\d+) error/.test(o) ? num(/(\d+) error/) : 0);
    const re = /^FAILED (.+?)(?: - (.+))?$/gm; let m; while ((m = re.exec(o)) && r.failures.length < 12) r.failures.push(`${m[1]}${m[2] ? ` — ${m[2].slice(0, 160)}` : ""}`);
  } else if (/^(ok|FAIL|---)\s/m.test(o) && /\.\.\.\s+(ok|FAIL)|^--- FAIL|^ok\s+\S+\s+[\d.]+s/m.test(o)) { // go
    r.failed = (o.match(/^--- FAIL/gm) || []).length; r.passed = (o.match(/^--- PASS/gm) || []).length || null;
    const re = /^--- FAIL: (\S+)/gm; let m; while ((m = re.exec(o)) && r.failures.length < 12) r.failures.push(m[1]);
  }
  return r;
}

/**
 * Runs the tests in `folder` (or `command`, a shell line, in that folder). Never throws.
 * Returns { status: "passed"|"failed"|"could_not_run"|"no_tests", kind, command, passed, failed, failures, tail, seconds, reason }.
 */
export async function runTests({ folder, command } = {}) {
  const dir = path.resolve(String(folder || ""));
  if (!exists(dir)) return { status: "could_not_run", reason: `no such folder: ${dir}` };
  let det;
  if (command && String(command).trim()) det = { kind: "command", cmd: "bash", args: ["-lc", String(command)], why: "the command you gave" };
  else det = detectTestCommand(dir);
  if (det.kind === "none") return { status: "no_tests", reason: det.why, command: "" };
  const r = await run(det.cmd, det.args, { cwd: dir });
  const seconds = Math.round(r.ms / 100) / 10;
  const shown = `${det.cmd === process.execPath ? "node" : path.basename(det.cmd)} ${det.args.slice(0, 6).join(" ")}${det.args.length > 6 ? " …" : ""}`;
  if (r.spawnError) return { status: "could_not_run", reason: `${shown}: the program is not installed (${r.spawnError.slice(0, 100)})`, command: shown, kind: det.kind };
  if (r.timedOut) return { status: "could_not_run", reason: `the tests did not finish within ${TEST_TIMEOUT_MS / 60_000} minutes (a hang, an open server or a watch mode?)`, command: shown, kind: det.kind, tail: tailOf(r.out) };
  const parsed = parseTestOutput(det.kind, r.out);
  const status = r.code === 0 && !(parsed.failed > 0) ? "passed" : "failed";
  return { status, kind: det.kind, command: shown, why: det.why, exitCode: r.code, passed: parsed.passed, failed: parsed.failed, failures: parsed.failures, tail: tailOf(r.out), seconds };
}

function tailOf(out, max = 3500) {
  const s = String(out || "").replace(/\u001b\[[0-9;]*m/g, "");
  return s.length > max ? `…${s.slice(-max)}` : s;
}

export function describeTests(r) {
  if (r.status === "could_not_run") return `TESTS COULD NOT RUN: ${r.reason}${r.tail ? `\n--- output tail ---\n${r.tail}` : ""}`;
  if (r.status === "no_tests") return `NO TESTS TO RUN: ${r.reason}. A project with no tests is not verified: write tests for what matters (at least the main behaviours), or run the app and check it with look_at_page.`;
  const counts = [r.passed != null ? `${r.passed} passed` : "", r.failed != null ? `${r.failed} failed` : ""].filter(Boolean).join(", ");
  const lines = [`TESTS ${r.status.toUpperCase()} (${r.command}${counts ? `; ${counts}` : ""}; exit ${r.exitCode}; ${r.seconds}s).`];
  if (r.failures?.length) lines.push(`FAILING:${r.failures.map((f) => `\n- ${f}`).join("")}`);
  if (r.status === "failed") lines.push(`--- output tail ---\n${r.tail}`, "Fix the code (or a wrong test), then run the tests again. Do not say it is done while tests fail.");
  else if (r.passed === 0 || (r.passed == null && (r.kind === "command" || !/\b(ok|pass)/i.test(r.tail)))) lines.push(`--- output tail ---\n${r.tail.slice(-800)}`, "Exit 0 but no tests were counted: check that tests actually ran. A pass counts only when a test runner reports how many tests passed.");
  return lines.join("\n");
}

export const RUN_TESTS_TOOL = {
  type: "function",
  function: {
    name: "run_tests",
    description:
      "Run a project's tests and get a structured result: passed or failed, counts, WHICH tests failed and why, and the output tail. Finds the runner itself (package.json test script, vitest, jest, mocha, node --test, pytest, go test, cargo test, gradle) or runs the command you give. Use it after every change that could break something and before you say a project is done. 10-minute limit.",
    parameters: {
      type: "object",
      properties: {
        folder: { type: "string", description: "The project folder on this PC." },
        command: { type: "string", description: "Optional: the exact test command to run in that folder (bash), when the detected one is wrong." },
      },
      required: ["folder"],
    },
  },
};

/* ---------------------------------------------------------------- dev_server */

const registryFile = () => path.join(process.env.CONTROL_CENTER_DATA_DIR || "data", "dev-servers.json");
const logsDir = () => path.join(process.env.CONTROL_CENTER_DATA_DIR || "data", "dev-server-logs");
const readRegistry = () => (readJson(registryFile()) || []).filter((s) => s && s.pid);
const writeRegistry = (list) => { fs.mkdirSync(path.dirname(registryFile()), { recursive: true }); fs.writeFileSync(registryFile(), JSON.stringify(list, null, 2)); };
/** The kernel's start time of a process (clock ticks since boot), or "" when it is gone: tells a reused pid from ours. */
export function processStart(pid) {
  try { return fs.readFileSync(`/proc/${pid}/stat`, "utf8").split(") ").pop().split(" ")[19] || ""; } catch { return ""; }
}
const alive = (pid, started) => { try { process.kill(pid, 0); } catch { return false; } return !started || processStart(pid) === started; };

/** The dev servers in the registry, by "http://host:port" (localhost written as 127.0.0.1) -> folder. For the done gate. */
export function serversByUrl() {
  const out = new Map();
  for (const s of readRegistry()) {
    try { const u = new URL(s.url); out.set(`${u.protocol}//${u.hostname === "localhost" ? "127.0.0.1" : u.hostname}:${u.port}`, s.folder); } catch { /* skip */ }
  }
  return out;
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on("error", reject);
  });
}
function portOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    s.once("connect", () => { s.destroy(); resolve(true); });
    s.once("error", () => resolve(false));
    s.setTimeout(1000, () => { s.destroy(); resolve(false); });
  });
}

/** What would serve this folder: { cmd, args, why, static } . */
export function detectServeCommand(folder, port) {
  const pkg = readJson(path.join(folder, "package.json"));
  const s = pkg?.scripts || {};
  if (pkg) {
    for (const name of ["dev", "start", "serve", "preview"]) if (s[name]) return { cmd: "npm", args: ["run", name, "--silent"], why: `package.json "${name}": ${String(s[name]).slice(0, 80)}` };
    for (const f of ["server.js", "server.mjs", "index.js", "app.js", "src/server.js", "src/index.js"]) if (exists(path.join(folder, f))) return { cmd: process.execPath, args: [f], why: `node ${f}` };
  }
  for (const f of ["app.py", "main.py", "server.py"]) if (exists(path.join(folder, f))) return { cmd: "python3", args: [f], why: `python3 ${f}` };
  if (exists(path.join(folder, "index.html"))) return { cmd: "python3", args: ["-m", "http.server", String(port), "--bind", "0.0.0.0"], why: "a static page folder, served with a simple file server", static: true };
  return null;
}

/**
 * This PC's Tailscale address (100.64.0.0/10), or "". A dev server listens on every interface, so Michael's own
 * devices on the tailnet can open it; 127.0.0.1 only works inside this PC. (2026-12-25: "I want him to do it, can he
 * run a local server so I can view it in my browser".)
 */
export function tailscaleAddress(env = process.env) {
  if (env.CC_TAILSCALE_IP) return String(env.CC_TAILSCALE_IP);
  try {
    for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === "IPv4" && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.address)) return i.address;
  } catch { /* no interfaces */ }
  return "";
}
/** The link Michael can open for a server on `port`: only when it really answers on the Tailscale address. */
export async function shareUrlFor(port, { env = process.env, probe = portOpen } = {}) {
  const ts = tailscaleAddress(env);
  if (!ts) return "";
  return (await probe(port, ts)) ? `http://${ts}:${port}/` : "";
}
const forMichael = (shareUrl) => shareUrl
  ? `FOR MICHAEL (open this in his browser, on this PC or on his phone with Tailscale; give him this exact link in your answer, the 127.0.0.1 address only works inside this PC): ${shareUrl}`
  : "FOR MICHAEL: no address he can open was found (Tailscale is down, or this server only listens on localhost). Deliver the project instead: its Try it link works from his browser.";

function tidy(list) {
  const now = Date.now();
  const keep = [];
  for (const s of list) {
    if (!alive(s.pid, s.started)) continue;
    if (now - s.startedAt > SERVER_MAX_AGE_MS) { try { process.kill(-s.pid, "SIGTERM"); } catch { try { process.kill(s.pid, "SIGTERM"); } catch { /* gone */ } } continue; }
    keep.push(s);
  }
  return keep;
}

const logTail = (file, n = 40) => { try { return fs.readFileSync(file, "utf8").split("\n").slice(-n).join("\n").slice(-4000); } catch { return ""; } };

/** The dev_server tool. action: start | stop | logs | list. Never throws. Returns text for the model. */
export async function devServer({ action = "list", folder, command, port: wantPort, id } = {}) {
  let list = tidy(readRegistry());
  writeRegistry(list);
  const find = (key) => list.find((s) => s.id === key || String(s.port) === String(key) || s.folder === path.resolve(String(key || "")));
  if (action === "list") {
    if (!list.length) return "No dev servers are running (started by dev_server).";
    return `Running dev servers:${list.map((s) => `\n- ${s.id}: ${s.url}${s.shareUrl ? ` (Michael's link: ${s.shareUrl})` : ""} — ${s.why} — folder ${s.folder} — up ${Math.round((Date.now() - s.startedAt) / 60_000)} min`).join("")}`;
  }
  if (action === "logs") {
    const s = find(id || folder || wantPort);
    if (!s) return "No such dev server. Use action 'list' to see them.";
    return `Log of ${s.id} (${s.url}), last lines:\n${logTail(s.logFile, 60) || "(empty)"}`;
  }
  if (action === "stop") {
    const targets = id || folder || wantPort ? [find(id || folder || wantPort)].filter(Boolean) : list;
    if (!targets.length) return "Nothing to stop.";
    for (const s of targets) { try { process.kill(-s.pid, "SIGTERM"); } catch { try { process.kill(s.pid, "SIGTERM"); } catch { /* gone */ } } }
    await new Promise((r) => setTimeout(r, 800));
    for (const s of targets) if (alive(s.pid, s.started)) { try { process.kill(-s.pid, "SIGKILL"); } catch { try { process.kill(s.pid, "SIGKILL"); } catch { /* gone */ } } }
    list = list.filter((s) => !targets.includes(s));
    writeRegistry(list);
    return `Stopped ${targets.map((s) => `${s.id} (${s.url})`).join(", ")}.`;
  }
  if (action !== "start") return `error: action must be start, stop, logs or list (got "${action}")`;
  const dir = path.resolve(String(folder || ""));
  if (!exists(dir)) return `error: no such folder: ${dir}`;
  const already = list.find((s) => s.folder === dir);
  if (already && !command) return `A dev server for that folder is already running: ${already.id} at ${already.url}. Use it, or stop it first (action 'stop').`;
  if (list.length >= SERVER_MAX) return `Already ${SERVER_MAX} dev servers are running; stop one first (action 'stop', or 'list').`;
  const port = Number(wantPort) || await freePort();
  if (await portOpen(port)) return `error: port ${port} is already in use by something else.`;
  let spec;
  if (command && String(command).trim()) spec = { cmd: "bash", args: ["-lc", String(command)], why: `your command: ${String(command).slice(0, 80)}` };
  else {
    spec = detectServeCommand(dir, port);
    if (!spec) return `error: I do not know how to serve ${dir} (no package.json dev/start script, no server.js, no app.py, no index.html). Give a command.`;
  }
  fs.mkdirSync(logsDir(), { recursive: true });
  const sid = `srv-${Date.now().toString(36)}`;
  const logFile = path.join(logsDir(), `${sid}.log`);
  const fd = fs.openSync(logFile, "a");
  let child;
  let exited = null;
  let startError = "";
  try {
    child = spawn(spec.cmd, spec.args, { cwd: dir, env: bareEnv({ PORT: String(port), HOST: "0.0.0.0", BROWSER: "none", NODE_ENV: "development" }), detached: true, stdio: ["ignore", fd, fd] });
    // a missing program arrives as an 'error' event, not a throw: without this listener it would take the chat server down
    child.on("error", (e) => { startError = String(e?.message || e); exited = exited ?? 1; });
    child.on("exit", (code) => { exited = code ?? 1; });
  } catch (e) {
    fs.closeSync(fd);
    return `error: could not start: ${String(e?.message || e).slice(0, 200)}`;
  }
  fs.closeSync(fd);
  child.unref();
  let url = `http://127.0.0.1:${port}/`;
  const deadline = Date.now() + SERVER_START_TIMEOUT_MS;
  let up = false;
  while (Date.now() < deadline && exited === null) {
    await new Promise((r) => setTimeout(r, 700));
    up = await portOpen(port);
    if (up) break;
    // a server that picks its own port (Vite says "Local: http://localhost:5173/") is taken on that port instead
    const own = /Local:\s+https?:\/\/[^:\s]+:(\d+)/.exec(logTail(logFile, 30));
    if (own && Number(own[1]) !== port && await portOpen(Number(own[1]))) { url = `http://127.0.0.1:${own[1]}/`; up = true; break; }
  }
  if (!up) {
    if (child.pid) try { process.kill(-child.pid, "SIGKILL"); } catch { /* gone */ }
    const why = startError ? `the program could not start (${startError.slice(0, 120)})` : exited !== null ? `the server exited with code ${exited}` : `nothing answered on port ${port} within ${SERVER_START_TIMEOUT_MS / 1000}s (does the server read PORT? it was started with PORT=${port})`;
    return `DEV SERVER DID NOT START: ${why}.\n--- log ---\n${logTail(logFile) || "(no output)"}`;
  }
  const shareUrl = await shareUrlFor(Number(/:(\d+)\//.exec(url)[1]));
  const rec = { id: sid, pid: child.pid, started: processStart(child.pid), port: Number(/:(\d+)\//.exec(url)[1]), url, shareUrl, folder: dir, why: spec.why, logFile, startedAt: Date.now() };
  // the registry is read again here: another chat may have started or stopped a server while this one was coming up
  list = tidy(readRegistry()).filter((s) => s.id !== rec.id);
  list.push(rec);
  writeRegistry(list);
  return `DEV SERVER RUNNING: ${url} (${sid}; ${spec.why}; folder ${dir}). Open it with look_at_page("${url}") to see it.\n${forMichael(shareUrl)}\n'logs' shows its output; 'stop' ends it. It is stopped automatically after 3 hours.\n--- first log lines ---\n${logTail(logFile, 15) || "(no output yet)"}`;
}

export const DEV_SERVER_TOOL = {
  type: "function",
  function: {
    name: "dev_server",
    description:
      "Start, stop, list or read the log of a development server for a project, so you can open it with look_at_page and test it for real. 'start' detects how to serve the folder (package.json dev/start script, server.js, app.py, or a static file server for a folder with index.html) or runs the command you give, gives it PORT (a server that picks its own port, like Vite, is taken on that port), waits until it answers and returns the URL, plus a FOR MICHAEL link he can open in his own browser (the 127.0.0.1 address works only inside this PC): when he asks to see or test the page himself, start the server and give him that link. A running server already serves your later file edits (static pages and dev servers reload themselves): do not stop and start it after every change, only when the server code itself changed. Servers are remembered across messages; 'stop' ends them.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["start", "stop", "logs", "list"] },
        folder: { type: "string", description: "The project folder (start; also identifies a server for stop/logs)." },
        command: { type: "string", description: "Optional exact command to run (bash) when the detected one is wrong. It must listen on $PORT." },
        port: { type: "integer", description: "Optional port; a free one is chosen otherwise." },
        id: { type: "string", description: "A server id from 'list' (stop/logs)." },
      },
      required: ["action"],
    },
  },
};
