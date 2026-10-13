import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  assertNotStaleLedgerPath,
  isStaleLedgerPath,
  pinLiveLedgerOrThrow,
  resolveLedgerEnv,
  retireStaleLedgers,
  staleLedgerDirs,
  STALE_FOLDER_NAME,
  TOMBSTONE_TEXT,
} from "./live-ledger";

function dirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-"));
  const live = path.join(root, "brain2", ".hermes", "development");
  const stale = path.join(root, "rick-dev", ".hermes", "development");
  fs.mkdirSync(path.join(live, "worker-jobs"), { recursive: true });
  fs.mkdirSync(path.join(stale, "worker-jobs"), { recursive: true });
  fs.writeFileSync(path.join(live, "ROADMAP_TASKS.json"), '{"tasks":[]}');
  fs.writeFileSync(path.join(stale, "ROADMAP_TASKS.json"), '{"tasks":[{"task_id":"rt_old"}]}');
  fs.writeFileSync(path.join(stale, "worker-jobs", "wj_1.json"), "{}");
  fs.writeFileSync(path.join(stale, "WAITING_TASKS.json"), "{}");
  const env = { RICK_LIVE_LEDGER_DIR: live, RICK_STALE_LEDGER_DIRS: stale } as unknown as NodeJS.ProcessEnv;
  return { root, live, stale, env };
}

test("no ledger env: the live ledger is used (redirect)", () => {
  const { live, env } = dirs();
  const plan = resolveLedgerEnv(env);
  assert.equal(plan.action, "redirect");
  assert.equal(plan.pins.RICK_ROADMAP_TASKS_PATH, path.join(live, "ROADMAP_TASKS.json"));
  assert.equal(plan.pins.RICK_WORKER_JOBS_DIR, path.join(live, "worker-jobs"));
  assert.equal(plan.pins.RICK_SCHEDULER_EVENTS_DIR, path.join(live, "scheduler-events"));
  pinLiveLedgerOrThrow(env);
  assert.equal(env.RICK_ROADMAP_TASKS_PATH, path.join(live, "ROADMAP_TASKS.json"));
});

test("no ledger env and no live ledger: refuse with a clear error", () => {
  const { live, env } = dirs();
  fs.rmSync(path.join(live, "ROADMAP_TASKS.json"));
  const plan = resolveLedgerEnv(env);
  assert.equal(plan.action, "refuse");
  assert.match(plan.message, /live ledger is missing/);
  assert.throws(() => pinLiveLedgerOrThrow(env), /LEDGER_REFUSED/);
});

test("pinned to the live ledger is ok; pinned to a stale copy is refused", () => {
  const { live, stale, env } = dirs();
  const pinned = {
    ...env,
    RICK_ROADMAP_TASKS_PATH: path.join(live, "ROADMAP_TASKS.json"),
    RICK_WORKER_JOBS_DIR: path.join(live, "worker-jobs"),
    RICK_SCHEDULER_EVENTS_DIR: path.join(live, "scheduler-events"),
  };
  assert.equal(resolveLedgerEnv(pinned).action, "ok");
  const bad = { ...pinned, RICK_WORKER_JOBS_DIR: path.join(stale, "worker-jobs") };
  assert.equal(resolveLedgerEnv(bad).action, "refuse");
  assert.equal(resolveLedgerEnv({ ...pinned, RICK_ROADMAP_TASKS_PATH: path.join(stale, "x", STALE_FOLDER_NAME, "ROADMAP_TASKS.json") }).action, "refuse");
});

test("the path resolvers never hand out a stale ledger path", () => {
  const { live, stale, env } = dirs();
  assert.throws(() => assertNotStaleLedgerPath(path.join(stale, "ROADMAP_TASKS.json"), env), /STALE_LEDGER_REFUSED/);
  assert.equal(assertNotStaleLedgerPath(path.join(live, "ROADMAP_TASKS.json"), env), path.join(live, "ROADMAP_TASKS.json"));
  assert.equal(isStaleLedgerPath(path.join(live, "worker-jobs"), env), false);
  assert.equal(assertNotStaleLedgerPath(path.join(stale, "a"), { ...env, RICK_ALLOW_STALE_LEDGER: "1" }), path.join(stale, "a"));
});

test("retire moves the stale ledger into _stale_do_not_use, deletes nothing, leaves a tombstone, and is idempotent", () => {
  const { stale, env } = dirs();
  const moved = retireStaleLedgers(env, new Date("2026-10-13T20:00:00Z"));
  assert.deepEqual(moved.map((p) => path.basename(p)).sort(), ["ROADMAP_TASKS.json", "worker-jobs"]);
  const dest = path.join(stale, STALE_FOLDER_NAME, "2026-10-13T20-00-00-000Z");
  assert.ok(fs.existsSync(path.join(dest, "worker-jobs", "wj_1.json")));
  assert.match(fs.readFileSync(path.join(dest, "ROADMAP_TASKS.json"), "utf8"), /rt_old/);
  assert.ok(fs.readFileSync(path.join(stale, "ROADMAP_TASKS.json"), "utf8").startsWith(TOMBSTONE_TEXT));
  assert.ok(fs.existsSync(path.join(stale, "WAITING_TASKS.json")), "other files stay");
  assert.deepEqual(retireStaleLedgers(env), []);
  assert.throws(() => JSON.parse(fs.readFileSync(path.join(stale, "ROADMAP_TASKS.json"), "utf8")));
});

const TSX = [path.join(process.cwd(), "node_modules", ".bin", "tsx"), "/home/omni/rick-dev/node_modules/.bin/tsx"].find((p) => fs.existsSync(p));

test("doctor --ledger-check from a stale checkout with no env uses the live ledger or exits with a clear error", { skip: !TSX }, () => {
  const { live, stale, env } = dirs();
  const run = (extra: Record<string, string>, cwd: string) =>
    spawnSync(TSX!, ["--tsconfig", path.join(process.cwd(), "tsconfig.json"), path.join(process.cwd(), "scripts", "rick-loop-doctor.mts"), "--ledger-check"], {
      cwd,
      encoding: "utf8",
      env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env, ...extra },
    });
  const noEnv = run({}, stale);
  assert.equal(noEnv.status, 0, noEnv.stderr);
  assert.match(noEnv.stdout, /LEDGER_REDIRECTED to the live ledger/);
  const pinnedStale = run({ RICK_ROADMAP_TASKS_PATH: path.join(stale, "ROADMAP_TASKS.json") }, stale);
  assert.equal(pinnedStale.status, 2);
  assert.match(pinnedStale.stdout, /LEDGER_REFUSED/);
  fs.rmSync(path.join(live, "ROADMAP_TASKS.json"));
  const missing = run({}, stale);
  assert.equal(missing.status, 2);
  assert.match(missing.stdout, /live ledger is missing/);
});

test("the post-sync smoke in sync-hermes.ps1 never runs a real doctor pass", () => {
  const text = fs.readFileSync(path.join(process.cwd(), "scripts", "sync-hermes.ps1"), "utf8");
  const start = text.indexOf('Write-Host "==> POST_SYNC_SMOKE"');
  const end = text.indexOf("POST_SYNC_SMOKE=PASS", start);
  const block = text.slice(start, end);
  assert.ok(block.length > 200);
  assert.doesNotMatch(block, /"\$TSX"[^\n]*rick-loop-doctor\.mts/);
  assert.match(block, /SKIPPED_NO_REAL_PASS_AFTER_SYNC/);
});

test("with RICK_STALE_LEDGER_DIRS set, the real rick-dev paths are never touched", () => {
  const { env } = dirs();
  assert.ok(!staleLedgerDirs(env).includes("/home/omni/rick-dev/.hermes/development"));
  assert.deepEqual(staleLedgerDirs({ RICK_STALE_LEDGER_DIRS: "" } as unknown as NodeJS.ProcessEnv), []);
});
