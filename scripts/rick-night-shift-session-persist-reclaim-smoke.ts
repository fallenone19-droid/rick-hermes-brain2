#!/usr/bin/env npx tsx
/**
 * Session persist + cross-process reclaim smoke (Phase 3/4).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createNightShiftSession,
  reloadSessionAndReclaim,
  saveSessionFile,
  loadSessionFile,
  seedRunningTaskForRecovery,
  reclaimAbandonedWorkersAndPersist,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-persist-"));
  const file = path.join(dir, "RICK_NIGHT_SHIFT_SESSION.json");
  const nowMs = Date.parse("2026-09-18T21:00:00.000Z");

  let session = createNightShiftSession({
    sessionId: "ns_persist",
    sessionStart: "2026-09-18T22:08:54.000Z",
    startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
  });
  session = seedRunningTaskForRecovery(session, {
    taskId: "NS-PERSIST-CRASH",
    workerId: "nsw_persist",
    nowMs,
    leaseMs: 1_000,
  });
  const saved = saveSessionFile(file, session);
  assert.equal(saved.ok, true);
  ok("saveSessionFile atomic write");

  const loaded = loadSessionFile(file);
  assert.ok(loaded);
  assert.equal(loaded!.sessionId, "ns_persist");
  assert.equal(
    loaded!.tasks.find((t) => t.taskId === "NS-PERSIST-CRASH")?.state,
    "RUNNING",
  );
  ok("loadSessionFile round-trip");

  // Simulate crash + restart later — reclaim stale lease from durable file
  const reloaded = reloadSessionAndReclaim({
    filePath: file,
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
  });
  assert.equal(reloaded.ok, true, reloaded.reason);
  assert.ok(reloaded.reclaimed.includes("NS-PERSIST-CRASH"));
  assert.equal(
    reloaded.session!.tasks.find((t) => t.taskId === "NS-PERSIST-CRASH")
      ?.state,
    "READY",
  );
  const again = loadSessionFile(file);
  assert.equal(
    again!.tasks.find((t) => t.taskId === "NS-PERSIST-CRASH")?.state,
    "READY",
  );
  ok("reloadSessionAndReclaim persists READY after crash");

  const missing = reloadSessionAndReclaim({
    filePath: path.join(dir, "missing.json"),
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, "session_missing_or_corrupt");
  ok("missing session → fail closed");

  // Corrupt file
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(bad, "{not json", "utf8");
  assert.equal(loadSessionFile(bad), null);
  ok("corrupt JSON → null (no throw)");

  // reclaimAbandonedWorkersAndPersist memory + file
  let s2 = createNightShiftSession({
    sessionId: "ns_persist2",
    sessionStart: "2026-09-18T22:08:54.000Z",
    startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
  });
  s2 = seedRunningTaskForRecovery(s2, {
    taskId: "NS-HOOK",
    workerId: "nsw_hook",
    nowMs,
    leaseMs: 1_000,
  });
  const file2 = path.join(dir, "hook.json");
  const memOnly = reclaimAbandonedWorkersAndPersist({
    session: s2,
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
  });
  assert.equal(memOnly.saved, false);
  assert.ok(memOnly.reclaimed.includes("NS-HOOK"));
  ok("reclaimAbandonedWorkersAndPersist memory-only");

  saveSessionFile(file2, s2);
  const withFile = reclaimAbandonedWorkersAndPersist({
    session: s2,
    filePath: file2,
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
  });
  assert.equal(withFile.saved, true);
  assert.ok(withFile.reclaimed.includes("NS-HOOK"));
  assert.equal(
    loadSessionFile(file2)!.tasks.find((t) => t.taskId === "NS-HOOK")?.state,
    "READY",
  );
  ok("reclaimAbandonedWorkersAndPersist saves READY");

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n=== night-shift session-persist-reclaim smoke PASS (${passed}) ===`);
  console.log("SESSION_PERSIST = PASS");
  console.log("CRASH_RECLAIM_ACROSS_PROCESS = PASS");
}

main();
