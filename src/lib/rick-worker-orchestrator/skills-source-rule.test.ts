import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { SKILLS_FOLDER, WORKER_SKILLS_SOURCE_RULE } from "./skills-source-rule";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";

test("the rule points at the repo skills folder and says merge, not parallel notes", () => {
  assert.ok(WORKER_SKILLS_SOURCE_RULE.includes(SKILLS_FOLDER));
  assert.match(WORKER_SKILLS_SOURCE_RULE, /MERGE your findings/);
  assert.match(WORKER_SKILLS_SOURCE_RULE, /Do not create a second note/);
});

test("every worker launch prompt carries it", () => {
  const prompt = buildWorkerLaunchPrompt({ title: "Any task", roadmap_item: "income-anything", task_id: "rt_1" });
  assert.ok(prompt.includes("Skill notes rule:"));
});

test("the playbooks the rule names exist in the repo", () => {
  for (const f of ["README.md", "_SKILL-NOTE-TEMPLATE.md", "research-method.md", "etsy-digital.md", "local-business.md", "websites.md"]) {
    assert.ok(existsSync(path.join(process.cwd(), SKILLS_FOLDER, f)), f);
  }
});
