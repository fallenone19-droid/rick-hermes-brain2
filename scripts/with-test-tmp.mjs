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
const child = spawn(cmd[0], cmd.slice(1), { stdio: "inherit", env: { ...process.env, TMPDIR: root, TMP: root, TEMP: root, RICK_TEST_RUN: "1" } });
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
