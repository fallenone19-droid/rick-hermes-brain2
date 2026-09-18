/**
 * Control Deck Live Read Connectors Stage 2 smoke.
 * Fixture-based. Live acceptance only if credentials configured (never invents LIVE).
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";

const RICK_ROOT = process.cwd();
const CD_ROOT = path.join(RICK_ROOT, "control-deck");

function ok(label: string) {
  console.log(`ok  ${label}`);
}

type AnalyticsMetricsPayload = {
  metrics?: Array<{ upstream?: { source?: string } }>;
};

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

async function main() {
  console.log("=== Control Deck Live Read Stage 2 smoke ===\n");

  // Unit-level connector tests via CD test runner
  const unit = await new Promise<{ code: number | null; out: string }>((resolve) => {
    const p = spawn(process.execPath, ["--test", "test/connectors-stage2.test.js"], {
      cwd: CD_ROOT,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => resolve({ code, out }));
  });
  assert.equal(unit.code, 0, unit.out);
  ok("connector unit tests (fixture / honesty / no live fallback)");

  // Boot ephemeral CD with fixture connector sync → analytics API → Rick bridge
  const dataDir = mkdtempSync(path.join(tmpdir(), "cd-s2-smoke-"));
  const token = `s2_${Date.now().toString(36)}_token_abcdef`;
  const port = 4300 + Math.floor(Math.random() * 200);

  const setup = path.join(dataDir, "_setup.mjs");
  writeFileSync(
    setup,
    `
    import { pathToFileURL } from 'node:url';
    process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dataDir)};
    const root = ${JSON.stringify(CD_ROOT)};
    const u = (p) => pathToFileURL(root + '/' + p).href;
    const { runMigrations, settingSet, closeDb } = await import(u('lib/db.js'));
    const { hashPassword } = await import(u('lib/security.js'));
    const { seedSampleIfEmpty } = await import(u('lib/seed.js'));
    const { ensureTrialLicense } = await import(u('lib/auth.js'));
    const { syncPlatform } = await import(u('lib/connectors/index.js'));
    runMigrations();
    settingSet('dashboard_password_hash', hashPassword('s2-smoke-password'));
    settingSet('session_secret', 's2_session_secret_value_32chars_xx');
    settingSet('analytics_bearer_token', ${JSON.stringify(token)});
    settingSet('setup_state', 'READY');
    settingSet('data_mode', 'FIXTURE');
    settingSet('license_bypass', '1');
    ensureTrialLicense();
    seedSampleIfEmpty({ mode: 'FIXTURE' });
    await syncPlatform('YouTube', { forceFixture: true });
    await syncPlatform('Etsy', { forceFixture: true });
    await syncPlatform('KDP', { forceFixture: true });
    closeDb();
    `,
  );

  await new Promise<void>((resolve, reject) => {
    const p = spawn(process.execPath, [setup], { stdio: "inherit" });
    p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("setup fail"))));
  });
  ok("fixture connector sync (YouTube/Etsy/KDP)");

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

    const health = await httpGet(`${base}/api/analytics/health`, {
      Authorization: `Bearer ${token}`,
    });
    assert.equal(health.status, 200);
    assert.match(health.body, /live_platform_data_verified=NO/i);
    ok("analytics health — live_platform_data_verified=NO");

    const metrics = await httpGet(`${base}/api/analytics/metrics`, {
      Authorization: `Bearer ${token}`,
    });
    assert.equal(metrics.status, 200);
    const metricsPayload = metrics.json as AnalyticsMetricsPayload | null;
    assert.ok((metricsPayload?.metrics || []).length >= 1);
    for (const m of metricsPayload!.metrics!) {
      assert.notEqual(m.upstream?.source, "LIVE_PLATFORM_DATA");
    }
    ok("analytics metrics — no LIVE_PLATFORM_DATA contamination from fixtures");

    // Rick bridge E2E
    process.env.CONTROL_DECK_ANALYTICS_URL = base;
    process.env.CONTROL_DECK_ANALYTICS_TOKEN = token;
    const {
      __resetAnalyticsStore,
      __resetAnalyticsEvents,
      listObservations,
      listSnapshots,
    } = await import("../src/lib/rick-analytics");
    const {
      __resetControlDeckAnalyticsStore,
      syncControlDeckAnalytics,
    } = await import("../src/lib/rick-control-deck-analytics");

    await __resetAnalyticsStore();
    await __resetAnalyticsEvents();
    await __resetControlDeckAnalyticsStore();

    const run = await syncControlDeckAnalytics({
      skipMinInterval: true,
      backfillDays: 30,
    });
    assert.ok(run.ok);
    assert.ok(run.recordsIngested > 0);
    const obs = (await listObservations({ activeOnly: true })).filter(
      (o) => o.source === "CONTROL_DECK_DATA",
    );
    const liveClaim = obs.filter((o) =>
      (o.limitations || []).some((l) => /upstream\.source=LIVE_PLATFORM_DATA/.test(l)),
    );
    assert.equal(liveClaim.length, 0);
    const snaps = await listSnapshots();
    assert.ok(snaps.length >= 1);
    ok("Rick bridge E2E fixture → AnalyticsSnapshot");
    ok("FIXTURE CONTAMINATION as LIVE: NONE");

    // Live acceptance check (credentials)
    const liveConfigured = Boolean(
      process.env.GOOGLE_CLIENT_ID ||
        process.env.FACEBOOK_ACCESS_TOKEN ||
        process.env.TIKTOK_ACCESS_TOKEN ||
        process.env.ETSY_ACCESS_TOKEN,
    );
    if (!liveConfigured) {
      console.log("LIVE ACCEPTANCE NOT RUN — CREDENTIALS NOT CONFIGURED");
      ok("live acceptance skipped honestly");
    } else {
      console.log("LIVE credentials detected — Stage 2 does not auto-run live without isolated token; report NOT VERIFIED unless manually accepted");
    }

    console.log("\n=== Control Deck Live Read Stage 2 smoke PASS ===");
    console.log("LIVE PLATFORM DATA VERIFIED: NO");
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
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
