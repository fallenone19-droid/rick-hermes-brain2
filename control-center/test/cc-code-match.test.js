import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildHealthIdentity } from "../lib/cc-code-match.js";

const OLD = "67c5ca0260a08175b892b6e4f1473f0e41660098";
const NOW = "04770d35b6a490374f9cfd1f29ae9b92d0177350";

test("a process started before the sync does not match the disk commit", () => {
  const id = buildHealthIdentity({ commit: OLD }, { commit: NOW });
  assert.equal(id.codeMatchesSynced, false);
  assert.equal(id.runningShort, "67c5ca0260a0");
  assert.equal(id.syncedShort, "04770d35b6a4");
});

test("the same full commit matches", () => {
  const id = buildHealthIdentity({ commit: NOW }, { commit: NOW });
  assert.equal(id.codeMatchesSynced, true);
});

test("a missing commit does not count as current", () => {
  const id = buildHealthIdentity({ commit: null }, { commit: NOW });
  assert.equal(id.codeMatchesSynced, false);
});

test("sync restarts only the control center node", () => {
  const sh = fs.readFileSync(
    new URL("../lib/cc-graceful-restart.sh", import.meta.url),
    "utf8",
  );
  assert.match(sh, /CC_RESTART=REFUSED/);
  assert.match(sh, /kill -TERM/);
  assert.match(sh, /rick-control-center-keepalive\.ps1/);
  const sync = fs.readFileSync(
    new URL("../../scripts/sync-hermes.ps1", import.meta.url),
    "utf8",
  );
  assert.match(sync, /cc-graceful-restart\.sh/);
});
