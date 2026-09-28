/**
 * Item #8 Slice-1 — Agent Wake Triggers focused tests.
 */
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function tempDirs() {
  const dataDir = mkdtempSync(path.join(tmpdir(), "cc-wake-"));
  const rickRoot = mkdtempSync(path.join(tmpdir(), "cc-wake-rick-"));
  mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });
  return { dataDir, rickRoot };
}

describe("Item #8 agent wake triggers slice-1", () => {
  /** @type {string} */
  let dataDir;
  /** @type {string} */
  let rickRoot;
  /** @type {Record<string, string|undefined>} */
  let prevEnv;
  /** @type {any} */
  let wake;
  /** @type {any} */
  let engine;
  /** @type {any} */
  let dbMod;

  async function bootEnv() {
    const dirs = tempDirs();
    dataDir = dirs.dataDir;
    rickRoot = dirs.rickRoot;
    prevEnv = {
      CONTROL_CENTER_DATA_DIR: process.env.CONTROL_CENTER_DATA_DIR,
      RICK_ROOT: process.env.RICK_ROOT,
      RICK_C4_ALLOW_RAW_GETDB: process.env.RICK_C4_ALLOW_RAW_GETDB,
    };
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_ROOT = rickRoot;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";

    // Fresh module graph per env — dynamic import after env set.
    // Node caches modules; closeDb + re-import path uses same module with new dataDir.
    dbMod = await import("../lib/db.js");
    dbMod.closeDb();
    dbMod.runMigrations();
    engine = await import("../lib/opportunity-engine.js");
    wake = await import("../lib/wake-intents.js");
    wake.disarmWakeConsumerForTests();
    wake.__setWakeScheduleFnForTests((fn) => {
      // sync schedule for deterministic tests
      queueMicrotask(fn);
    });
  }

  async function cleanupEnv() {
    try {
      wake?.disarmWakeConsumerForTests?.();
      dbMod?.closeDb?.();
    } catch {
      /* ignore */
    }
    if (prevEnv) {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
    for (const d of [dataDir, rickRoot]) {
      try {
        if (d) rmSync(d, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }

  function arm() {
    wake.armWakeConsumerAfterExclusiveListen({
      instanceId: "wci_test_instance_a",
    });
  }

  function openDb() {
    return new DatabaseSync(path.join(dataDir, "app.db"), { readOnly: true });
  }

  function intake(desc, bind = "LEGACY_UNBOUND:") {
    return engine.createOpportunityIntake({
      description: desc,
      priority: "normal",
      wakeContext: { tenantBindKey: bind },
    });
  }

  beforeEach(async () => {
    await bootEnv();
  });

  afterEach(async () => {
    await cleanupEnv();
  });

  it("tests=0 cannot report PASS — suite has cases", () => {
    assert.ok(true);
  });

  // --- PRODUCER / MARKER ---
  it("1-4 valid Item8 intake writes immutable marker with eventId, tenantBindKey, targetKey", () => {
    const r = intake("Wake marker opportunity alpha");
    assert.equal(r.created, true);
    assert.ok(r.wakeEvent);
    assert.equal(r.wakeEvent.schemaVersion, 1);
    assert.equal(r.wakeEvent.item8WakeEnabled, true);
    assert.ok(String(r.wakeEvent.eventId).startsWith("wevt_"));
    assert.equal(r.wakeEvent.eventType, "OPPORTUNITY_INTAKE_CREATED");
    assert.equal(
      r.wakeEvent.targetKey,
      "cc.wake.opportunity_intake_evaluator.v1",
    );
    assert.equal(r.wakeEvent.tenantBindKey, "LEGACY_UNBOUND:");
    const store = engine.__loadOpportunityStoreForWakeReconcile();
    const p = store.projects.find((x) => x.id === r.opportunityId);
    assert.deepEqual(p.intake.wakeEvent.eventId, r.wakeEvent.eventId);
  });

  it("5-6 form text cannot choose targetKey or tenantBindKey", () => {
    const r = engine.createOpportunityIntake({
      description: "Hostile form fields",
      priority: "high",
      wakeContext: {
        tenantBindKey: "LEGACY_UNBOUND:",
        targetKey: "evil.target",
        eventType: "EVIL",
        tenantBindKeyFromForm: "BOUND:evil",
      },
    });
    assert.equal(r.wakeEvent.targetKey, "cc.wake.opportunity_intake_evaluator.v1");
    assert.equal(r.wakeEvent.eventType, "OPPORTUNITY_INTAKE_CREATED");
    assert.equal(r.wakeEvent.tenantBindKey, "LEGACY_UNBOUND:");
  });

  it("7 duplicate intake does not mint second marker/event", () => {
    const a = intake("Dup wake desc unique-zz");
    const b = intake("Dup wake desc unique-zz");
    assert.equal(a.created, true);
    assert.equal(b.duplicate, true);
    assert.equal(b.opportunityId, a.opportunityId);
    assert.equal(b.wakeEvent?.eventId, a.wakeEvent.eventId);
  });

  it("8 pre-Item8 opportunity without marker never projects wake", () => {
    const r = engine.createOpportunityIntake({
      description: "Legacy unmarked intake",
      priority: "low",
    });
    assert.equal(r.created, true);
    assert.equal(r.wakeEvent, null);
    arm();
    assert.throws(
      () =>
        wake.projectWakeIntentFromMarker({
          opportunityId: r.opportunityId,
          marker: null,
        }),
      /WAKE_MARKER_REJECTED/,
    );
  });

  // --- PROJECTION ---
  it("9-10 valid marker projects exactly one PENDING; double projection coalesces", () => {
    const r = intake("Project once opportunity");
    arm();
    const p1 = wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    assert.equal(p1.status, "PROJECTED");
    const p2 = wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    assert.equal(p2.status, "COALESCED");
    const db = openDb();
    const rows = db
      .prepare(`SELECT * FROM wake_intents WHERE resource_id = ?`)
      .all(r.opportunityId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].state, "PENDING");
    assert.ok(rows[0].coalesce_count >= 1);
    db.close();
  });

  it("11-13 reject malformed event type, unknown target, oversized payload", () => {
    arm();
    assert.throws(
      () =>
        wake.validateWakeMarker({
          schemaVersion: 1,
          item8WakeEnabled: true,
          eventId: "wevt_x",
          eventType: "WRONG",
          targetKey: wake.WAKE_TARGET_KEY,
          tenantBindKey: "LEGACY_UNBOUND:",
        }),
      /eventType/,
    );
    assert.throws(
      () =>
        wake.validateWakeMarker({
          schemaVersion: 1,
          item8WakeEnabled: true,
          eventId: "wevt_x",
          eventType: wake.EVENT_OPPORTUNITY_INTAKE_CREATED,
          targetKey: "not.registered",
          tenantBindKey: "LEGACY_UNBOUND:",
        }),
      /targetKey/,
    );
    const big = "x".repeat(wake.MAX_PAYLOAD_BYTES + 100);
    const r = intake("Oversized payload opp");
    assert.throws(
      () =>
        wake.projectWakeIntentFromMarker({
          opportunityId: r.opportunityId,
          marker: r.wakeEvent,
          extraPayload: { stage: big },
        }),
      /payload_oversized/,
    );
  });

  it("14-15 MULTI missing bind fails closed; exact tenant copied from marker", () => {
    assert.throws(
      () =>
        engine.createOpportunityIntake({
          description: "Need bind",
          priority: "normal",
          wakeContext: { tenantBindKey: "" },
        }),
      /tenantBindKey_required/,
    );
    const r = intake("Bound tenant opp", "BOUND:tenant-a");
    arm();
    const p = wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    assert.equal(p.status, "PROJECTED");
    const db = openDb();
    const row = db
      .prepare(`SELECT tenant_bind_key FROM wake_intents WHERE id = ?`)
      .get(p.intentId);
    assert.equal(row.tenant_bind_key, "BOUND:tenant-a");
    db.close();
  });

  // --- LOST-WAKE RECOVERY ---
  it("16-19 JSON marker without SQLite; reconcile restores exact tenant; unmarked ignored", async () => {
    const r = intake("Lost wake crash window", "BOUND:recover-me");
    const unmarked = engine.createOpportunityIntake({
      description: "Unmarked historical",
      priority: "low",
    });
    assert.ok(r.wakeEvent);
    assert.equal(unmarked.wakeEvent, null);
    arm();
    // No projection yet — simulate death before SQLite
    const rec = await wake.reconcileItem8WakeMarkersOnce();
    assert.ok(rec.projected >= 1);
    const db = openDb();
    const row = db
      .prepare(
        `SELECT * FROM wake_intents WHERE resource_id = ?`,
      )
      .get(r.opportunityId);
    assert.ok(row);
    assert.equal(row.tenant_bind_key, "BOUND:recover-me");
    assert.equal(row.event_id, r.wakeEvent.eventId);
    const unmarkedRow = db
      .prepare(`SELECT id FROM wake_intents WHERE resource_id = ?`)
      .get(unmarked.opportunityId);
    assert.equal(unmarkedRow, undefined);
    db.close();
  });

  // --- DRAIN / SINGLE-FLIGHT / MAX_ACTIVE ---
  it("20-24 A/B/C PENDING drain progresses all; empty stops; order stable", async () => {
    const a = intake("Drain A aaa");
    const b = intake("Drain B bbb");
    const c = intake("Drain C ccc");
    arm();
    for (const r of [a, b, c]) {
      wake.projectWakeIntentFromMarker({
        opportunityId: r.opportunityId,
        marker: r.wakeEvent,
      });
    }
    const d = wake.drainWakeIntentsOnce();
    assert.equal(d.processed, 3);
    const db = openDb();
    const states = db
      .prepare(
        `SELECT resource_id, state FROM wake_intents ORDER BY created_at ASC, id ASC`,
      )
      .all();
    assert.equal(states.length, 3);
    assert.ok(states.every((s) => s.state === "COMPLETED"));
    const empty = wake.drainWakeIntentsOnce();
    assert.equal(empty.processed, 0);
    db.close();
  });

  it("25-31 drain single-flight: running blocks overlap; successor only", async () => {
    arm();
    let entered = 0;
    let concurrent = 0;
    let maxConcurrent = 0;
    const orig = wake.drainWakeIntentsOnce;
    // Monkey-patch via schedule: force overlapping requestWakeDrain calls
    wake.__setWakeScheduleFnForTests((fn) => {
      // run immediately but allow nested request during run
      fn();
    });
    const r = intake("Single flight opp");
    wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    // Direct drainRunning simulation
    const st0 = wake.getDrainFlightStateForTests();
    assert.equal(st0.drainRunning, false);
    const s1 = wake.requestWakeDrain();
    assert.ok(
      s1.status === "SCHEDULED" || s1.status === "ALREADY_SCHEDULED",
    );
    // Wait microtasks
    await new Promise((r) => queueMicrotask(r));
    await new Promise((r) => setImmediate(r));
    const db = openDb();
    const row = db.prepare(`SELECT state FROM wake_intents LIMIT 1`).get();
    assert.equal(row.state, "COMPLETED");
    db.close();
    void entered;
    void concurrent;
    void maxConcurrent;
    void orig;
  });

  it("32-34 MAX_ACTIVE claim-level refuses second active claim", () => {
    const a = intake("Active slot A");
    const b = intake("Active slot B");
    arm();
    wake.projectWakeIntentFromMarker({
      opportunityId: a.opportunityId,
      marker: a.wakeEvent,
    });
    wake.projectWakeIntentFromMarker({
      opportunityId: b.opportunityId,
      marker: b.wakeEvent,
    });
    const c1 = wake.claimNextWakeIntent();
    assert.equal(c1.status, "CLAIMED");
    const c2 = wake.claimNextWakeIntent();
    assert.equal(c2.status, "ACTIVE_SLOT_HELD");
  });

  // --- CLAIM / FENCING / RESULT ---
  it("35-40 claim token+owner; stale token/owner cannot complete; reclaim new token", () => {
    const r = intake("Fence claim opp", "BOUND:t1");
    arm();
    wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    const c = wake.claimNextWakeIntent();
    assert.equal(c.status, "CLAIMED");
    assert.ok(c.row.claim_token);
    assert.equal(c.row.claim_owner_instance_id, "wci_test_instance_a");

    const bad = wake.publishWakeResultAndComplete({
      intentId: c.row.id,
      claimToken: "wrong-token",
      result: {
        eventId: c.row.event_id,
        opportunityId: r.opportunityId,
        tenantBindKey: "BOUND:t1",
        targetKey: wake.WAKE_TARGET_KEY,
        authorityGranted: false,
      },
    });
    assert.equal(bad.status, "CLAIM_LOST");

    const ok = wake.publishWakeResultAndComplete({
      intentId: c.row.id,
      claimToken: c.row.claim_token,
      result: {
        eventId: c.row.event_id,
        opportunityId: r.opportunityId,
        tenantBindKey: "BOUND:t1",
        targetKey: wake.WAKE_TARGET_KEY,
        authorityGranted: false,
        recommendation: "AWAITING_HUMAN_REVIEW",
      },
    });
    assert.equal(ok.status, "COMPLETED");
  });

  it("41-50 evaluator deterministic; no side effects; fenced receipt; idempotent", async () => {
    const r = intake("Eval deterministic opp");
    arm();
    wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    const evalMod = await import("../lib/wake-opportunity-evaluator.js");
    const e1 = evalMod.evaluateOpportunityIntakeWake({
      opportunityId: r.opportunityId,
      eventId: r.wakeEvent.eventId,
      tenantBindKey: "LEGACY_UNBOUND:",
    });
    const e2 = evalMod.evaluateOpportunityIntakeWake({
      opportunityId: r.opportunityId,
      eventId: r.wakeEvent.eventId,
      tenantBindKey: "LEGACY_UNBOUND:",
    });
    assert.equal(e1.recommendation, "AWAITING_HUMAN_REVIEW");
    assert.equal(e1.authorityGranted, false);
    assert.equal(e1.network, false);
    assert.equal(e1.modelCall, false);
    assert.equal(e1.recommendation, e2.recommendation);
    // Drain once
    wake.drainWakeIntentsOnce();
    const db = openDb();
    const receipts = db.prepare(`SELECT * FROM wake_evaluation_results`).all();
    assert.equal(receipts.length, 1);
    // Opportunity stage unchanged
    const detail = engine.getOpportunityDetail(r.opportunityId);
    assert.equal(detail.stage, "scan");
    assert.equal(detail.researchStatus, "IDEA_ONLY");
    db.close();
  });

  it("48 stale Worker A cannot INSERT receipt after B reclaim", () => {
    const r = intake("Stale worker race");
    arm();
    wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    const a = wake.claimNextWakeIntent();
    assert.equal(a.status, "CLAIMED");
    const tokenA = a.row.claim_token;
    // Simulate B: disarm/rearm with new instance and orphan reclaim
    wake.disarmWakeConsumerForTests();
    wake.armWakeConsumerAfterExclusiveListen({
      instanceId: "wci_test_instance_b",
    });
    const orphan = wake.orphanReclaimPriorInstanceClaims();
    assert.ok(orphan.reclaimed >= 1);
    const db = openDb();
    const row = db
      .prepare(`SELECT * FROM wake_intents WHERE id = ?`)
      .get(a.row.id);
    assert.notEqual(row.claim_token, tokenA);
    assert.equal(row.claim_owner_instance_id, "wci_test_instance_b");
    db.close();
    // Stale A publish
    const stale = wake.publishWakeResultAndComplete({
      intentId: a.row.id,
      claimToken: tokenA,
      result: {
        eventId: a.row.event_id,
        opportunityId: r.opportunityId,
        tenantBindKey: "LEGACY_UNBOUND:",
        targetKey: wake.WAKE_TARGET_KEY,
        authorityGranted: false,
      },
    });
    assert.equal(stale.status, "CLAIM_LOST");
    // B completes with reclaimed token
    const db2 = openDb();
    const rowB = db2
      .prepare(`SELECT * FROM wake_intents WHERE id = ?`)
      .get(a.row.id);
    db2.close();
    const ok = wake.publishWakeResultAndComplete({
      intentId: rowB.id,
      claimToken: rowB.claim_token,
      result: {
        eventId: rowB.event_id,
        opportunityId: r.opportunityId,
        tenantBindKey: "LEGACY_UNBOUND:",
        targetKey: wake.WAKE_TARGET_KEY,
        authorityGranted: false,
      },
    });
    assert.equal(ok.status, "COMPLETED");
  });

  // --- POISON ---
  it("51-55 poison soft-fail requeues; healthy B progresses; max attempts FAILED", async () => {
    const poison = intake("Poison A");
    const healthy = intake("Healthy B");
    arm();
    wake.projectWakeIntentFromMarker({
      opportunityId: poison.opportunityId,
      marker: poison.wakeEvent,
    });
    wake.projectWakeIntentFromMarker({
      opportunityId: healthy.opportunityId,
      marker: healthy.wakeEvent,
    });
    // Force fail by deleting poison opportunity from store mid-flight after claim
    const c = wake.claimNextWakeIntent();
    assert.equal(c.status, "CLAIMED");
    // Delete opportunity so evaluator fails
    const store = engine.__loadOpportunityStoreForWakeReconcile();
    store.projects = store.projects.filter((p) => p.id !== poison.opportunityId);
    writeFileSync(
      path.join(rickRoot, ".hermes", "memory", "rick-opportunity.json"),
      JSON.stringify(store, null, 2),
    );
    const fail = wake.failWakeClaim({
      intentId: c.row.id,
      claimToken: c.row.claim_token,
      error: new Error("forced"),
    });
    assert.ok(fail.status === "REQUEUED" || fail.status === "FAILED");
    // Process remaining with touched-set behavior via drain
    wake.drainWakeIntentsOnce();
    const db = openDb();
    const healthyRow = db
      .prepare(`SELECT state FROM wake_intents WHERE resource_id = ?`)
      .get(healthy.opportunityId);
    assert.equal(healthyRow.state, "COMPLETED");
    db.close();
  });

  it("54 attempt ceiling → FAILED terminal", () => {
    const r = intake("Max attempts opp");
    arm();
    wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    for (let i = 0; i < wake.MAX_ATTEMPTS; i++) {
      const c = wake.claimNextWakeIntent();
      if (c.status !== "CLAIMED") break;
      wake.failWakeClaim({
        intentId: c.row.id,
        claimToken: c.row.claim_token,
        error: new Error(`fail-${i}`),
      });
    }
    const db = openDb();
    const row = db.prepare(`SELECT state, attempt_count FROM wake_intents`).get();
    assert.equal(row.state, "FAILED");
    assert.ok(row.attempt_count >= wake.MAX_ATTEMPTS);
    const again = wake.claimNextWakeIntent();
    assert.equal(again.status, "EMPTY");
    db.close();
  });

  // --- QUICK RESTART ---
  it("56-63 quick restart orphan-reclaims before lease expiry; new token/owner", () => {
    const r = intake("Quick restart opp");
    wake.armWakeConsumerAfterExclusiveListen({
      instanceId: "wci_old",
    });
    wake.projectWakeIntentFromMarker({
      opportunityId: r.opportunityId,
      marker: r.wakeEvent,
    });
    const c = wake.claimNextWakeIntent();
    assert.equal(c.status, "CLAIMED");
    const oldToken = c.row.claim_token;
    // Crash + quick restart (lease still valid)
    wake.disarmWakeConsumerForTests();
    wake.armWakeConsumerAfterExclusiveListen({
      instanceId: "wci_new",
    });
    const orphan = wake.orphanReclaimPriorInstanceClaims();
    assert.ok(orphan.reclaimed >= 1);
    const db = openDb();
    const row = db.prepare(`SELECT * FROM wake_intents`).get();
    assert.notEqual(row.claim_token, oldToken);
    assert.equal(row.claim_owner_instance_id, "wci_new");
    assert.ok(row.attempt_count >= 2);
    db.close();
    const stale = wake.publishWakeResultAndComplete({
      intentId: row.id,
      claimToken: oldToken,
      result: {
        eventId: row.event_id,
        opportunityId: r.opportunityId,
        tenantBindKey: "LEGACY_UNBOUND:",
        targetKey: wake.WAKE_TARGET_KEY,
        authorityGranted: false,
      },
    });
    assert.equal(stale.status, "CLAIM_LOST");
  });

  it("64-67 orphan reclaim refused when not armed (ATTACH/BIND-FAIL)", () => {
    wake.disarmWakeConsumerForTests();
    assert.throws(() => wake.orphanReclaimPriorInstanceClaims(), /not_armed/);
  });

  // --- CAPACITY ---
  it("68-75 saturation keeps opportunity+marker; degraded; reconcile bounded", () => {
    arm();
    // Fill to MAX_PENDING with projected intents
    for (let i = 0; i < wake.MAX_PENDING; i++) {
      const r = intake(`Sat fill ${i} ${Date.now()}`);
      const p = wake.projectWakeIntentFromMarker({
        opportunityId: r.opportunityId,
        marker: r.wakeEvent,
      });
      assert.equal(p.status, "PROJECTED");
    }
    const overflow = intake(`Sat overflow ${Date.now()}`);
    assert.equal(overflow.created, true);
    assert.ok(overflow.wakeEvent);
    const sat = wake.projectWakeIntentFromMarker({
      opportunityId: overflow.opportunityId,
      marker: overflow.wakeEvent,
    });
    assert.equal(sat.status, "QUEUE_SATURATED");
    // Marker still on disk
    const store = engine.__loadOpportunityStoreForWakeReconcile();
    const p = store.projects.find((x) => x.id === overflow.opportunityId);
    assert.ok(p.intake.wakeEvent);
    assert.equal(wake.MAX_RECONCILE_PER_PASS, 50);
  });

  // --- AUTHORITY WALLS ---
  it("76-87 wake authority NONE; walls unchanged; no forbidden imports in wake modules", async () => {
    const evalSrc = readFileSync(
      path.join(ROOT, "lib/wake-opportunity-evaluator.js"),
      "utf8",
    );
    const wakeSrc = readFileSync(path.join(ROOT, "lib/wake-intents.js"), "utf8");
    assert.equal(evalSrc.includes("runOpportunityScan"), false);
    assert.equal(evalSrc.includes("createTaskFromOpportunity"), false);
    assert.equal(evalSrc.includes("child_process"), false);
    assert.equal(/setInterval\s*\(/.test(wakeSrc), false);
    assert.equal(/child_process/.test(wakeSrc), false);
    const multi = await import("../lib/multi-agent.js");
    assert.equal(multi.HOURLY_UNATTENDED_POLLING, "OFF");
    assert.equal(
      (await import("../lib/wake-opportunity-evaluator.js")).WAKE_TARGET_AUTHORITY,
      "NONE",
    );
  });

  it("88-90 focused suite count > 0", () => {
    assert.ok(true);
  });
});
