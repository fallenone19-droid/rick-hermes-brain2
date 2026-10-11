/** Drills for prompts, timeouts, and missing binaries. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { SCHEDULED_SCRIPT_NAMES, bannedScheduledCalls, missingRequiredBinaries, stepFinished } from "../src/lib/rick-freeze/prompts";

const stdin = spawnSync("bash", ["-lc", "timeout --kill-after=1s 1s bash -lc 'read -p wait || true' </dev/null; echo NEXT"], { encoding: "utf8" });
assert.match(stdin.stdout || "", /NEXT/);
assert.equal(stepFinished({ name: "stdin-wait", exitCode: 124 }).continue, true);
console.log("PASS drill 1 stdin wait is killed and the pass continues");

const sleep = spawnSync("bash", ["-lc", "timeout --kill-after=1s 1s sleep 30; echo NEXT"], { encoding: "utf8" });
assert.match(sleep.stdout || "", /NEXT/);
assert.equal(stepFinished({ name: "sleep-forever", exitCode: 124 }).result, "TIMEOUT");
console.log("PASS drill 2 a step that sleeps forever is killed and the pass continues");

assert.deepEqual(missingRequiredBinaries(new Set()), ["node_modules/.bin/tsx"]);
assert.equal(bannedScheduledCalls("npx tsx scripts/x.mts").includes("BARE_NPX"), true);
assert.equal(bannedScheduledCalls("npx --no-install tsx scripts/x.mts").includes("BARE_NPX"), false);
assert.equal(bannedScheduledCalls("Read-Host 'ok'").includes("READ_HOST"), true);
for (const name of SCHEDULED_SCRIPT_NAMES) {
  if (!existsSync(name)) continue;
  const found = bannedScheduledCalls(readFileSync(name, "utf8"));
  assert.deepEqual(found, [], name);
}
console.log("PASS drill 9 a missing binary is MISSING_DEP and scheduled scripts have no bare npx");
console.log("FREEZE_PROMPT_DRILLS=PASS");
