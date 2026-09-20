#!/usr/bin/env npx tsx
/**
 * NS-P67: Hermes SESSION mirror + structural consistency with rick session/STATE.
 * Canonical session remains rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createNightShiftSession,
  hermesSessionMirrorPath,
  loadNightShiftStatus,
  loadSessionFile,
  saveSessionFile,
  syncHermesSessionMirror,
} from "../src/lib/rick-night-shift";

const s = loadNightShiftStatus();
assert.equal(s.hourlyPolling, "OFF");
assert.ok(
  s.walls?.STAGE_605_STATUS === "COMPLETE" ||
    s.walls?.STAGE_605_STATUS === "PARKED_HUMAN",
  `STAGE_605_STATUS COMPLETE|PARKED_HUMAN, got ${s.walls?.STAGE_605_STATUS}`,
);
assert.ok(
  s.sessionStatus === "ACTIVE" ||
    s.sessionStatus === "PARKED_HUMAN_CONTINUE" ||
    s.sessionStatus === "SESSION_COMPLETE",
  `sessionStatus must be ACTIVE|PARKED_HUMAN_CONTINUE|SESSION_COMPLETE, got ${s.sessionStatus}`,
);
assert.ok(s.sessionId, "sessionId present");

const stateRick = JSON.parse(
  fs.readFileSync("rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json", "utf8"),
);
const stateHermes = JSON.parse(
  fs.readFileSync(
    ".hermes/development/night-shift/RICK_NIGHT_SHIFT_STATE.json",
    "utf8",
  ),
);
assert.equal(stateRick.runId, s.sessionId);
assert.ok(
  stateRick.NIGHT_SHIFT_STATE === "ACTIVE" ||
    stateRick.NIGHT_SHIFT_STATE === "PARKED_HUMAN_CONTINUE" ||
    stateRick.NIGHT_SHIFT_STATE === "SESSION_COMPLETE",
);
assert.ok(
  stateRick.NIGHT_SHIFT_ACTIVE === "YES" ||
    stateRick.NIGHT_SHIFT_ACTIVE === "NO",
);
assert.equal(stateRick.HOURLY_POLLING, "OFF");
assert.ok(
  stateRick.TI_D6C_STATUS === "NOT_AUTHORIZED" ||
    stateRick.TI_D6C_STATUS === "PASS",
  `TI_D6C_STATUS=${stateRick.TI_D6C_STATUS}`,
);
assert.deepEqual(stateRick, stateHermes);
assert.equal(stateRick.CURRENT_TASK_ID, s.currentTaskId);
console.log("ok  rick STATE == hermes STATE; runId == sessionId");

const sessionRick = loadSessionFile(
  "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
);
assert.ok(sessionRick);
assert.equal(sessionRick!.sessionId, s.sessionId);

const hermesSessionPath = hermesSessionMirrorPath(process.cwd());
assert.ok(
  fs.existsSync(hermesSessionPath),
  "hermes SESSION mirror must exist (.hermes/.../RICK_NIGHT_SHIFT_SESSION.json)",
);
const sessionHermes = loadSessionFile(hermesSessionPath);
assert.ok(sessionHermes);
assert.deepEqual(sessionHermes, sessionRick);
assert.equal(typeof sessionRick!.activeWorkMs, "number");
console.log("ok  hermes SESSION mirror == canonical rick SESSION");

const synced = syncHermesSessionMirror({ repoRoot: process.cwd() });
assert.equal(synced.ok, true, synced.reason);
console.log("ok  syncHermesSessionMirror refreshes hermes copy");

// saveSessionFile on canonical path auto-mirrors
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-p67-"));
const fakeRepo = path.join(dir, "repo");
fs.mkdirSync(path.join(fakeRepo, "rick/reviews/night-shift"), {
  recursive: true,
});
fs.mkdirSync(path.join(fakeRepo, ".hermes/development/night-shift"), {
  recursive: true,
});
const canon = path.join(
  fakeRepo,
  "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
);
let tmpSess = createNightShiftSession({
  sessionId: "ns_p67_mirror_test",
  sessionStart: "2026-09-19T12:00:00.000Z",
  startingMainCommit: "132754ea5960694d0c8050013bb94409157e2653",
});
const saved = saveSessionFile(canon, tmpSess);
assert.equal(saved.ok, true);
assert.ok(saved.hermesMirror, "canonical save should set hermesMirror");
const mirrored = loadSessionFile(hermesSessionMirrorPath(fakeRepo));
assert.ok(mirrored);
assert.equal(mirrored!.sessionId, "ns_p67_mirror_test");
console.log("ok  saveSessionFile auto-mirrors to hermes on canonical path");

const hermesBacklogMd = fs.readFileSync(
  ".hermes/development/night-shift/NIGHT_SHIFT_BACKLOG.md",
  "utf8",
);
assert.doesNotMatch(
  hermesBacklogMd,
  /NS-P13-001 \| Control Deck/,
  "must not rediscover NS-P13-001 as parked",
);
assert.match(hermesBacklogMd, /fp-pr-146/);
if (s.currentTaskId) {
  const tipKey = String(s.currentTaskId).replace(/-001$/, "");
  assert.match(hermesBacklogMd, new RegExp(tipKey));
}
console.log("ok  hermes BACKLOG mirrors tip; NS-P13-001 not rediscovered");

const hermesBacklogJson = JSON.parse(
  fs.readFileSync(
    ".hermes/development/night-shift/NIGHT_SHIFT_BACKLOG.json",
    "utf8",
  ),
);
assert.equal(hermesBacklogJson.sessionId, stateRick.runId);
assert.equal(hermesBacklogJson.currentTaskId, s.currentTaskId);
assert.ok(
  (hermesBacklogJson.removedAsDone || []).some((x: string) =>
    String(x).includes("NS-P13-001"),
  ),
);
console.log("ok  hermes BACKLOG.json tip == session current task");

const audit = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_STATE_CONSISTENCY_AUDIT.md",
  "utf8",
);
assert.match(audit, /PARKED_HUMAN_CONTINUE/);
console.log("ok  state consistency audit present");

const syncPs = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
assert.match(syncPs, /night-shift/i);
assert.match(syncPs, /RICK_NIGHT_SHIFT_SESSION/);
console.log("ok  sync-hermes.ps1 documents night-shift SESSION mirror");

console.log("\n=== night-shift hermes session mirror PASS ===");
console.log(
  JSON.stringify(
    {
      runId: stateRick.runId,
      active: stateRick.NIGHT_SHIFT_ACTIVE,
      tipPr: stateRick.TIP_STACK_PR,
      currentTaskId: s.currentTaskId,
      activeWorkMs: sessionRick!.activeWorkMs,
      hermesSessionMirror: hermesSessionPath,
    },
    null,
    2,
  ),
);
