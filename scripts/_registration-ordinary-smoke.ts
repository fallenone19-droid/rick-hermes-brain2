/**
 * Registration / pre-impl smoke for stages not yet implemented.
 * PASS when stage is registered ordinary and BOG stays closed.
 * Does NOT claim product capabilities are implemented.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import { loadStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";

export async function registrationSmoke(stageId: string, label: string) {
  assert.equal(BUSINESS_OPERATIONS_GATE, true, "BOG must remain CLOSED");
  assert.ok(
    !fs.existsSync("src/lib/rick-business-operations-gate"),
    "BOG must not be implemented",
  );
  assert.ok(
    fs.existsSync(`.hermes/development/stages/${stageId}.json`),
    "stage spec missing",
  );
  const roadmap = await ensureCanonicalRoadmap();
  const stage = getStage(roadmap, stageId);
  assert.ok(stage, "stage missing from roadmap");
  assert.equal(String(stage.status), "PLANNED");
  assert.equal(stage.humanGate, false);
  assert.equal(stage.autoMergeEligible, true);
  const spec = await loadStageSpec(stageId);
  const c = classifyStandingAuthority({ stage, stageSpec: spec });
  assert.equal(c.class, "ORDINARY_DEVELOPMENT", c.blockers.join(","));
  const bog = getStage(roadmap, "rick-business-operations-gate-stage1");
  assert.ok(bog);
  assert.equal(bog.humanGate, true);
  assert.equal(bog.autoMergeEligible, false);
  console.log(`${label}: REGISTRATION PASS`);
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log(`\nok  ${stageId} registration smoke PASS`);
}
