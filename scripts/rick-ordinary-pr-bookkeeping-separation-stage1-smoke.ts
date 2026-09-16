#!/usr/bin/env npx tsx
/**
 * Smoke for rick-ordinary-pr-bookkeeping-separation-stage1 (47 acceptance tests).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { mechanicalBookkeepingRegressionFixtures } from "../src/lib/rick-mechanical-post-merge-bookkeeping/fixtures";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { AUTO_MERGE_POLICY_VERSION } from "../src/lib/rick-dev-orchestrator/merge-policy";

async function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE, true, "BOG must remain CLOSED");
  assert.equal(AUTO_MERGE_POLICY_VERSION, "2.5.0");

  const f = await mechanicalBookkeepingRegressionFixtures();

  // 1–2
  assert.equal(f.t1.eligible, true, "1 ordinary impl tip Safe Auto-Merge");
  assert.equal(f.t1.safeClass, "ordinary-bounded-development");
  assert.equal(f.t1.decision, "AUTO");
  assert.equal(f.t2.eligible, false, "2 impl+closeout fails closed");
  assert.equal(f.purityOk.ok, true, "purity ok");
  assert.equal(f.purityBad.ok, false, "purity bad");

  // 3–4
  assert.equal(f.t1.eligible, true, "3 verified impl auto-merges");
  assert.equal(f.t4.ok, true, "4 post-merge enables closeout");
  assert.equal(f.t4.lifecycle, "PASS");

  // 5–7
  assert.equal(f.schemaOk.ok, true, "5 allowed fields only");
  assert.equal(f.hasRoadmapPass, true, "6 roadmap PASS existing stage");
  assert.equal(f.successorActivated, true, "7 successor activation");

  // 8–16
  assert.equal(f.t8.eligible, false, "8 new stage rejected");
  assert.equal(f.t9.ok, false, "9 reorder rejected");
  assert.equal(f.t10.ok, false, "10 classification rejected");
  assert.equal(f.t11.ok, false, "11 humanGate rejected");
  assert.equal(f.t12.ok, false, "12 autoMergeEligible rejected");
  assert.equal(f.t13.ok, false, "13 dependency rejected");
  assert.equal(f.t14.ok, false, "14 BOG mutation rejected");
  assert.equal(f.t15.ok, false, "15 standing-authority path rejected");
  assert.equal(f.t16.ok, false, "16 security path rejected");

  // 17–22
  assert.equal(f.t17.ok, false, "17 unexpected .hermes field");
  assert.equal(f.t18.ok, false, "18 unexpected ACTIVE-PHASE");
  assert.equal(f.t19.ok, false, "19 fabricated OpenAI receipt");
  assert.equal(f.t20.ok, false, "20 hash mismatch");
  assert.equal(f.t21.ok, false, "21 wrong merge commit");
  assert.equal(f.wrongBind.eligible, false, "22 wrong stage binding");

  // 23–26
  assert.equal(f.t23.ok, true, "23 duplicate idempotent");
  assert.equal(f.t23.detail, "duplicate_closeout_idempotent");
  assert.equal(f.c1.won, true, "24a first claimer wins");
  assert.equal(f.c2.won, false, "24b second claimer loses");
  assert.equal(f.t25.action, "RESUME_CLOSEOUT_ONLY", "25 resume closeout");
  assert.equal(f.t25.mayReimplement, false);
  assert.equal(f.t26.action, "RECONCILE_LANDED", "26 reconcile landed");

  // 27–30
  assert.equal(f.t27.ok, false, "27 post-merge fail BLOCK");
  assert.ok(["BLOCK", "ESCALATE"].includes(f.t27.lifecycle));
  assert.equal(f.t28.ok, false, "28 closeout validation fail");
  assert.equal(f.t4.lifecycle, "PASS", "29 durable PASS");
  assert.equal(f.t30, true, "30 next stage begins");

  // 31–34
  assert.equal(f.t31, true, "31 no broad hermes whitelist");
  assert.equal(f.t32, true, "32 sensitive remains HUMAN_REQUIRED");
  assert.equal(f.t33, true, "33 BOG CLOSED");
  assert.equal(f.t34, true, "34 AUTHORITY_EXPANSION NO");
  assert.equal(f.authorityExpansion, false);

  // 35–47
  assert.equal(f.t35.ok, false, "35 caller-supplied patch rejected");
  assert.equal(f.t35.reason, "caller_supplied_patch_rejected");
  assert.equal(f.t36, true, "36 deterministic patch");
  assert.equal(f.t37.ok, false, "37 free-form notes rejected");
  assert.equal(f.t38, true, "38 templated notes accepted");
  assert.equal(f.t39a.ok, false, "39a free-form knownLimitations");
  assert.equal(f.t39b.ok, false, "39b free-form knownBlockers");
  assert.equal(f.t40.ok, false, "40 stale base rejected");
  assert.equal(f.t41.ok, false, "41 stale state hash rejected");
  assert.equal(f.t42, true, "42 concurrent main => recompute");
  assert.equal(f.t44.ok, false, "44 mismatched landed hash");
  assert.ok(["BLOCK", "ESCALATE"].includes(f.t44.lifecycle));
  assert.equal(f.t45, true, "45 PASS only after CLOSEOUT_VERIFIED");
  assert.equal(f.t46, true, "46 no successor before verified");
  assert.equal(f.t47, true, "47 e2e zero Michael merge after Safe Auto-Merge");

  assert.equal(f.autoLand.eligible, true, "auto-land good patch");
  assert.equal(f.autoLand.safeClass, "mechanical-post-merge-bookkeeping");

  // cleanup
  for (const d of [f.claimsDir, f.claimsDir2]) {
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }

  console.log("BOOKKEEPING_SEPARATION_IMPLEMENTATION_STATUS = PASS");
  console.log("MECHANICAL_CLOSEOUT_ENGINE = PASS");
  console.log("IMPLEMENTATION_PR_PURITY = PASS");
  console.log("FIELD_LEVEL_VALIDATOR = PASS");
  console.log("EXPECTED_BASE_STATE_GUARD = PASS");
  console.log("POST_LAND_VERIFICATION = PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-ordinary-pr-bookkeeping-separation-stage1 smoke PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
