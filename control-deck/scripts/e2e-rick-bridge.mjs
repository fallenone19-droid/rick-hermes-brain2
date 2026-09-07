#!/usr/bin/env node
/**
 * E2E: Control Deck fixture → /api/analytics/* → Rick bridge → Analytics Engine
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import http from "node:http";

const CD_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RICK_ROOT = path.resolve(CD_ROOT, "..");

function httpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request(url, { method: "GET", headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

const dataDir = mkdtempSync(path.join(tmpdir(), "cd-e2e-"));
const token = `e2e_${Date.now().toString(36)}_token_value_abcdef`;
const port = 4200 + Math.floor(Math.random() * 100);

const setupFile = path.join(dataDir, "_setup.mjs");
writeFileSync(
  setupFile,
  `
  import { pathToFileURL } from 'node:url';
  process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dataDir)};
  const root = ${JSON.stringify(CD_ROOT)};
  const u = (p) => pathToFileURL(root + '/' + p).href;
  const { runMigrations, settingSet, closeDb } = await import(u('lib/db.js'));
  const { hashPassword } = await import(u('lib/security.js'));
  const { seedSampleIfEmpty } = await import(u('lib/seed.js'));
  const { ensureTrialLicense } = await import(u('lib/auth.js'));
  runMigrations();
  settingSet('dashboard_password_hash', hashPassword('e2e-password-ok'));
  settingSet('session_secret', 'e2e_session_secret_value_32chars!');
  settingSet('analytics_bearer_token', ${JSON.stringify(token)});
  settingSet('setup_state', 'READY');
  settingSet('data_mode', 'FIXTURE');
  settingSet('license_bypass', '1');
  ensureTrialLicense();
  seedSampleIfEmpty({ mode: 'FIXTURE' });
  closeDb();
  `,
);

await new Promise((resolve, reject) => {
  const p = spawn(process.execPath, [setupFile], { stdio: "inherit" });
  p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("setup fail"))));
});

const child = spawn(process.execPath, ["--no-warnings", "server.js"], {
  cwd: CD_ROOT,
  env: {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    CONTROL_DECK_DATA_DIR: dataDir,
    LICENSE_BYPASS: "true",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

const base = `http://127.0.0.1:${port}`;
try {
  for (let i = 0; i < 50; i++) {
    try {
      const h = await httpGet(`${base}/api/analytics/health`, {
        Authorization: `Bearer ${token}`,
      });
      if (h.status === 200) break;
    } catch {
      /* */
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  // Point Rick bridge at live CD
  process.chdir(RICK_ROOT);
  process.env.CONTROL_DECK_ANALYTICS_URL = base;
  process.env.CONTROL_DECK_ANALYTICS_TOKEN = token;
  process.env.CONTROL_DECK_ALLOW_REMOTE = "0";

  const bridgePath = path.join(
    RICK_ROOT,
    "src/lib/rick-control-deck-analytics/sync.ts",
  );
  // Use tsx / node with next transpile — prefer existing smoke if any
  const { register } = await import("node:module");
  // Call via compiled-less: run a small tsx script if available
  const runner = `
    import { syncControlDeckAnalytics, __resetControlDeckAnalyticsStore } from './src/lib/rick-control-deck-analytics/index.ts';
    await __resetControlDeckAnalyticsStore?.();
    const run = await syncControlDeckAnalytics({ skipMinInterval: true });
    console.log(JSON.stringify({ ok: run.ok, ingested: run.recordsIngested, received: run.recordsReceived, rejected: run.recordsRejected, detail: run.detail, errors: run.sourceErrors?.slice(0,5) }));
    if (!run.ok && run.recordsIngested === 0) process.exit(2);
  `;
  const runFile = path.join(dataDir, "_rick_sync.mts");
  writeFileSync(runFile, runner);

  // Prefer npx tsx
  const result = await new Promise((resolve) => {
    const p = spawn(
      "npx",
      ["--yes", "tsx", runFile],
      {
        cwd: RICK_ROOT,
        env: {
          ...process.env,
          CONTROL_DECK_ANALYTICS_URL: base,
          CONTROL_DECK_ANALYTICS_TOKEN: token,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("exit", (code) => resolve({ code, out, err }));
  });

  console.log(result.out || result.err);
  if (result.code !== 0) {
    console.error("E2E FAIL", result.err.slice(0, 2000));
    process.exit(1);
  }
  const line = result.out.trim().split("\n").pop();
  const parsed = JSON.parse(line);
  console.log("RICK_BRIDGE_E2E:", parsed);
  if (!parsed.ok && !(parsed.ingested > 0)) {
    process.exit(1);
  }
  console.log("RICK_BRIDGE_E2E: PASS");
} finally {
  child.kill("SIGTERM");
  setTimeout(() => {
    try {
      child.kill("SIGKILL");
    } catch {
      /* */
    }
    rmSync(dataDir, { recursive: true, force: true });
  }, 200);
}
