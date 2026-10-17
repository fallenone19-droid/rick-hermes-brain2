import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { FILES_TABLE_HEADING, WORKER_PR_FILES_RULE, findChangedFilesNotNamedInDescription, folderNamedAfterTask, inScopeByFilesTable, isListed, parseFilesInPr, taskWords } from "./files-in-pr";
import { findUnrelatedNewFiles } from "./plain-card-writer";

const newFile = (f: string) => `diff --git a/${f} b/${f}\nnew file mode 100644\n--- /dev/null\n+++ b/${f}\n+x`;
const edit = (f: string) => `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n+x`;
const table = (...rows: string[]) => `## Summary\nstuff\n\n## ${FILES_TABLE_HEADING}\n| Path | Why it is part of the task |\n|---|---|\n${rows.map((r) => `| ${r} | because |`).join("\n")}\n\n## Test plan\n- [x] ran it`;

test("parseFilesInPr reads backticked paths, folders and globs, and stops at the next heading", () => {
  const body = table("`./rick/income/x/README.md`", "`src/lib/rick-x/`", "`control-center/lib/x/**`", "plain/path.ts");
  assert.deepEqual(parseFilesInPr(body), ["rick/income/x/README.md", "src/lib/rick-x/", "control-center/lib/x/", "plain/path.ts"]);
  assert.deepEqual(parseFilesInPr("## Summary\nno table here\n"), []);
  assert.deepEqual(parseFilesInPr(`### files in this pr\n| \`a.ts\` | why |\n## Other\n| \`b.ts\` | not listed |`), ["a.ts"]);
  assert.equal(isListed("src/lib/rick-x/deep/file.ts", ["src/lib/rick-x/"]), true);
  assert.equal(isListed("src/lib/rick-y/file.ts", ["src/lib/rick-x/"]), false);
  assert.equal(isListed("a/b.ts", ["a/b.ts"]), true);
});

test("a folder named after the task counts; a generic folder (income, lib, rick) does not", () => {
  const words = taskWords("michael-income-activity-book-pipeline-a98beb");
  assert.equal(folderNamedAfterTask("rick/income/activity-books/README.md", words), true, "books -> book");
  assert.equal(folderNamedAfterTask("src/lib/rick-activity-books/content-words.ts", words), true);
  assert.equal(folderNamedAfterTask("rick/income/other-thing/README.md", words), false, "income alone proves nothing");
  assert.equal(folderNamedAfterTask("src/lib/rick-local-agent-adapter/adapter.ts", words), false);
});

// The three real false blocks: 584 (demos), 592 (activity books), and 591 (proposals).
const CASES = [
  {
    name: "584 local site demos",
    scope: { roadmapItem: "income-local-sites-demos", goal: "Build replacement website demos for the researched local businesses." },
    files: ["rick/income/local-sites-demos/README.md", "src/lib/rick-income-local-sites-demos/render.ts", "src/lib/rick-income-local-sites-demos/validate.ts"],
    rows: ["`rick/income/local-sites-demos/README.md`", "`src/lib/rick-income-local-sites-demos/`"],
  },
  {
    name: "591 local site proposals",
    scope: { roadmapItem: "income-local-sites-proposals", goal: "Draft proposals and a pricing test." },
    files: ["rick/income/local-sites-proposals/README.md", "src/lib/rick-income-local-sites-proposals/pricing.ts"],
    rows: ["`rick/income/local-sites-proposals/README.md`", "`src/lib/rick-income-local-sites-proposals/`"],
  },
  {
    name: "592 activity books",
    scope: { roadmapItem: "michael-income-activity-book-pipeline-a98beb", goal: "Code-generated puzzle and activity books." },
    files: ["rick/income/activity-books/README.md", "src/lib/rick-activity-books/content-words.ts", "src/lib/rick-activity-books/pipeline.ts"],
    rows: ["`rick/income/activity-books/README.md`", "`src/lib/rick-activity-books/`"],
  },
];

for (const c of CASES) {
  test(`${c.name}: flagged without the table (the old false block), in scope with it`, () => {
    const diff = [...c.files.map(newFile), edit("package.json")].join("\n");
    const before = findUnrelatedNewFiles(diff, { ...c.scope, description: "Adds the feature. Ships switched off." });
    assert.ok(before.length > 0, "documents the false block: a feature's own README or lib file is flagged with a short description");
    assert.deepEqual(findUnrelatedNewFiles(diff, { ...c.scope, description: table(...c.rows) }), []);
  });
}

test("real unrelated files are still caught, with a table and without one", () => {
  const scope = { roadmapItem: "loop-ramp-safety", goal: "Ramp safety" };
  const adapter = "src/lib/rick-worker-orchestrator/adapters/local-agent-adapter.ts";
  const diff = [edit("scripts/rick-loop-doctor.mts"), newFile(adapter)].join("\n");
  // no table
  assert.deepEqual(findUnrelatedNewFiles(diff, { ...scope, description: "A failed land resets the streak." }), [adapter]);
  // listed, but it sits in a folder that has nothing to do with the task: the list does not rescue it
  assert.deepEqual(findUnrelatedNewFiles(diff, { ...scope, description: table(`\`${adapter}\``) }), [adapter]);
  // a task-named folder, but this file is not in the table
  const feature = { roadmapItem: "income-activity-book-pipeline", goal: "Activity books" };
  const stray = "src/lib/rick-activity-books/secret-helper.ts";
  const diff2 = [newFile("src/lib/rick-activity-books/pipeline.ts"), newFile(stray)].join("\n");
  const flagged = findUnrelatedNewFiles(diff2, { ...feature, description: table("`src/lib/rick-activity-books/pipeline.ts`") });
  assert.deepEqual(flagged, [stray]);
  // inScopeByFilesTable on its own
  assert.equal(inScopeByFilesTable(stray, table("`src/lib/rick-activity-books/pipeline.ts`"), "income-activity-book-pipeline"), false);
  assert.equal(inScopeByFilesTable(stray, table("`src/lib/rick-activity-books/`"), "income-activity-book-pipeline"), true);
});

test("every changed file must be named in the description table (L-026 parked-file guard)", () => {
  const body = table("`src/lib/rick-ramp/`", "`package.json`");
  assert.deepEqual(findChangedFilesNotNamedInDescription(["src/lib/rick-ramp/caps.ts", "package.json"], body), []);
  assert.deepEqual(
    findChangedFilesNotNamedInDescription(
      ["src/lib/rick-worker-orchestrator/adapters/local-agent-adapter.ts", "src/lib/rick-ramp/caps.ts"],
      body,
    ),
    ["src/lib/rick-worker-orchestrator/adapters/local-agent-adapter.ts"],
  );
  assert.deepEqual(findChangedFilesNotNamedInDescription(["a.ts"], "no table"), ["a.ts"]);
});

test("the worker prompt carries the Files in this PR rule, and the scheduler still uses it", () => {
  assert.match(WORKER_PR_FILES_RULE, /## Files in this PR/);
  assert.match(WORKER_PR_FILES_RULE, /one row per file/);
  assert.match(WORKER_PR_FILES_RULE, /escalated as unrelated/);
  const scheduler = fs.readFileSync(path.join(process.cwd(), "src/lib/rick-worker-orchestrator/scheduler.ts"), "utf8");
  assert.match(scheduler, /\$\{WORKER_PR_FILES_RULE\}/);
});
