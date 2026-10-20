import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { writeLadder } from "../rick-loop-doctor/trust-ladder";
import { LOOP_FILE_PREFIXES, loopEditAllowed, type LoopEditor } from "../rick-loop-doctor/decide";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";
import { LOOP_CHANGE_HEADING, workerLoopFreezeRule } from "./loop-freeze-rule";

const claude = (level = 1): LoopEditor => ({ branch: "claude/fix", manual: true, level });
const worker = (level = 1): LoopEditor => ({ branch: "cursor/fix", manual: true, level });

test("an ordinary task's prompt lists every protected loop file and says what to do instead", () => {
  const rule = workerLoopFreezeRule("rick-morning-summary", 1);
  for (const prefix of LOOP_FILE_PREFIXES) assert.ok(rule.includes(prefix), `lists ${prefix}`);
  assert.match(rule, /do NOT edit any of these Rick loop files/);
  assert.match(rule, new RegExp(`## ${LOOP_CHANGE_HEADING}`));
  assert.match(rule, /separate loop task/);
});

test("a loop- task is told to stay out unless the trust ladder is at Level 2 or higher (the name alone is not enough)", () => {
  assert.notEqual(workerLoopFreezeRule("loop-pr-files-table", 0), "");
  assert.notEqual(workerLoopFreezeRule("loop-pr-files-table", 1), "");
  assert.equal(workerLoopFreezeRule("loop-pr-files-table", 2), "");
  assert.equal(workerLoopFreezeRule("loop-pr-files-table", 3), "");
  assert.notEqual(workerLoopFreezeRule("rick-morning-summary", 3), "", "an ordinary task is told even at Level 3");
  assert.equal(loopEditAllowed("loop-pr-files-table", ["scripts/rick-gates-ref-poll.ps1"], claude()), true);
  assert.equal(loopEditAllowed("rick-morning-summary", ["scripts/rick-gates-ref-poll.ps1"], claude()), false, "the doctor still refuses it");
});

test("the trust ladder decides who may edit loop files: Claude Code always, a worker only from Level 2, whatever the task is called", () => {
  const f = ["scripts/rick-gates-ref-poll.ps1"];
  for (const level of [0, 1]) {
    assert.equal(loopEditAllowed("loop-fix", f, worker(level)), false, `a worker's loop-* pull request at Level ${level}`);
    assert.equal(loopEditAllowed("loop-fix", f, { branch: "cursor/fix", manual: false, level }), false, "in the automatic pass too");
    assert.equal(loopEditAllowed("loop-fix", f, { branch: "loop-by-job", manual: false, level }), false, "any non-claude branch in the automatic pass is a worker's");
  }
  for (const level of [2, 3]) assert.equal(loopEditAllowed("loop-fix", f, worker(level)), true, `Level ${level}`);
  for (const level of [0, 1, 2, 3]) assert.equal(loopEditAllowed("loop-fix", f, claude(level)), true, `Claude Code at Level ${level}`);
  assert.equal(loopEditAllowed("rick-income-x", f, worker(3)), false, "an ordinary task never edits the loop, even at Level 3");
  assert.equal(loopEditAllowed("rick-income-x", ["src/a.ts"], worker(0)), true, "no loop file touched: nothing to decide");
});

test("the launch prompt carries the rule for ordinary tasks and leaves it out for loop tasks", () => {
  const ordinary = buildWorkerLaunchPrompt({ title: "Daily 8am post", roadmap_item: "rick-morning-summary", task_id: "rt_1" });
  assert.match(ordinary, /Loop files rule: do NOT edit any of these Rick loop files/);
  assert.match(ordinary, /scripts\/rick-gates-ref-poll\.ps1/);
  assert.match(ordinary, /## Files in this PR/, "the files-table rule is still there");
  const loop = buildWorkerLaunchPrompt({ title: "Fix the doctor", roadmap_item: "loop-fix-it", task_id: "rt_2" });
  assert.match(loop, /Loop files rule/, "no ladder file: Level 0, so a loop- task is told to stay out too");
  const home = mkdtempSync(path.join(tmpdir(), "rick-lfr-"));
  const before = process.env.HERMES_HOME;
  try {
    process.env.HERMES_HOME = home;
    writeLadder(home, { level: 2, streak: 0, proposed: null, history: [] });
    assert.doesNotMatch(buildWorkerLaunchPrompt({ title: "Fix the doctor", roadmap_item: "loop-fix-it", task_id: "rt_2" }), /Loop files rule/, "Level 2: a loop- task may edit the loop");
    assert.match(buildWorkerLaunchPrompt({ title: "Daily 8am post", roadmap_item: "rick-morning-summary", task_id: "rt_1" }), /Loop files rule/);
  } finally {
    if (before === undefined) delete process.env.HERMES_HOME; else process.env.HERMES_HOME = before;
    rmSync(home, { recursive: true, force: true });
  }
});

test("install and sync scripts are loop files, but the instruction-script list stays open to workers", () => {
  for (const f of ["scripts/rick-canonical-sync.ps1", "scripts/sync-hermes.ps1", "scripts/install-rick.sh"]) {
    assert.equal(loopEditAllowed("michael-income-x", [f], claude()), false, f);
    assert.equal(loopEditAllowed("loop-fix", [f], claude()), true, f);
  }
  assert.equal(loopEditAllowed("michael-income-x", ["scripts/RICK_INSTRUCTION_SCRIPTS.txt", "scripts/rick-income-x.mts"], worker(0)), true);
});

test("the global worker prompt is a loop file: only loop- tasks may change it", () => {
  const f = "src/lib/rick-worker-orchestrator/worker-launch-prompt.ts";
  assert.equal(loopEditAllowed("michael-income-x", [f], claude()), false);
  assert.equal(loopEditAllowed("rick-sec-secrets", [f], claude()), false);
  assert.equal(loopEditAllowed("loop-protect-worker-prompt", [f], claude()), true);
  // its test and the policy files stay editable by the tasks that own them
  assert.equal(loopEditAllowed("michael-income-x", ["src/lib/rick-security/worker-secrets-policy.ts"], worker(0)), true);
});
