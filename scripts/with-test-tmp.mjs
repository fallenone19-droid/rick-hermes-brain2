#!/usr/bin/env node
/**
 * Run a command with its own private temp folder, and delete that folder when the command ends.
 *   node scripts/with-test-tmp.mjs -- node --test test/*.test.js
 * Everything the tests make with os.tmpdir() / mkdtemp lands under one folder named rick-test-run-*, so a full
 * suite can no longer fill /tmp. If this wrapper itself is killed, the doctor removes the folder after six hours.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cmd = process.argv.slice(process.argv.indexOf("--") + 1);
if (process.argv.indexOf("--") < 0 || cmd.length === 0) {
  console.error("usage: with-test-tmp.mjs -- <command> [args]");
  process.exit(2);
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), "rick-test-run-"));
// Who owns this folder, so the doctor can tell a run in progress (not a leak) from one whose wrapper was killed (garbage after ten minutes).
try {
  fs.writeFileSync(path.join(root, ".owner.json"), `${JSON.stringify({ pid: process.pid, at: new Date().toISOString() })}\n`);
} catch {
  /* the six-hour sweep still applies */
}
let cleaned = false;
const clean = () => {
  if (cleaned) return;
  cleaned = true;
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    /* the doctor sweeps it later */
  }
};
// A test run must never see Rick's live state. The doctor and the watchdog export the live ledger, jobs and Hermes folders, and a test that reads the default instead of making
// its own fixture then fails (or worse, writes) depending on what is happening live: the nightly run of 2026-10-21 failed six test files that pass alone, all on live state.
// So every variable whose name is a known live-state folder, or whose value points into Rick's live folders, is removed for the test process.
const LIVE_KEYS = ["HERMES_HOME", "RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_DISCORD_HUMAN_GATE_DIR", "RICK_BRAIN_LEDGER", "RICK_DISCORD_GATE_INBOX_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_RESULTS_DIR", "RICK_WORKER_RUN_LOG_DIR", "RICK_WORKER_LAUNCH_RECORDS_DIR"];
const LIVE_VALUE = /AppData[\\/]+Local[\\/]+hermes|rick-hermes-brain2[\\/]+\.hermes/i;
// The shell's own variables are never dropped: on this PC the PATH lists a folder under the Hermes home (its node), and dropping PATH left the nightly
// run with "tsx: not found" and no test summary (2026-10-22). Any other value that points into the live folders is dropped, in Linux form (/mnt/c/...)
// or Windows form (C:\Users\...): a drive letter's colon is not a list separator.
const NEVER_SCRUB = new Set(["PATH", "HOME", "SHELL", "TMPDIR", "TMP", "TEMP", "USER", "LANG", "TERM", "NODE_OPTIONS"]);
function scrubLiveState(env) {
  const out = { ...env };
  for (const [k, v] of Object.entries(out)) {
    if (NEVER_SCRUB.has(k)) continue;
    if (LIVE_KEYS.includes(k) || (typeof v === "string" && LIVE_VALUE.test(v))) delete out[k];
  }
  return out;
}
const child = spawn(cmd[0], cmd.slice(1), { stdio: "inherit", env: { ...scrubLiveState(process.env), TMPDIR: root, TMP: root, TEMP: root, RICK_TEST_RUN: "1" } });
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => child.kill(sig));
child.on("error", (e) => {
  console.error(`with-test-tmp: could not start ${cmd[0]}: ${e.message}`);
  clean();
  process.exit(127);
});
child.on("exit", (code, signal) => {
  clean();
  process.exit(code ?? (signal ? 128 : 1));
});
process.on("exit", clean);
