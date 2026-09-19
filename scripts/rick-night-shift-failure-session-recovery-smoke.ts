#!/usr/bin/env npx tsx
/**
 * Failure fixtures → session recovery integration smoke (Phase 4/8).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  allFailureModeKinds,
  applyFailureFixtureToSession,
  buildFailureFixture,
  createNightShiftSession,
  runFailureRecoveryMatrix,
  seedRunningTaskForRecovery,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const nowMs = Date.parse("2026-09-18T22:40:00.000Z");
  let session = createNightShiftSession({
    sessionId: "ns_failure_recovery",
    sessionStart: "2026-09-18T22:08:54.000Z",
    startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
  });

  // crash_after_claim → RESUME same owner
  session = seedRunningTaskForRecovery(session, {
    taskId: "NS-CRASH-CLAIM",
    workerId: "nsw_crash1",
    nowMs,
  });
  const crash = applyFailureFixtureToSession(
    session,
    buildFailureFixture("crash_after_claim", "NS-CRASH-CLAIM"),
    { nowMs: nowMs + 1000 },
  );
  assert.equal(crash.action, "RESUME");
  assert.equal(crash.blindRetry, false);
  assert.equal(crash.ok, true);
  ok("crash_after_claim → RESUME same owner (no duplicate spawn)");

  // lost_worker → reclaim → READY
  session = seedRunningTaskForRecovery(crash.state, {
    taskId: "NS-LOST",
    workerId: "nsw_lost1",
    nowMs,
  });
  const lost = applyFailureFixtureToSession(
    session,
    buildFailureFixture("lost_worker", "NS-LOST"),
    { nowMs: nowMs + 120_000 },
  );
  assert.equal(lost.action, "RESUME");
  assert.equal(lost.ok, true);
  assert.equal(
    lost.state.tasks.find((t) => t.taskId === "NS-LOST")?.state,
    "READY",
  );
  ok("lost_worker → reclaim → READY");

  // merge_conflict → REPAIR
  session = seedRunningTaskForRecovery(lost.state, {
    taskId: "NS-MC",
    workerId: "nsw_mc1",
    nowMs,
  });
  const mc = applyFailureFixtureToSession(
    session,
    buildFailureFixture("merge_conflict", "NS-MC"),
    { nowMs },
  );
  assert.equal(mc.action, "REPAIR");
  assert.equal(
    mc.state.tasks.find((t) => t.taskId === "NS-MC")?.state,
    "REPAIRING",
  );
  ok("merge_conflict → REPAIR same candidate");

  // partial_write → discard temp + REPAIR
  session = seedRunningTaskForRecovery(mc.state, {
    taskId: "NS-PW",
    workerId: "nsw_pw1",
    nowMs,
  });
  const pwFixture = buildFailureFixture("partial_write", "NS-PW");
  const tempPath = String(pwFixture.checkpoint.tempPath);
  fs.mkdirSync(path.dirname(tempPath), { recursive: true });
  fs.writeFileSync(tempPath, "partial", "utf8");
  assert.ok(fs.existsSync(tempPath));
  const pw = applyFailureFixtureToSession(session, pwFixture, { nowMs });
  assert.equal(pw.action, "REPAIR");
  assert.equal(pw.ok, true);
  assert.equal(fs.existsSync(tempPath), false);
  assert.equal(
    pw.state.tasks.find((t) => t.taskId === "NS-PW")?.state,
    "REPAIRING",
  );
  ok("partial_write → discard temp + REPAIR");

  // unknown_effect → RECONCILE_REQUIRED (no blind retry)
  const unk = applyFailureFixtureToSession(
    pw.state,
    buildFailureFixture("unknown_effect", "NS-PW"),
    { nowMs },
  );
  assert.equal(unk.action, "RECONCILE_REQUIRED");
  assert.equal(unk.reconcileRequired, true);
  assert.equal(unk.blindRetry, false);
  assert.equal(
    unk.state.tasks.find((t) => t.taskId === "NS-PW")?.state,
    "FAILED_REQUIRES_HUMAN",
  );
  ok("unknown_effect → RECONCILE_REQUIRED (no blind retry)");

  // duplicate_event idempotent
  session = seedRunningTaskForRecovery(unk.state, {
    taskId: "NS-DUP",
    workerId: "nsw_dup1",
    nowMs,
  });
  const dup = applyFailureFixtureToSession(
    session,
    buildFailureFixture("duplicate_event", "NS-DUP"),
    { nowMs },
  );
  assert.equal(dup.ok, true);
  assert.equal(dup.blindRetry, false);
  ok("duplicate_event → idempotent ignore");

  // stale_hash halt
  const stale = applyFailureFixtureToSession(
    dup.state,
    buildFailureFixture("stale_hash", "NS-STALE-HASH"),
    { nowMs },
  );
  assert.equal(stale.action, "HALT_RETRY");
  assert.equal(stale.ok, true);
  ok("stale_hash → HALT_RETRY (hash gate fails)");

  // Soft-path kinds that previously only rode the matrix
  session = seedRunningTaskForRecovery(stale.state, {
    taskId: "NS-IR",
    workerId: "nsw_ir1",
    nowMs,
  });
  const ir = applyFailureFixtureToSession(
    session,
    buildFailureFixture("invalid_receipt", "NS-IR"),
    { nowMs },
  );
  assert.equal(ir.action, "HALT_RETRY");
  assert.equal(ir.ok, true);
  assert.equal(ir.blindRetry, false);
  assert.match(
    String(
      ir.state.tasks.find((t) => t.taskId === "NS-IR")?.diagnostics?.join(",") ||
        "",
    ),
    /invalid_receipt:bad/,
  );
  ok("invalid_receipt → HALT_RETRY + diagnostics (not PASS)");

  session = seedRunningTaskForRecovery(ir.state, {
    taskId: "NS-OAI",
    workerId: "nsw_oai1",
    nowMs,
  });
  const oai = applyFailureFixtureToSession(
    session,
    buildFailureFixture("openai_timeout", "NS-OAI"),
    { nowMs },
  );
  assert.equal(oai.action, "RESUME");
  assert.equal(oai.ok, true);
  assert.ok(
    oai.state.events.some((e) => e.detail.includes("resume_after_openai_timeout")),
  );
  ok("openai_timeout → RESUME from review checkpoint (no spawn)");

  session = seedRunningTaskForRecovery(oai.state, {
    taskId: "NS-API",
    workerId: "nsw_api1",
    nowMs,
  });
  const api = applyFailureFixtureToSession(
    session,
    buildFailureFixture("api_timeout", "NS-API"),
    { nowMs },
  );
  assert.equal(api.action, "RESUME");
  assert.ok(
    api.state.events.some((e) => e.detail.includes("resume_after_api_timeout")),
  );
  ok("api_timeout → RESUME from last durable event");

  const corr = applyFailureFixtureToSession(
    api.state,
    buildFailureFixture("corrupted_state", "NS-API"),
    { nowMs },
  );
  assert.equal(corr.action, "RECONCILE_REQUIRED");
  assert.equal(corr.reconcileRequired, true);
  assert.equal(
    corr.state.tasks.find((t) => t.taskId === "NS-API")?.state,
    "FAILED_REQUIRES_HUMAN",
  );
  ok("corrupted_state → RECONCILE_REQUIRED");

  const rec = applyFailureFixtureToSession(
    corr.state,
    buildFailureFixture("reconcile_required", "NS-REC"),
    { nowMs },
  );
  assert.equal(rec.action, "RECONCILE_REQUIRED");
  assert.equal(rec.blindRetry, false);
  ok("reconcile_required → stop autonomous mutation");

  // Portable partial path uses os.tmpdir()
  const pwPortable = buildFailureFixture("partial_write", "NS-PW-PORT");
  assert.equal(
    String(pwPortable.checkpoint.tempPath),
    path.join(os.tmpdir(), "ns_NS-PW-PORT.partial"),
  );
  ok("partial_write tempPath uses os.tmpdir (portable)");

  // Full matrix — no blind retries
  const fresh = createNightShiftSession({
    sessionId: "ns_failure_matrix",
    sessionStart: "2026-09-18T22:08:54.000Z",
    startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
  });
  const matrix = runFailureRecoveryMatrix(fresh, allFailureModeKinds(), {
    taskIdPrefix: "NS-FX",
    nowMs,
  });
  assert.equal(matrix.allOk, true);
  assert.equal(matrix.anyReconcile, true);
  assert.equal(matrix.results.length, 15);
  for (const r of matrix.results) {
    assert.equal(r.result.blindRetry, false, r.kind);
  }
  const byKind = Object.fromEntries(
    matrix.results.map((r) => [r.kind, r.result.action]),
  );
  assert.equal(byKind.invalid_receipt, "HALT_RETRY");
  assert.equal(byKind.openai_timeout, "RESUME");
  assert.equal(byKind.api_timeout, "RESUME");
  assert.equal(byKind.corrupted_state, "RECONCILE_REQUIRED");
  assert.equal(byKind.reconcile_required, "RECONCILE_REQUIRED");
  assert.equal(byKind.crash_after_approve, "RESUME");
  assert.equal(byKind.crash_before_fingerprint, "RESUME");
  assert.equal(byKind.crash_during_handoff, "REPAIR");
  ok("15-kind recovery matrix — deep action assertions");

  console.log(`\n=== night-shift failure-session-recovery smoke PASS (${passed}) ===`);
  console.log("FAILURE_SESSION_RECOVERY = PASS");
  console.log("NO_BLIND_RETRY = PASS");
  console.log("RECONCILE_REQUIRED = PASS");
}

main();
