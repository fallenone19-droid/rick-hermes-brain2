import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const PASS = path.join(process.cwd(), "scripts", "rick-watchdog-pass.sh");

/** A fake doctor repo, a fake `git` that hangs on fetch, and a fake tsx (the doctor). */
function fixture(opts: { doctorSleep: number }) {
  const root = mkdtempSync(path.join(os.tmpdir(), "wd-to-"));
  const repo = path.join(root, "repo");
  const bin = path.join(repo, "node_modules", ".bin");
  const shim = path.join(root, "shim");
  mkdirSync(bin, { recursive: true });
  mkdirSync(shim, { recursive: true });
  writeFileSync(path.join(bin, "tsx"), `#!/bin/bash\necho DOCTOR_RAN\nsleep ${opts.doctorSleep}\n`);
  chmodSync(path.join(bin, "tsx"), 0o755);
  // git: the repo "has" origin/main, fetch hangs, worktree add fails (so the pass falls back to the repo itself)
  writeFileSync(
    path.join(shim, "git"),
    `#!/bin/bash\nargs="$*"\ncase "$args" in\n  *rev-parse*) exit 0 ;;\n  *fetch*) sleep 60 ;;\n  *"worktree remove"*) exit 0 ;;\n  *"worktree add"*) exit 1 ;;\nesac\nexit 0\n`,
  );
  chmodSync(path.join(shim, "git"), 0o755);
  const env = {
    PATH: `${shim}:${process.env.PATH}`,
    HOME: process.env.HOME,
    RICK_LOOP_DOCTOR_REPO: repo,
    RICK_WATCHDOG_LOCK: path.join(root, "lock", "wd.lock"),
    HERMES_HOME: path.join(root, "hermes"),
    RICK_PASS_FETCH_TIMEOUT_SEC: "2",
    RICK_PASS_WORKTREE_TIMEOUT_SEC: "2",
    RICK_PASS_DOCTOR_TIMEOUT_SEC: "3",
  } as unknown as NodeJS.ProcessEnv;
  return { root, env };
}

function run(env: NodeJS.ProcessEnv): Promise<{ code: number | null; out: string; ms: number }> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn("bash", [PASS], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout?.on("data", (d) => (out += d));
    child.stderr?.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code, out, ms: Date.now() - started }));
  });
}

test("a hung git fetch is cut off, the pass says so and still runs the doctor", async () => {
  const f = fixture({ doctorSleep: 0 });
  const r = await run(f.env);
  assert.match(r.out, /FETCH_SKIPPED=origin main/);
  assert.match(r.out, /DOCTOR_RAN/);
  assert.match(r.out, /STEP_OK=doctor/);
  assert.equal(r.code, 0);
  assert.ok(r.ms < 20_000, `took ${r.ms}ms`);
});

test("a hung doctor is stopped at its limit: STEP_TIMEOUT, a FAIL heartbeat, exit 1, and the lock is free again", async () => {
  const f = fixture({ doctorSleep: 60 });
  const r = await run(f.env);
  assert.match(r.out, /STEP_TIMEOUT=doctor/);
  assert.match(r.out, /HEARTBEAT=FAIL/);
  assert.equal(r.code, 1);
  assert.ok(r.ms < 25_000, `took ${r.ms}ms`);
  const beat = JSON.parse(readFileSync(path.join(f.root, "hermes", "rick-linux-mirror", "HEARTBEAT.json"), "utf8"));
  assert.equal(beat.result, "FAIL");
  assert.equal(beat.steps[0].result, "TIMEOUT");
  // the next pass is not blocked by the one that timed out
  const next = await run({ ...f.env, RICK_PASS_DOCTOR_TIMEOUT_SEC: "20", PATH: f.env.PATH });
  assert.doesNotMatch(next.out, /WATCHDOG_LOCK=BUSY/);
  assert.ok(existsSync(f.env.RICK_WATCHDOG_LOCK as string));
});
