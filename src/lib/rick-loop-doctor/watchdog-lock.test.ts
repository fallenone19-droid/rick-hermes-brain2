import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { makeRepoWithOrigin } from "./watchdog-fixture";

const PASS = path.join(__dirname, "..", "..", "..", "scripts", "rick-watchdog-pass.sh"); // the script next to THIS test file, whatever folder the run starts in

/** A fake doctor repo: its tsx records one line per run and holds for a moment, so overlapping passes show. */
const madeRoots: string[] = [];
after(() => {
  for (const d of madeRoots) rmSync(d, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), "wd-lock-"));
  madeRoots.push(root);
  const { repo } = makeRepoWithOrigin(root);
  const bin = path.join(repo, "node_modules", ".bin");
  mkdirSync(bin, { recursive: true });
  const ran = path.join(root, "ran.txt");
  writeFileSync(path.join(bin, "tsx"), `#!/bin/bash\necho "$$" >> "${ran}"\nsleep 1\n`);
  chmodSync(path.join(bin, "tsx"), 0o755);
  const env = {
    ...process.env,
    RICK_LOOP_DOCTOR_REPO: repo,
    RICK_WATCHDOG_LOCK: path.join(root, "lock", "wd.lock"),
    HERMES_HOME: path.join(root, "hermes"),
    RICK_WATCHDOG_BUSY_EXIT: "",
  };
  const runs = () => (existsSync(ran) ? readFileSync(ran, "utf8").split("\n").filter(Boolean).length : 0);
  const log = () => {
    const f = path.join(root, "hermes", "rick-loop-doctor", "LOG.txt");
    return existsSync(f) ? readFileSync(f, "utf8") : "";
  };
  return { root, env, runs, log, lock: env.RICK_WATCHDOG_LOCK };
}

function start(env: NodeJS.ProcessEnv): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child: ChildProcess = spawn("bash", [PASS], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout?.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code, out }));
  });
}

const skipped = (text: string) => (text.match(/Another pass is running, skipped/g) || []).length;

test("two passes at the same moment, 20 times: exactly one runs, the other skips with one log line", async () => {
  for (let i = 0; i < 20; i++) {
    const f = fixture();
    const [a, b] = await Promise.all([start(f.env), start(f.env)]);
    assert.equal(f.runs(), 1, `round ${i}: ${f.runs()} runs`);
    assert.equal(skipped(f.log()), 1, `round ${i}: skip lines`);
    assert.equal([a, b].filter((r) => r.out.includes("WATCHDOG_LOCK=BUSY")).length, 1);
    assert.equal(a.code, 0);
    assert.equal(b.code, 0);
  }
});

test("the busy pass exits 75 when asked, and a later pass runs normally", async () => {
  const f = fixture();
  const first = start(f.env);
  await new Promise((r) => setTimeout(r, 300));
  const busy = await start({ ...f.env, RICK_WATCHDOG_BUSY_EXIT: "75" });
  assert.equal(busy.code, 75);
  await first;
  const later = await start(f.env);
  assert.equal(later.code, 0);
  assert.equal(f.runs(), 2);
});

test("a held lock with a live, fresh holder is not cleared", async () => {
  const f = fixture();
  mkdirSync(path.dirname(f.lock), { recursive: true });
  const holder = spawn("flock", [f.lock, "sleep", "5"], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 300));
  writeFileSync(`${f.lock}.meta`, `${holder.pid} ${Math.floor(Date.now() / 1000)}\n`);
  const r = await start(f.env);
  holder.kill();
  assert.match(r.out, /WATCHDOG_LOCK=BUSY/);
  assert.equal(f.runs(), 0);
});

test("a lock whose holder PID is dead is cleared and the pass runs", async () => {
  const f = fixture();
  mkdirSync(path.dirname(f.lock), { recursive: true });
  // A survivor still holds the old file, but the recorded owner is gone.
  const survivor = spawn("flock", [f.lock, "sleep", "20"], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 300));
  const dead = spawnSync("bash", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
  writeFileSync(`${f.lock}.meta`, `${dead} ${Math.floor(Date.now() / 1000)}\n`);
  const r = await start(f.env);
  survivor.kill();
  assert.doesNotMatch(r.out, /WATCHDOG_LOCK=BUSY/);
  assert.equal(f.runs(), 1);
  assert.match(f.log(), /Cleared a stale pass lock/);
});

test("a lock older than the limit is cleared even if the PID looks alive", async () => {
  const f = fixture();
  mkdirSync(path.dirname(f.lock), { recursive: true });
  const survivor = spawn("flock", [f.lock, "sleep", "20"], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 300));
  writeFileSync(`${f.lock}.meta`, `${survivor.pid} ${Math.floor(Date.now() / 1000) - 16 * 60}\n`);
  const r = await start(f.env);
  survivor.kill();
  assert.doesNotMatch(r.out, /WATCHDOG_LOCK=BUSY/);
  assert.equal(f.runs(), 1);
});

test("two passes racing over a stale lock: exactly one runs, 20 times", async () => {
  for (let i = 0; i < 20; i++) {
    const f = fixture();
    mkdirSync(path.dirname(f.lock), { recursive: true });
    const survivor = spawn("flock", [f.lock, "sleep", "20"], { stdio: "ignore" });
    await new Promise((r) => setTimeout(r, 150));
    const dead = spawnSync("bash", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
    writeFileSync(`${f.lock}.meta`, `${dead} ${Math.floor(Date.now() / 1000)}\n`);
    await Promise.all([start(f.env), start(f.env)]);
    survivor.kill();
    assert.equal(f.runs(), 1, `round ${i}: ${f.runs()} runs`);
  }
});
