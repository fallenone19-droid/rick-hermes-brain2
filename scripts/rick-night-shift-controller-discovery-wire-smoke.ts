#!/usr/bin/env npx tsx
/**
 * Continuous-controller Night Shift discovery consult + park-continue smoke.
 */
import assert from "node:assert/strict";
import {
  consultNightShiftDiscoveryForStage,
  nightShiftDiscoveryDisposition,
} from "../src/lib/rick-development-supervisor";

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
  const doneDisp = nightShiftDiscoveryDisposition(done);
  assert.equal(doneDisp.skipSpawn, true);
  assert.equal(doneDisp.interrupted, false);
  assert.equal(doneDisp.continued, true);
  ok("TI-D6B → SKIP_ALREADY_DONE + continue");

  const park = consultNightShiftDiscoveryForStage({ stageId: "TI-D6C" });
  assert.equal(park.skip, true);
  assert.equal(park.parkHuman, true);
  assert.equal(park.action, "PARK_HUMAN");
  const parkDisp = nightShiftDiscoveryDisposition(park);
  assert.equal(parkDisp.skipSpawn, true);
  assert.equal(parkDisp.interrupted, false);
  assert.equal(parkDisp.continued, true);
  assert.equal(parkDisp.recordParkLimitation, true);
  assert.match(parkDisp.detail, /PARK_HUMAN \(continue\)/);
  ok("TI-D6C → PARK_HUMAN does NOT interrupt (park-and-continue)");

  const novel = consultNightShiftDiscoveryForStage({
    stageId: "NS-P25-001",
    problemSignature: "night_shift:park_continue_wire",
  });
  assert.equal(novel.skip, false);
  const novelDisp = nightShiftDiscoveryDisposition(novel);
  assert.equal(novelDisp.skipSpawn, false);
  ok("novel stage → no skip");

  console.log("\n=== continuous-controller night-shift discovery wire smoke PASS ===");
  console.log("APPLY_IN_CODE_DISCOVERY_GUARD = PASS");
  console.log("PARK_HUMAN_CONTINUE = PASS");
}

main();
