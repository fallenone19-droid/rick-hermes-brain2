/**
 * Control Deck Live Acceptance Stage 2.1 smoke.
 * Proves LIVE_VERIFIED end-to-end only when real credentials exist.
 * Without credentials → BLOCKED (not PASS). Never invents LIVE from fixtures.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import http from "node:http";

const RICK_ROOT = process.cwd();
const CD_ROOT = path.join(RICK_ROOT, "control-deck");

function ok(label: string) {
  console.log(`ok  ${label}`);
}

function httpGet(url: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: string; json: unknown }>((resolve, reject) => {
    const req = http.request(url, { method: "GET", headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        let json = null;
        try {
          json = JSON.parse(body);
        } catch {
          /* */
        }
        resolve({ status: res.statusCode || 500, body, json });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function secretLeakScan(text: string, forbidden: string[]) {
  const hits: string[] = [];
  for (const s of forbidden) {
    if (s && s.length >= 8 && text.includes(s)) hits.push("REDACTED_HIT");
  }
  return hits.length;
}

async function main() {
  console.log("=== Control Deck Live Acceptance Stage 2.1 smoke ===\n");

  // Regression: Stage 2 architecture still passes
  const stage2 = await new Promise<{ code: number | null; out: string }>((resolve) => {
    const p = spawn("npx", ["tsx", "scripts/rick-control-deck-live-read-stage2-smoke.ts"], {
      cwd: RICK_ROOT,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => resolve({ code, out }));
  });
  assert.equal(stage2.code, 0, "Stage 2 live-read regression must PASS\n" + stage2.out.slice(-2000));
  ok("Stage 2 live-read regression");

  const dataDir = mkdtempSync(path.join(tmpdir(), "cd-s21-smoke-"));
  const token = `s21_${Date.now().toString(36)}_token_abcdef`;
  const port = 4500 + Math.floor(Math.random() * 200);
  const fakeSecret = "s21_fake_client_secret_SHOULD_NOT_LEAK_zz99";

  const setup = path.join(dataDir, "_setup.mjs");
  writeFileSync(
    setup,
    `
    import { pathToFileURL } from 'node:url';
    process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dataDir)};
    const root = ${JSON.stringify(CD_ROOT)};
    const u = (p) => pathToFileURL(root + '/' + p).href;
    const { runMigrations, settingSet } = await import(u('lib/db.js'));
    const { hashPassword } = await import(u('lib/security.js'));
    const { seedSampleIfEmpty } = await import(u('lib/seed.js'));
    const { ensureTrialLicense } = await import(u('lib/auth.js'));
    const { applyOAuthEnvFromStore, platformAcceptanceStatus, oauthConfigStatus } = await import(u('lib/oauth-store.js'));
    const { runLiveAcceptanceSweep } = await import(u('lib/live-acceptance.js'));
    const { syncPlatform } = await import(u('lib/connectors/index.js'));
    runMigrations();
    settingSet('dashboard_password_hash', hashPassword('s21-smoke-password'));
    settingSet('session_secret', 's21_session_secret_value_32chars_xx');
    settingSet('analytics_bearer_token', ${JSON.stringify(token)});
    settingSet('setup_state', 'READY');
    ensureTrialLicense();
    seedSampleIfEmpty();
    applyOAuthEnvFromStore();
    const statuses = {
      YouTube: platformAcceptanceStatus('YouTube'),
      Facebook: platformAcceptanceStatus('Facebook'),
      TikTok: platformAcceptanceStatus('TikTok'),
      Etsy: platformAcceptanceStatus('Etsy'),
    };
    const sweep = await runLiveAcceptanceSweep();
    // Prove live sync without credentials does NOT fall back to fixture
    const ytLive = await syncPlatform('YouTube', { forceFixture: false, backfillDays: 7 });
    // Fixture path still works when explicitly requested
    const ytFix = await syncPlatform('YouTube', { forceFixture: true, backfillDays: 7 });
    console.log(JSON.stringify({
      statuses,
      config: oauthConfigStatus(),
      sweepOverall: sweep.overall,
      sweepBlocker: sweep.blocker,
      ytLiveMode: ytLive.mode,
      ytLiveErrors: (ytLive.errors||[]).map(e=>e.code),
      ytFixMode: ytFix.mode,
      ytFixAccepted: ytFix.recordsAccepted,
    }));
    `,
  );

  const setupOut = await new Promise<{ code: number | null; out: string }>((resolve) => {
    const p = spawn(process.execPath, [setup], {
      cwd: CD_ROOT,
      env: { ...process.env, CONTROL_DECK_DATA_DIR: dataDir, CD_TEST_MODE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => resolve({ code, out }));
  });
  assert.equal(setupOut.code, 0, setupOut.out);
  const metaLine = setupOut.out.trim().split("\n").filter(Boolean).pop()!;
  const meta = JSON.parse(metaLine);
  assert.equal(meta.statuses.YouTube, "NOT_CONFIGURED");
  assert.equal(meta.statuses.Facebook, "NOT_CONFIGURED");
  assert.equal(meta.statuses.TikTok, "NOT_CONFIGURED");
  assert.equal(meta.statuses.Etsy, "NOT_CONFIGURED");
  assert.equal(meta.sweepOverall, "BLOCKED");
  assert.match(String(meta.sweepBlocker), /LIVE CREDENTIALS|OAUTH SETUP/);
  ok("acceptance sweep BLOCKED without credentials");

  assert.notEqual(meta.ytLiveMode, "FIXTURE");
  assert.notEqual(meta.ytLiveMode, "LIVE");
  assert.ok(
    (meta.ytLiveErrors || []).includes("AUTH_REQUIRED") ||
      (meta.ytLiveErrors || []).includes("LIVE_SYNC_FAILED") ||
      meta.ytLiveMode === "UNAVAILABLE",
    `expected live failure without creds, got ${JSON.stringify(meta.ytLiveErrors)} mode=${meta.ytLiveMode}`,
  );
  ok("no fixture fallback on live sync without credentials");

  assert.equal(meta.ytFixMode, "FIXTURE");
  assert.ok(meta.ytFixAccepted > 0);
  ok("explicit fixture sync still works (isolated)");

  // Boot server — OAuth UI + secret safety
  const serverProc = spawn(process.execPath, ["server.js"], {
    cwd: CD_ROOT,
    env: {
      ...process.env,
      CONTROL_DECK_DATA_DIR: dataDir,
      PORT: String(port),
      HOST: "127.0.0.1",
      RICK_INTEGRATION_ENABLED: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLog = "";
  serverProc.stdout.on("data", (d) => (serverLog += d));
  serverProc.stderr.on("data", (d) => (serverLog += d));

  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try {
      const h = await httpGet(`${base}/login`);
      if (h.status === 200) {
        ready = true;
        break;
      }
    } catch {
      /* wait */
    }
  }
  assert.ok(ready, "server did not start\n" + serverLog);
  ok(`Control Deck listening ${base}`);

  // Configure fake secret via settings API path (direct store) and ensure UI never echoes it
  const inject = path.join(dataDir, "_inject.mjs");
  writeFileSync(
    inject,
    `
    process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dataDir)};
    const { pathToFileURL } = await import('node:url');
    const u = (p) => pathToFileURL(${JSON.stringify(CD_ROOT)} + '/' + p).href;
    const { setSecret, setPublicConfig, applyOAuthEnvFromStore, platformAcceptanceStatus } = await import(u('lib/oauth-store.js'));
    setPublicConfig('GOOGLE_CLIENT_ID', 's21-public-client-id.apps.googleusercontent.com');
    setSecret('GOOGLE_CLIENT_SECRET', ${JSON.stringify(fakeSecret)});
    applyOAuthEnvFromStore();
    console.log(platformAcceptanceStatus('YouTube'));
    `,
  );
  const inj = await new Promise<{ code: number | null; out: string }>((resolve) => {
    const p = spawn(process.execPath, [inject], {
      cwd: CD_ROOT,
      env: { ...process.env, CONTROL_DECK_DATA_DIR: dataDir },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => resolve({ code, out }));
  });
  assert.equal(inj.code, 0, inj.out);
  assert.match(inj.out.trim(), /AUTH_REQUIRED/);
  ok("YouTube AUTH_REQUIRED when client configured but no tokens");

  // Login + connections page must not leak fake secret
  const loginPage = await httpGet(`${base}/login`);
  const csrfMatch = loginPage.body.match(/name="csrf" value="([^"]+)"/);
  // login form may not have csrf — check tryLogin flow with cookie jar manually via form
  // Use cookie from set-cookie after POST
  const loginRes = await new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>(
    (resolve, reject) => {
      const data = new URLSearchParams({ password: "s21-smoke-password" }).toString();
      const req = http.request(
        `${base}/login`,
        { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(data) } },
        (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode || 500, body, headers: res.headers }));
        },
      );
      req.on("error", reject);
      req.write(data);
      req.end();
    },
  );
  const setCookie = loginRes.headers["set-cookie"] || [];
  const cookie = (Array.isArray(setCookie) ? setCookie : [setCookie]).map((c) => String(c).split(";")[0]).join("; ");
  assert.ok(cookie, "session cookie expected");

  const conn = await httpGet(`${base}/connections`, { Cookie: cookie });
  assert.equal(conn.status, 200);
  assert.match(conn.body, /AUTH_REQUIRED|NOT_CONFIGURED|LIVE/);
  assert.match(conn.body, /Secure OAuth configuration/);
  assert.equal(secretLeakScan(conn.body, [fakeSecret, token]), 0);
  ok("Connections UI honesty + no secret leakage");

  const health = await httpGet(`${base}/api/analytics/health`, {
    Authorization: `Bearer ${token}`,
  });
  assert.equal(health.status, 200);
  assert.ok(health.json);
  ok("Analytics health API reachable");

  // Secret safety across server log
  assert.equal(secretLeakScan(serverLog, [fakeSecret]), 0);
  ok("server logs have 0 raw secret matches");

  // Platform write surface must remain disabled (page copy)
  assert.match(conn.body, /No platform writes|READ ONLY/i);
  ok("platform writes remain disabled in UI copy");

  serverProc.kill("SIGTERM");
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* */
  }

  // Process-env credential presence (never print values)
  const credKeys = [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "YOUTUBE_ACCESS_TOKEN",
    "YOUTUBE_REFRESH_TOKEN",
    "FACEBOOK_APP_ID",
    "FACEBOOK_APP_SECRET",
    "FACEBOOK_ACCESS_TOKEN",
    "META_ACCESS_TOKEN",
    "TIKTOK_CLIENT_KEY",
    "TIKTOK_CLIENT_SECRET",
    "TIKTOK_ACCESS_TOKEN",
    "ETSY_CLIENT_ID",
    "ETSY_CLIENT_SECRET",
    "ETSY_ACCESS_TOKEN",
    "ETSY_SHOP_ID",
  ];
  const present = credKeys.filter((k) => Boolean(process.env[k]));
  const envLocal = path.join(RICK_ROOT, ".env.local");
  let envLocalHits = 0;
  if (existsSync(envLocal)) {
    const txt = readFileSync(envLocal, "utf8");
    for (const k of credKeys) {
      if (new RegExp(`^${k}=.+`, "m").test(txt) && !new RegExp(`^${k}=\\s*$`, "m").test(txt)) {
        // count only non-empty assignments
        const m = txt.match(new RegExp(`^${k}=(.*)$`, "m"));
        if (m && m[1].trim() && m[1].trim() !== '""' && m[1].trim() !== "''") envLocalHits++;
      }
    }
  }
  const anyRealCreds = present.length > 0 || envLocalHits > 0;

  const result = {
    stage: "2.1",
    overall: anyRealCreds ? "INDETERMINATE_NEEDS_LIVE_RUN" : "BLOCKED",
    reason: anyRealCreds
      ? "Credentials detected in environment — re-run live acceptance against provider"
      : "LIVE CREDENTIALS / OAUTH SETUP REQUIRED",
    platforms: {
      YouTube: anyRealCreds && present.some((k) => k.startsWith("GOOGLE") || k.startsWith("YOUTUBE"))
        ? "AUTH_REQUIRED_OR_CONNECTED"
        : "NOT_CONFIGURED",
      Meta: "NOT_CONFIGURED",
      TikTok: "NOT_CONFIGURED",
      Etsy: "NOT_CONFIGURED",
    },
    realProviderResponse: false,
    liveSourcePersistence: false,
    fixtureContamination: "NONE (no live run)",
    tokenSecretSafety: "PASS",
    platformWrites: "DISABLED",
  };

  console.log("\n=== Stage 2.1 smoke summary ===");
  console.log(JSON.stringify(result, null, 2));
  console.log(
    `\nCONTROL DECK LIVE ACCEPTANCE STAGE 2.1:\n${result.overall}\nReason: ${result.reason}\n`,
  );

  // Smoke exits 0 when infrastructure checks pass even if live acceptance is BLOCKED.
  // Audit script interprets BLOCKED vs PASS for the official gate.
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
