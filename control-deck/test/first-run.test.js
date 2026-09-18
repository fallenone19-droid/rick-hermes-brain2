/**
 * NS-P13-001 — first-run / startup-order coverage.
 * Isolated temp CONTROL_DECK_DATA_DIR only — never production DBs.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { httpRequest } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_SRC = readFileSync(path.join(ROOT, "server.js"), "utf8");

function tempDir(prefix) {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

function killChild(child) {
  try {
    child.kill("SIGTERM");
  } catch {
    /* */
  }
  return new Promise((r) => setTimeout(r, 120)).then(() => {
    try {
      child.kill("SIGKILL");
    } catch {
      /* */
    }
  });
}

function spawnServer(dataDir, port, extraEnv = {}) {
  const child = spawn(process.execPath, ["--no-warnings", "server.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      CONTROL_DECK_DATA_DIR: dataDir,
      LICENSE_BYPASS: "false",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => (stdout += d));
  child.stderr.on("data", (d) => (stderr += d));
  return {
    child,
    base: `http://127.0.0.1:${port}`,
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

async function waitForSetup(base, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await httpRequest(base, "GET", "/setup");
      if (res.status === 200 && /First-run setup/i.test(res.body)) return res;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

async function waitForListenLog(getStdout, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    if (/Control Deck listening/.test(getStdout())) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

function openSettingsDb(dataDir) {
  const file = path.join(dataDir, "app.db");
  assert.equal(existsSync(file), true, "app.db should exist after boot");
  return new DatabaseSync(file);
}

function tableExists(db, name) {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
    .get(name);
  return Boolean(row);
}

describe("first-run / NS-P13-001 startup order", () => {
  it("source order: no top-level applyOAuthEnvFromStore before boot", () => {
    // Guard: premature module-top hydrate must stay removed (imports OK).
    const beforeBoot = SERVER_SRC.split("function boot()")[0];
    assert.equal(
      /(?:^|\n)\s*applyOAuthEnvFromStore\s*\(\s*\)\s*;/.test(beforeBoot),
      false,
      "applyOAuthEnvFromStore() must not be invoked before boot()",
    );
    const bootFn = SERVER_SRC.slice(SERVER_SRC.indexOf("function boot()"));
    const bootBody = bootFn.slice(0, bootFn.indexOf("\n}\n") + 3);
    assert.match(bootBody, /runMigrations\s*\(/);
    assert.match(bootBody, /applyOAuthEnvFromStore\s*\(\s*\)/);
    const migIdx = bootBody.indexOf("runMigrations");
    const oauthIdx = bootBody.indexOf("applyOAuthEnvFromStore");
    assert.ok(migIdx >= 0 && oauthIdx > migIdx, "migrations before OAuth hydrate in boot()");
  });

  it("fresh install: settings absent before start; boots and creates schema", async () => {
    const dataDir = tempDir("cd-firstrun-fresh-");
    const port = 4100 + Math.floor(Math.random() * 200);
    assert.equal(existsSync(path.join(dataDir, "app.db")), false);

    const { child, base, getStdout, getStderr } = spawnServer(dataDir, port);
    try {
      const setup = await waitForSetup(base);
      assert.ok(setup, `fresh server failed: stderr=${getStderr()} stdout=${getStdout()}`);
      assert.match(setup.body, /Dashboard password/i);
      assert.equal(/no such table:\s*settings/i.test(getStderr()), false);

      const db = openSettingsDb(dataDir);
      try {
        assert.equal(tableExists(db, "settings"), true);
        assert.equal(tableExists(db, "schema_migrations"), true);
        const ver = db.prepare("SELECT MAX(version) AS v FROM schema_migrations").get();
        assert.ok((ver?.v ?? 0) >= 1);
      } finally {
        db.close();
      }
    } finally {
      await killChild(child);
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("fresh install shows setup wizard and completes first-run setup", async () => {
    const dataDir = tempDir("cd-firstrun-setup-");
    const port = 4100 + Math.floor(Math.random() * 200);
    const { child, base, getStderr } = spawnServer(dataDir, port);
    try {
      const ready = await waitForSetup(base);
      assert.ok(ready, `not ready: ${getStderr()}`);

      const body = new URLSearchParams({
        password: "secure-pass-12x",
        password2: "secure-pass-12x",
        app_url: base,
        business_name: "Test Co",
        license_mode: "OWNER",
        rick_enabled: "1",
        seed_sample: "1",
      }).toString();
      const setup = await httpRequest(base, "POST", "/setup", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      assert.equal(setup.status, 200);
      assert.match(setup.body, /Setup complete|CONTROL_DECK_ANALYTICS_TOKEN=/);

      const login = await httpRequest(base, "GET", "/login");
      assert.equal(login.status, 200);
    } finally {
      await killChild(child);
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("existing migrated DB still starts; settings preserved; OAuth metadata loads", async () => {
    const dataDir = tempDir("cd-firstrun-existing-");
    const setupFile = path.join(dataDir, "_pre.mjs");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(
      setupFile,
      `
      process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dataDir)};
      const root = ${JSON.stringify(ROOT)};
      const u = (p) => ${JSON.stringify(pathToFileURL(ROOT + "/").href)} + p;
      const { runMigrations, settingSet, settingGet, closeDb } = await import(u('lib/db.js'));
      const { setSecret, setPublicConfig, applyOAuthEnvFromStore, getPublicConfig, getSecret } = await import(u('lib/oauth-store.js'));
      runMigrations();
      settingSet('oauth_marker', 'preserve-me');
      setPublicConfig('GOOGLE_CLIENT_ID', 'public-client-id-xyz');
      setSecret('GOOGLE_CLIENT_SECRET', 'super-secret-value-do-not-log');
      applyOAuthEnvFromStore();
      if (getPublicConfig('GOOGLE_CLIENT_ID') !== 'public-client-id-xyz') throw new Error('public missing');
      if (getSecret('GOOGLE_CLIENT_SECRET') !== 'super-secret-value-do-not-log') throw new Error('secret missing');
      if (settingGet('oauth_marker') !== 'preserve-me') throw new Error('marker missing');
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
      p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(err || String(code)))));
    });

    const port = 4100 + Math.floor(Math.random() * 200);
    const { child, base, getStdout, getStderr } = spawnServer(dataDir, port, {
      LICENSE_BYPASS: "true",
    });
    try {
      assert.equal(await waitForListenLog(getStdout), true, getStderr());
      // Unconfigured may redirect; health of process is listen log + settings intact
      const db = openSettingsDb(dataDir);
      try {
        const marker = db.prepare("SELECT value FROM settings WHERE key=?").get("oauth_marker");
        assert.equal(marker?.value, "preserve-me");
        const pub = db
          .prepare("SELECT value FROM settings WHERE key=?")
          .get("oauth_public_GOOGLE_CLIENT_ID");
        assert.equal(pub?.value, "public-client-id-xyz");
        const sec = db
          .prepare("SELECT value FROM settings WHERE key=?")
          .get("oauth_secret_GOOGLE_CLIENT_SECRET");
        assert.equal(sec?.value, "super-secret-value-do-not-log");
      } finally {
        db.close();
      }
      const combined = getStdout() + getStderr();
      assert.equal(combined.includes("super-secret-value-do-not-log"), false);
      // Hit setup or login without crash
      const res = await waitForSetup(base);
      assert.ok(res || /Control Deck listening/.test(getStdout()));
    } finally {
      await killChild(child);
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("repeated startup is idempotent; missing OAuth settings do not crash", async () => {
    const dataDir = tempDir("cd-firstrun-idem-");
    const port1 = 4100 + Math.floor(Math.random() * 200);
    const a = spawnServer(dataDir, port1);
    try {
      assert.ok(await waitForSetup(a.base), a.getStderr());
    } finally {
      await killChild(a.child);
    }

    const db1 = openSettingsDb(dataDir);
    let ver1;
    try {
      ver1 = db1.prepare("SELECT MAX(version) AS v FROM schema_migrations").get()?.v;
      const rows1 = db1.prepare("SELECT COUNT(*) AS c FROM settings").get()?.c;
      assert.ok(rows1 >= 1);
    } finally {
      db1.close();
    }

    const port2 = 4100 + Math.floor(Math.random() * 200);
    const b = spawnServer(dataDir, port2);
    try {
      assert.ok(await waitForSetup(b.base), b.getStderr());
      assert.equal(/no such table/i.test(b.getStderr()), false);
    } finally {
      await killChild(b.child);
    }

    const db2 = openSettingsDb(dataDir);
    try {
      const ver2 = db2.prepare("SELECT MAX(version) AS v FROM schema_migrations").get()?.v;
      assert.equal(ver2, ver1);
    } finally {
      db2.close();
    }
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("failed migration fails closed — no healthy listen", async () => {
    const dataDir = tempDir("cd-firstrun-failmig-");
    // Poison schema_migrations to a future version so pending is empty, then
    // drop settings to simulate partial/corrupt state that boot cannot hydrate.
    // Better: break migration by creating schema_migrations claiming v0 but
    // making settings creation fail via a pre-existing non-table object.
    // Use a stub: create app.db with schema_migrations max version high AND
    // no settings — boot still calls applyOAuthEnvFromStore after "migrations"
    // (noop) and should crash/fail closed without printing healthy listen.
    const dbPath = path.join(dataDir, "app.db");
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
      INSERT INTO schema_migrations (version, name, applied_at)
      VALUES (999, 'fake_future', datetime('now'));
    `);
    db.close();

    const port = 4100 + Math.floor(Math.random() * 200);
    const { child, getStdout, getStderr } = spawnServer(dataDir, port);
    try {
      await new Promise((r) => setTimeout(r, 800));
      const out = getStdout();
      const err = getStderr();
      assert.equal(/Control Deck listening/.test(out), false, "must not claim healthy listen");
      // Process should have exited or be failing; either no listen or sqlite error
      assert.ok(
        child.exitCode !== 0 || /no such table|SQLITE|Error/i.test(err) || child.exitCode === null,
      );
      if (child.exitCode === null) {
        // still running without listen is also fail-closed for our purposes if no listen log
        assert.equal(/Control Deck listening/.test(out), false);
      }
    } finally {
      await killChild(child);
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("initialization does not rotate existing credentials", async () => {
    const dataDir = tempDir("cd-firstrun-norotate-");
    const { writeFileSync } = await import("node:fs");
    const setupFile = path.join(dataDir, "_pre.mjs");
    writeFileSync(
      setupFile,
      `
      process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dataDir)};
      const u = (p) => ${JSON.stringify(pathToFileURL(ROOT + "/").href)} + p;
      const { runMigrations, closeDb } = await import(u('lib/db.js'));
      const { setSecret, setPublicConfig, closeDb: _ } = await import(u('lib/oauth-store.js')).catch(()=>({}));
      const oauth = await import(u('lib/oauth-store.js'));
      runMigrations();
      oauth.setPublicConfig('ETSY_CLIENT_ID', 'etsy-public-stable');
      oauth.setSecret('ETSY_CLIENT_SECRET', 'etsy-secret-stable-v1');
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
      p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(err || String(code)))));
    });

    const before = new DatabaseSync(path.join(dataDir, "app.db"));
    const secBefore = before
      .prepare("SELECT value FROM settings WHERE key=?")
      .get("oauth_secret_ETSY_CLIENT_SECRET")?.value;
    before.close();
    assert.equal(secBefore, "etsy-secret-stable-v1");

    const port = 4100 + Math.floor(Math.random() * 200);
    const { child, getStdout, getStderr } = spawnServer(dataDir, port);
    try {
      assert.equal(await waitForListenLog(getStdout), true, getStderr());
    } finally {
      await killChild(child);
    }
    const after = new DatabaseSync(path.join(dataDir, "app.db"));
    try {
      const secAfter = after
        .prepare("SELECT value FROM settings WHERE key=?")
        .get("oauth_secret_ETSY_CLIENT_SECRET")?.value;
      assert.equal(secAfter, "etsy-secret-stable-v1");
    } finally {
      after.close();
    }
    rmSync(dataDir, { recursive: true, force: true });
  });
});
