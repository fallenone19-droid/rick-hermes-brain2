#!/usr/bin/env npx tsx
/** NS-P44: Hermes ↔ session ↔ backlog mirror consistency. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadNightShiftStatus } from "../src/lib/rick-night-shift/status";

const s = loadNightShiftStatus();
assert.equal(s.hourlyPolling, "OFF");
assert.equal(s.walls?.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(s.sessionStatus, "PARKED_HUMAN_CONTINUE");

const stateRick = JSON.parse(
  fs.readFileSync("rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json", "utf8"),
);
const stateHermes = JSON.parse(
  fs.readFileSync(
    ".hermes/development/night-shift/RICK_NIGHT_SHIFT_STATE.json",
    "utf8",
  ),
);
assert.equal(stateRick.runId, "night-shift__2026-09-18T22-08-54Z");
assert.equal(stateRick.NIGHT_SHIFT_STATE, "PARKED_HUMAN_CONTINUE");
assert.equal(stateRick.NIGHT_SHIFT_ACTIVE, "YES");
assert.equal(stateRick.HOURLY_POLLING, "OFF");
assert.equal(stateRick.TI_D6C_STATUS, "NOT_AUTHORIZED");
assert.equal(stateRick.session.NS_P13_001_STATUS, "COMPLETED");
assert.deepEqual(stateRick, stateHermes);
console.log("ok  rick STATE == hermes STATE (current session)");

const hermesBacklogMd = fs.readFileSync(
  ".hermes/development/night-shift/NIGHT_SHIFT_BACKLOG.md",
  "utf8",
);
assert.match(hermesBacklogMd, /NS-P43/);
assert.match(hermesBacklogMd, /#185|#184/);
assert.doesNotMatch(
  hermesBacklogMd,
  /NS-P13-001 \| Control Deck/,
  "must not rediscover NS-P13-001 as parked",
);
assert.match(hermesBacklogMd, /fp-pr-146/);
console.log("ok  hermes BACKLOG mirrors ACTIVE tip; NS-P13-001 not rediscovered");

const hermesBacklogJson = JSON.parse(
  fs.readFileSync(
    ".hermes/development/night-shift/NIGHT_SHIFT_BACKLOG.json",
    "utf8",
  ),
);
assert.equal(hermesBacklogJson.sessionId, stateRick.runId);
assert.ok(
  (hermesBacklogJson.removedAsDone || []).some((x: string) =>
    String(x).includes("NS-P13-001"),
  ),
);
console.log("ok  hermes BACKLOG.json points at canonical session");

const audit = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_STATE_CONSISTENCY_AUDIT.md",
  "utf8",
);
assert.match(audit, /NS-P44/);
assert.match(audit, /PARKED_HUMAN_CONTINUE/);
console.log("ok  state consistency audit stamped");

console.log("\n=== night-shift hermes session mirror PASS ===");
console.log(
  JSON.stringify(
    {
      runId: stateRick.runId,
      active: stateRick.NIGHT_SHIFT_ACTIVE,
      tipPr: stateRick.TIP_STACK_PR,
      currentTaskId: s.currentTaskId,
    },
    null,
    2,
  ),
);
