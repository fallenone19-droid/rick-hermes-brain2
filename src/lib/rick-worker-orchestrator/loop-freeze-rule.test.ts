import assert from "node:assert/strict";
import test from "node:test";
import { LOOP_FILE_PREFIXES, loopEditAllowed } from "../rick-loop-doctor/decide";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";
import { LOOP_CHANGE_HEADING, workerLoopFreezeRule } from "./loop-freeze-rule";

test("an ordinary task's prompt lists every protected loop file and says what to do instead", () => {
  const rule = workerLoopFreezeRule("rick-morning-summary");
  for (const prefix of LOOP_FILE_PREFIXES) assert.ok(rule.includes(prefix), `lists ${prefix}`);
  assert.match(rule, /do NOT edit any of these Rick loop files/);
  assert.match(rule, new RegExp(`## ${LOOP_CHANGE_HEADING}`));
  assert.match(rule, /separate loop task/);
});

test("loop- tasks are not told to stay out (they are the ones allowed to edit the loop)", () => {
  assert.equal(workerLoopFreezeRule("loop-pr-files-table"), "");
  assert.equal(loopEditAllowed("loop-pr-files-table", ["scripts/rick-gates-ref-poll.ps1"]), true);
  assert.equal(loopEditAllowed("rick-morning-summary", ["scripts/rick-gates-ref-poll.ps1"]), false, "the doctor still refuses it");
});

test("the launch prompt carries the rule for ordinary tasks and leaves it out for loop tasks", () => {
  const ordinary = buildWorkerLaunchPrompt({ title: "Daily 8am post", roadmap_item: "rick-morning-summary", task_id: "rt_1" });
  assert.match(ordinary, /Loop files rule: do NOT edit any of these Rick loop files/);
  assert.match(ordinary, /scripts\/rick-gates-ref-poll\.ps1/);
  assert.match(ordinary, /## Files in this PR/, "the files-table rule is still there");
  const loop = buildWorkerLaunchPrompt({ title: "Fix the doctor", roadmap_item: "loop-fix-it", task_id: "rt_2" });
  assert.doesNotMatch(loop, /Loop files rule/);
});

test("install and sync scripts are loop files, but the instruction-script list stays open to workers", () => {
  for (const f of ["scripts/rick-canonical-sync.ps1", "scripts/sync-hermes.ps1", "scripts/install-rick.sh"]) {
    assert.equal(loopEditAllowed("michael-income-x", [f]), false, f);
    assert.equal(loopEditAllowed("loop-fix", [f]), true, f);
  }
  assert.equal(loopEditAllowed("michael-income-x", ["scripts/RICK_INSTRUCTION_SCRIPTS.txt", "scripts/rick-income-x.mts"]), true);
});

test("the global worker prompt is a loop file: only loop- tasks may change it", () => {
  const f = "src/lib/rick-worker-orchestrator/worker-launch-prompt.ts";
  assert.equal(loopEditAllowed("michael-income-x", [f]), false);
  assert.equal(loopEditAllowed("rick-sec-secrets", [f]), false);
  assert.equal(loopEditAllowed("loop-protect-worker-prompt", [f]), true);
  // its test and the policy files stay editable by the tasks that own them
  assert.equal(loopEditAllowed("michael-income-x", ["src/lib/rick-security/worker-secrets-policy.ts"]), true);
});
