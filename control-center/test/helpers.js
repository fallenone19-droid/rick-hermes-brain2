import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Rick's live-state folders as they were when the test process started. A value a test sets AFTER that (a fixture folder) is the test's own and is kept; an inherited live value is replaced by an empty temporary folder. */
const LIVE_STATE_KEYS = ["HERMES_HOME", "RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_DISCORD_HUMAN_GATE_DIR", "RICK_BRAIN_LEDGER", "RICK_DISCORD_GATE_INBOX_DIR", "RICK_SCHEDULER_EVENTS_DIR"];
const STARTUP_ENV = Object.fromEntries(LIVE_STATE_KEYS.map((k) => [k, process.env[k]]));
const testOwned = (k) => process.env[k] !== STARTUP_ENV[k];

export function tempDataDir() {
  return mkdtempSync(path.join(tmpdir(), "cc-test-"));
}

export function cleanupDir(dir) {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

export function httpRequest(base, method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, base);
    const req = http.request(u, { method, headers }, (res) => {
      let raw = "";
      res.on("data", (c) => (raw += c));
      res.on("end", () => {
        let json = null;
        try {
          json = JSON.parse(raw);
        } catch {
          /* text */
        }
        resolve({ status: res.statusCode, headers: res.headers, body: raw, json });
      });
    });
    req.on("error", reject);
    if (body) req.write(typeof body === "string" ? body : JSON.stringify(body));
    req.end();
  });
}

export function cookieHeader(setCookie) {
  const raw = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return raw.map((c) => String(c).split(";")[0]).join("; ");
}

export function extractCsrf(html) {
  const m = String(html).match(/name="csrf" value="([^"]+)"/);
  return m ? m[1] : "";
}

/** Active USER thread id from chat page (hidden expectedThreadId / data attr). */
export function extractActiveThreadId(html) {
  const fromHidden = String(html).match(
    /name="expectedThreadId"\s+[^>]*value="([^"]*)"|name="expectedThreadId" value="([^"]*)"/,
  );
  if (fromHidden) return fromHidden[1] || fromHidden[2] || "";
  const fromData = String(html).match(/data-active-thread-id="([^"]*)"/);
  return fromData ? fromData[1] : "";
}

async function waitForHealth(base, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await httpRequest(base, "GET", "/api/health");
      if (res.status === 200) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error("control-center did not boot");
}

export async function withTestServer(fn, opts = {}) {
  const dataDir = tempDataDir();
  const rickRoot = opts.rickRoot || path.join(dataDir, "rick");
  mkdirSync(path.join(rickRoot, ".hermes/development/supervisor"), { recursive: true });
  writeFileSync(
    path.join(rickRoot, ".hermes/development/CURRENT_CHECKPOINT.json"),
    JSON.stringify({
      lastStage: "self-coding-stage2",
      lastStatus: "PASS",
      nextPlannedStage: "rick-control-center-stage1",
      nextApprovedStage: null,
      safety: {
        platformWrites: "DISABLED",
        autonomousSpending: "DISABLED",
        autonomousPublishing: "DISABLED",
        productionDeployment: "DISABLED",
      },
    }),
    "utf8",
  );

  // An EMPTY hermes folder (it must exist: when it does not, the server falls back to the repository's own tracked .hermes snapshot, whose controller state then beats the test's files).
  mkdirSync(path.join(dataDir, "hermes"), { recursive: true });
  const port = 4700 + Math.floor(Math.random() * 400);
  const setupFile = path.join(dataDir, "_setup.mjs");
  writeFileSync(
    setupFile,
    `
    import { pathToFileURL } from 'node:url';
    process.env.CONTROL_CENTER_DATA_DIR = ${JSON.stringify(dataDir)};
    const root = ${JSON.stringify(ROOT)};
    const { runMigrations, settingSet, closeDb } = await import(pathToFileURL(root + '/lib/db.js').href);
    const { hashPassword } = await import(pathToFileURL(root + '/lib/security.js').href);
    runMigrations();
    settingSet('dashboard_password_hash', hashPassword('test-password-ok'));
    settingSet('session_secret', 'session_secret_test_value_32chars!!');
    settingSet('setup_state', 'READY');
    closeDb();
    `,
  );

  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [setupFile], {
      cwd: ROOT,
      env: { ...process.env, CONTROL_CENTER_DATA_DIR: dataDir },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(err || `setup ${code}`))));
  });

  const child = spawn(process.execPath, ["--no-warnings", "server.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      CONTROL_CENTER_DATA_DIR: dataDir,
      RICK_ROOT: rickRoot,
      RICK_CC_HOME_SNAPSHOT: "0", // tests write fixture files and read the page at once; snapshot behaviour has its own tests
      // The server must never read Rick's LIVE state (the real hermes folder, ledger, jobs and gates): with them a test passes or fails depending on what Rick is doing
      // right now (stage B/C failed because the chat said "Working on <the live task>"). Empty temporary folders instead; a test that needs data passes serverEnv.
      ...Object.fromEntries(
        Object.entries({
          HERMES_HOME: path.join(dataDir, "hermes"),
          RICK_ROADMAP_TASKS_PATH: path.join(dataDir, "ledger", "ROADMAP_TASKS.json"),
          RICK_WORKER_JOBS_DIR: path.join(dataDir, "ledger", "worker-jobs"),
          RICK_DISCORD_HUMAN_GATE_DIR: path.join(dataDir, "ledger", "gates"),
          RICK_BRAIN_LEDGER: path.join(dataDir, "ledger", "brain"),
          RICK_DISCORD_GATE_INBOX_DIR: path.join(dataDir, "ledger", "gate-inbox"), // wins over RICK_DISCORD_HUMAN_GATE_DIR in lib/discord-gate-inbox.js
          RICK_SCHEDULER_EVENTS_DIR: path.join(dataDir, "ledger", "scheduler-events"),
        }).filter(([k]) => !testOwned(k)),
      ),
      ...(opts.serverEnv || {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));
  const base = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(base);
    await fn({ base, dataDir, rickRoot, port });
  } finally {
    child.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 120));
    try {
      child.kill("SIGKILL");
    } catch {
      /* */
    }
    cleanupDir(dataDir);
    if (stderr && process.env.CC_TEST_DEBUG) console.error(stderr);
  }
}

export async function login(base) {
  const res = await httpRequest(base, "POST", "/login", {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "password=test-password-ok",
  });
  const cookie = cookieHeader(res.headers["set-cookie"]);
  return { cookie, status: res.status };
}

/** For tests that call library code in this process: points the live-state folders at empty temporary ones and returns the function that puts them back. */
export function isolateLiveRickState(dir = mkdtempSync(path.join(tmpdir(), "cc-isolated-"))) {
  const keys = ["HERMES_HOME", "RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_DISCORD_HUMAN_GATE_DIR", "RICK_BRAIN_LEDGER", "RICK_DISCORD_GATE_INBOX_DIR", "RICK_SCHEDULER_EVENTS_DIR"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  process.env.HERMES_HOME = path.join(dir, "hermes");
  mkdirSync(process.env.HERMES_HOME, { recursive: true });
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(dir, "ledger", "ROADMAP_TASKS.json");
  process.env.RICK_WORKER_JOBS_DIR = path.join(dir, "ledger", "worker-jobs");
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = path.join(dir, "ledger", "gates");
  process.env.RICK_BRAIN_LEDGER = path.join(dir, "ledger", "brain");
  process.env.RICK_DISCORD_GATE_INBOX_DIR = path.join(dir, "ledger", "gate-inbox");
  process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(dir, "ledger", "scheduler-events");
  return () => {
    for (const k of keys) (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]));
    cleanupDir(dir);
  };
}
