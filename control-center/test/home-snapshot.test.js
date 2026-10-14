import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { enableHeavySnapshot, heavySnapshotStatus, readHeavySnapshot } from "../lib/home-snapshot.js";
import { readHomeSources } from "../lib/home-data.js";
import { readLedger } from "../lib/worker-status.js";

test("page reads come from a background snapshot: instant and empty at first, filled a moment later", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cc-snap-"));
  const mirror = path.join(home, "rick-linux-mirror");
  fs.mkdirSync(mirror, { recursive: true });
  fs.writeFileSync(path.join(mirror, "HEARTBEAT.json"), JSON.stringify({ at: "2026-10-14T00:00:00Z", marker: "from-disk" }));
  const env = { ...process.env, HERMES_HOME: home, RICK_CC_PC_PROBE: "0" };

  assert.equal(heavySnapshotStatus().enabled, false);
  enableHeavySnapshot(env);
  assert.equal(heavySnapshotStatus().enabled, true);

  // Right after start there is nothing yet: the read must not wait for the disk.
  const t0 = Date.now();
  const first = readHomeSources(env);
  assert.ok(Date.now() - t0 < 500, "a page read must not wait on file reads");
  assert.deepEqual(first.tasks, []);
  assert.equal(first.heartbeat, null);
  assert.deepEqual(readLedger(env).tasks, []);

  const deadline = Date.now() + 15_000;
  while (!heavySnapshotStatus().hasValue && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  assert.equal(heavySnapshotStatus().hasValue, true, JSON.stringify(heavySnapshotStatus()));
  assert.equal(readHeavySnapshot(env).heartbeat.marker, "from-disk");
  assert.equal(readHomeSources(env).heartbeat.marker, "from-disk");
  fs.rmSync(home, { recursive: true, force: true });
  process.exit(0); // the refresh timer and worker are unref'd, but be explicit
});
