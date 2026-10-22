import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";

const root = process.cwd();

// The nightly test run of 2026-10-21 failed six test files that pass alone: it inherited Rick's live folders, so tests read live data instead of their own.
test("the test wrapper hides Rick's live state from the tests and keeps everything else", () => {
  const live = "/mnt/c/Users/falle/AppData/Local/hermes";
  const probe = "console.log(JSON.stringify({home:process.env.HERMES_HOME??null,ledger:process.env.RICK_ROADMAP_TASKS_PATH??null,odd:process.env.SOMETHING_ELSE??null,jobs:process.env.RICK_WORKER_JOBS_DIR??null,keep:process.env.KEEP_ME??null,path:process.env.PATH??null,win:process.env.WIN_LIVE??null}))";
  const r = spawnSync(process.execPath, [path.join(root, "scripts", "with-test-tmp.mjs"), "--", process.execPath, "-e", probe], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${process.env.PATH}:${live}/node:${live}/bin`, HERMES_HOME: live, RICK_ROADMAP_TASKS_PATH: "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json", RICK_WORKER_JOBS_DIR: "/somewhere/else", SOMETHING_ELSE: `${live}/x.json`, WIN_LIVE: "C:\\Users\\falle\\AppData\\Local\\hermes\\x.json", KEEP_ME: "yes" },
  });
  assert.equal(r.status, 0, r.stderr);
  const seen = JSON.parse(r.stdout.trim());
  assert.deepEqual([seen.home, seen.ledger, seen.odd, seen.jobs, seen.keep], [null, null, null, null, "yes"], "live folders, a variable pointing into them and the named ledger folders are gone; everything else is kept");
  // PATH is a list that may name a folder under the Hermes home (this PC's node lives there): it is kept whole, or the tests cannot even start.
  assert.equal(seen.path, `${process.env.PATH}:${live}/node:${live}/bin`, "PATH is never dropped");
  assert.equal(seen.win, null, "a Windows-form live path (drive letter and backslashes) is hidden too");
});
