#!/usr/bin/env npx tsx
/**
 * Continuous-controller Night Shift discovery consult smoke.
 */
import assert from "node:assert/strict";
import { consultNightShiftDiscoveryForStage } from "../src/lib/rick-development-supervisor";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

function main() {
  const done = consultNightShiftDiscoveryForStage({
    stageId: "TI-D6B",
    problemSignature: "stage605:ti-d6b-cc-schema",
  });
  assert.equal(done.skip, true);
  assert.equal(done.parkHuman, false);
  assert.equal(done.action, "SKIP_ALREADY_DONE");
  ok("TI-D6B → SKIP_ALREADY_DONE");

  const park = consultNightShiftDiscoveryForStage({ stageId: "TI-D6C" });
  assert.equal(park.skip, true);
  assert.equal(park.parkHuman, true);
  assert.equal(park.action, "PARK_HUMAN");
  ok("TI-D6C → PARK_HUMAN");

  const novel = consultNightShiftDiscoveryForStage({
    stageId: "NS-P24-001",
    problemSignature: "night_shift:controller_discovery_wire",
  });
  assert.equal(novel.skip, false);
  ok("novel stage → no skip");

  console.log("\n=== continuous-controller night-shift discovery wire smoke PASS ===");
  console.log("APPLY_IN_CODE_DISCOVERY_GUARD = PASS");
}

main();
