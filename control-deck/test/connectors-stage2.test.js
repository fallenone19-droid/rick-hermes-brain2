/**
 * Stage 2 live-read connector tests — fixtures + honesty + failure isolation.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = mkdtempSync(path.join(tmpdir(), "cd-s2-"));

process.env.CONTROL_DECK_DATA_DIR = dataDir;
process.env.LICENSE_BYPASS = "true";

const u = (p) => pathToFileURL(path.join(ROOT, p)).href;

const { runMigrations, closeDb, settingSet, getDb } = await import(u("lib/db.js"));
const { hashPassword, randomSecret } = await import(u("lib/security.js"));
const { seedSampleIfEmpty } = await import(u("lib/seed.js"));
const { ensureTrialLicense } = await import(u("lib/auth.js"));
const {
  syncPlatform,
  getAllConnectionHealth,
  liveVerifiedFlags,
  ETSY_ADS_STATUS,
} = await import(u("lib/connectors/index.js"));
const { parseKdpImport } = await import(u("lib/connectors/kdp.js"));
const { computeRoas } = await import(u("lib/connectors/ads.js"));
const { assertAllowedUrl } = await import(u("lib/connectors/http-safe.js"));
const { listMetrics, healthPayload } = await import(u("lib/analytics-api.js"));

before(() => {
  runMigrations();
  settingSet("dashboard_password_hash", hashPassword("test-password-ok"));
  settingSet("session_secret", randomSecret(16));
  settingSet("analytics_bearer_token", randomSecret(16));
  settingSet("setup_state", "READY");
  settingSet("data_mode", "FIXTURE");
  ensureTrialLicense();
  seedSampleIfEmpty({ mode: "FIXTURE" });
});

after(() => {
  closeDb();
  rmSync(dataDir, { recursive: true, force: true });
});

describe("connector contract", () => {
  it("YouTube fixture maps and never claims LIVE", async () => {
    const r = await syncPlatform("YouTube", { forceFixture: true, backfillDays: 30 });
    assert.equal(r.mode, "FIXTURE");
    assert.ok(r.recordsAccepted >= 1);
    assert.equal(r.records.some((x) => x.creatorRevenueCents != null), false);
    const metrics = listMetrics({});
    const views = metrics.filter((m) => m.platform === "YouTube" || m.sourceRef?.includes("youtube"));
    // upstream must not be LIVE_PLATFORM_DATA for fixture
    for (const m of metrics.filter((m) => String(m.sourceRef).includes("youtube") || String(m.sourceRef).includes("yt_"))) {
      assert.notEqual(m.upstream?.source, "LIVE_PLATFORM_DATA");
    }
  });

  it("Meta fixture maps", async () => {
    const r = await syncPlatform("Facebook", { forceFixture: true });
    assert.equal(r.mode, "FIXTURE");
    assert.ok(r.recordsAccepted >= 1);
  });

  it("TikTok fixture maps", async () => {
    const r = await syncPlatform("TikTok", { forceFixture: true });
    assert.equal(r.mode, "FIXTURE");
    assert.ok(r.recordsAccepted >= 1);
  });

  it("Etsy fixture maps; Etsy Ads NOT_SUPPORTED", async () => {
    const r = await syncPlatform("Etsy", { forceFixture: true });
    assert.equal(r.mode, "FIXTURE");
    assert.ok(r.recordsAccepted >= 1);
    assert.equal(ETSY_ADS_STATUS, "NOT_SUPPORTED");
    const ads = await (await import(u("lib/connectors/etsy.js"))).createEtsyConnector().syncAds();
    assert.equal(ads.errors[0].code, "UNSUPPORTED");
  });

  it("KDP import labeled IMPORT with duplicate detection", async () => {
    const parsed = parseKdpImport(
      "Date,Title,ASIN,Marketplace,Units,Royalty\n2026-08-01,Book,B0X,US,2,10.00\n2026-08-01,Book,B0X,US,2,10.00\n",
    );
    assert.ok(parsed.rows.length >= 1);
    assert.ok(parsed.errors.some((e) => e.code === "DUPLICATE"));
    const r = await syncPlatform("KDP", { forceFixture: true });
    assert.equal(r.mode, "IMPORT");
    assert.ok(r.recordsAccepted >= 1);
    assert.ok(r.recordsDuplicate >= 1);
  });

  it("dedup: second identical sync increases duplicates not totals blindly", async () => {
    await syncPlatform("YouTube", { forceFixture: true });
    const before = getDb().prepare("SELECT COUNT(*) AS n FROM content_metrics WHERE source_ref LIKE '%yt_vid_fixture%' OR source_ref LIKE '%youtube:video:yt%'").get().n;
    const r2 = await syncPlatform("YouTube", { forceFixture: true });
    assert.ok(r2.recordsDuplicate >= 1 || r2.recordsAccepted === 0);
    const after = getDb().prepare("SELECT COUNT(*) AS n FROM content_metrics WHERE source_ref LIKE '%yt_vid_fixture%' OR source_ref LIKE '%youtube:video:yt%'").get().n;
    assert.equal(after, before);
  });

  it("live without credentials → UNAVAILABLE / AUTH, no fixture fallback", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.YOUTUBE_ACCESS_TOKEN;
    const r = await syncPlatform("YouTube", { forceFixture: false });
    assert.equal(r.mode, "UNAVAILABLE");
    assert.ok((r.errors || []).length >= 1);
    assert.equal((r.records || []).length, 0);
  });

  it("ROAS unknown without attributed revenue", () => {
    assert.equal(computeRoas(1000, null), null);
    assert.equal(computeRoas(1000, 2500), 2.5);
  });

  it("network allowlist blocks arbitrary hosts", () => {
    assert.throws(() => assertAllowedUrl("https://evil.example.com/x"), /UNSUPPORTED|allowlist/i);
  });

  it("health reports per-platform live_verified=NO without live sync", async () => {
    const h = healthPayload();
    assert.match(h.detail, /live_platform_data_verified=NO/);
    const health = await getAllConnectionHealth();
    assert.equal(health.globalLivePlatformDataVerified, false);
    const flags = liveVerifiedFlags();
    assert.equal(flags.global, false);
  });

  it("zero vs unknown: creator revenue null stays null in fixture records", async () => {
    const r = await syncPlatform("YouTube", { forceFixture: true });
    const row = r.records[0];
    assert.equal(row.creatorRevenueCents, null);
  });

  it("backfill capped at 90", async () => {
    const { clampBackfillDays } = await import(u("lib/connectors/types.js"));
    assert.equal(clampBackfillDays(365), 90);
    assert.equal(clampBackfillDays(3), 7);
  });
});
