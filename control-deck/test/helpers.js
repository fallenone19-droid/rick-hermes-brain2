/**
 * Spawn Control Deck in an isolated temp data dir.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function tempDataDir() {
  return mkdtempSync(path.join(tmpdir(), "cd-test-"));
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
    const req = http.request(
      u,
      { method, headers },
      (res) => {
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
      },
    );
    req.on("error", reject);
    if (body) req.write(typeof body === "string" ? body : JSON.stringify(body));
    req.end();
  });
}

async function waitForHealth(base, token, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await httpRequest(base, "GET", "/api/analytics/health", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 200 || res.status === 401) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not boot");
}

/**
 * Preconfigure DB via a short node script, then start server.
 */
export async function withTestServer(fn, opts = {}) {
  const dataDir = tempDataDir();
  const token = opts.token || `test_token_${Date.now().toString(36)}_abcdefghijklmnop`;
  const port = 3900 + Math.floor(Math.random() * 200);
  const rickRoot = opts.rickRoot ?? path.resolve(ROOT, "..");

  const setupFile = path.join(dataDir, "_setup.mjs");
  writeFileSync(
    setupFile,
    `
    import { pathToFileURL } from 'node:url';
    process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dataDir)};
    const root = ${JSON.stringify(ROOT)};
    const u = (p) => pathToFileURL(root + '/' + p).href;
    const { runMigrations, settingSet, closeDb } = await import(u('lib/db.js'));
    const { hashPassword } = await import(u('lib/security.js'));
    const { seedSampleIfEmpty } = await import(u('lib/seed.js'));
    const { ensureTrialLicense } = await import(u('lib/auth.js'));
    runMigrations();
    settingSet('dashboard_password_hash', hashPassword('test-password-ok'));
    settingSet('session_secret', 'session_secret_test_value_32chars!!');
    settingSet('analytics_bearer_token', ${JSON.stringify(token)});
    settingSet('setup_state', 'READY');
    settingSet('data_mode', ${JSON.stringify(opts.dataMode || "FIXTURE")});
    settingSet('rick_integration_enabled', ${opts.rickEnabled === false ? "'0'" : "'1'"});
    settingSet('license_bypass', '1');
    ensureTrialLicense();
    seedSampleIfEmpty({ mode: ${JSON.stringify(opts.dataMode || "FIXTURE")} });
    closeDb();
    `,
  );

  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [setupFile], {
      cwd: ROOT,
      env: { ...process.env, CONTROL_DECK_DATA_DIR: dataDir },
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
      CONTROL_DECK_DATA_DIR: dataDir,
      RICK_ROOT: rickRoot,
      RICK_INTEGRATION_ENABLED: opts.rickEnabled === false ? "false" : "true",
      LICENSE_BYPASS: "true",
      CD_TEST_MODE: "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));

  const base = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(base, token);
    await fn({ base, token, dataDir, port });
  } finally {
    child.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 150));
    try {
      child.kill("SIGKILL");
    } catch {
      /* */
    }
    cleanupDir(dataDir);
    if (stderr && process.env.CD_TEST_DEBUG) console.error(stderr);
  }
}
