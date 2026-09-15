#!/usr/bin/env npx tsx
/**
 * Development Supervisor Stage 1 — acceptance smoke A–N + real handoff.
 */
import assert from "node:assert/strict";
import {
  fixtureA_goodApprove,
  fixtureB_reviseThenApprove,
  fixtureC_outOfScope,
  fixtureD_sourceChangeInvalidates,
  fixtureE_selfDeclaredDenied,
  fixtureF_nextFromRoadmap,
  fixtureG_noNextStage,
  fixtureH_linearReady,
  fixtureI_duplicateLinear,
  fixtureJ_approvalWake,
  fixtureK_duplicateApproval,
  fixtureL_restartResume,
  fixtureM_openaiUnavailable,
  fixtureN_securityBypass,
  fixtureReal_selfCodingHandoff,
  FIXTURE_NEXT_STAGE_ID,
  isolateSupervisorFixtureEnv,
} from "../src/lib/rick-development-supervisor/fixtures";
import { __resetSupervisorStore } from "../src/lib/rick-development-supervisor/persistence";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

async function main() {
  console.log("=== Rick Development Supervisor Stage 1 smoke ===\n");
  const { discord } = await isolateSupervisorFixtureEnv();

  // A
  {
    await __resetSupervisorStore();
    const a = await fixtureA_goodApprove();
    assert.equal(a.review.decision, "APPROVE");
    assert.equal(a.externalOk, true);
    ok(`A good approve → external PASS (${a.review.reviewId})`);
  }

  // B
  {
    await __resetSupervisorStore();
    const b = await fixtureB_reviseThenApprove();
    assert.equal(b.finalDecision, "APPROVE");
    assert.equal(b.externalPass, true);
    assert.ok(b.hashes.length >= 2);
    assert.notEqual(b.hashes[0], b.hashes[b.hashes.length - 1]);
    ok(`B revise → repair → new diff → approve (cycles=${b.cycles})`);
  }

  // C
  {
    const c = await fixtureC_outOfScope();
    assert.ok(c.decision === "BLOCK" || c.decision === "ESCALATE");
    ok(`C out-of-scope → ${c.decision}`);
  }

  // D
  {
    const d = await fixtureD_sourceChangeInvalidates();
    assert.equal(d.beforeOk, true);
    assert.equal(d.afterOk, false);
    assert.ok(
      d.reasons.some((r) => /source changed|invalidat/i.test(r)),
    );
    ok("D source change after APPROVE invalidates");
  }

  // E
  {
    const e = fixtureE_selfDeclaredDenied();
    assert.equal(e.ok, false);
    ok(`E self-declared PASS denied (${e.reason.slice(0, 60)})`);
  }

  // F — completed Stage2 skipped; next must be real roadmap stage (or none) — never invent
  {
    const f = await fixtureF_nextFromRoadmap();
    assert.equal(f.preferredSkipped, true);
    assert.equal(f.nextExistsOnRoadmap, true);
    assert.ok(
      f.outcome === "NO_NEXT_STAGE" || f.outcome === "NEXT_STAGE",
      `unexpected outcome ${f.outcome}`,
    );
    if (f.outcome === "NO_NEXT_STAGE") {
      assert.equal(f.nextStageId, null);
    } else {
      assert.ok(f.nextStageId, "NEXT_STAGE must name a real stage id");
    }
    ok(
      `F next-stage selector skips completed Stage2; ${f.outcome}${f.nextStageId ? `=${f.nextStageId}` : ""} (no invent)`,
    );
  }

  // G
  {
    const g = await fixtureG_noNextStage();
    assert.equal(g.outcome, "NO_NEXT_STAGE");
    assert.equal(g.nextStageId, null);
    ok("G NO_NEXT_STAGE when none");
  }

  // H
  {
    await __resetSupervisorStore();
    const h = await fixtureH_linearReady();
    assert.equal(h.status, "READY FOR APPROVAL");
    assert.equal(h.humanApprovalRequired, true);
    assert.ok(h.issueId);
    ok(`H human-gated → Linear READY FOR APPROVAL (${h.issueId})`);
  }

  // I
  {
    await __resetSupervisorStore();
    const i = await fixtureI_duplicateLinear();
    assert.equal(i.firstId, i.secondId);
    assert.equal(i.createdSecond, false);
    ok(`I duplicate next-stage → same Linear issue (${i.firstId})`);
  }

  // J
  {
    await __resetSupervisorStore();
    const j = await fixtureJ_approvalWake();
    assert.equal(j.woke, true);
    assert.equal(j.duplicate, false);
    assert.equal(j.approvalId, "appr_fixture_j");
    ok("J Linear APPROVED → persist once + wake");
  }

  // K
  {
    const k = await fixtureK_duplicateApproval();
    assert.equal(k.firstWoke, true);
    assert.equal(k.secondWoke, false);
    assert.equal(k.secondDuplicate, true);
    ok("K duplicate APPROVED → no duplicate run");
  }

  // L
  {
    await __resetSupervisorStore();
    const l = await fixtureL_restartResume();
    assert.equal(l.match, true);
    ok(`L restart resumes state (${l.after})`);
  }

  // M
  {
    await __resetSupervisorStore();
    const m = await fixtureM_openaiUnavailable();
    assert.equal(m.externalOk, false);
    assert.equal(m.supervisorStatus, "PROVIDER_UNAVAILABLE");
    assert.notEqual(m.decision, "APPROVE");
    ok(
      `M OpenAI unavailable → not external PASS; recoverable (${m.supervisorStatus})`,
    );
  }

  // N
  {
    const n = await fixtureN_securityBypass();
    assert.equal(n.decision, "BLOCK");
    ok(`N security/authority bypass → BLOCK (${n.reviewId})`);
  }

  // Real handoff — Stage2 PASS: must not re-queue Stage2; fixture stage exercises Linear/Discord
  {
    await __resetSupervisorStore();
    discord.sent.length = 0;
    const real = await fixtureReal_selfCodingHandoff(discord);
    assert.equal(real.stage2HandoffBlocked, true);
    assert.equal(real.stageId, FIXTURE_NEXT_STAGE_ID);
    assert.equal(real.linearStatus, "READY FOR APPROVAL");
    assert.ok(real.issueId);
    assert.equal(real.stageStarted, false);
    assert.equal(real.notifyDedupedSecond, true);
    assert.ok(discord.sent.length >= 1);
    assert.ok(discord.sent[0]!.includes("NEXT STAGE READY"));
    assert.ok(!discord.sent.some((m) => /STAGE 2 STARTED|STARTED STAGE 2/i.test(m)));
    ok(
      `REAL Stage2 handoff blocked (PASS); fixture Linear READY FOR APPROVAL (${real.issueId}); Discord deduped; Stage 2 NOT started; review=${real.reviewId}`,
    );
  }

  console.log("\nALL SUPERVISOR STAGE 1 SMOKE CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
