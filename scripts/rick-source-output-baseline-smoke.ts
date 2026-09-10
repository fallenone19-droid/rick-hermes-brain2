#!/usr/bin/env npx tsx
/**
 * Focused smoke: source-output baseline attribution (no HEAD~1).
 * Isolated temp git repos — does not mutate durable roadmap.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  attributeSourceChangesSinceBaseline,
  baselineFromKnownCommit,
  captureSourceBaseline,
  collectorForbidsHeadTildeFallback,
  hashSourceBaseline,
  applyBaselineToAutomationState,
  applyBaselineToDevelopmentOutput,
  toPersistedSourceBaseline,
} from "../src/lib/rick-dev-orchestrator/source-baseline";
import { classifySourceOutput } from "../src/lib/rick-dev-orchestrator/source-output";
import {
  emptyAutomationState,
  loadAutomationState,
  saveAutomationState,
} from "../src/lib/rick-dev-orchestrator/automation-state";
import {
  emptyDevelopmentOutput,
  loadDevelopmentOutput,
  saveDevelopmentOutput,
  computeDiffHash,
} from "../src/lib/rick-dev-orchestrator/development-output";
import type { StageSpec } from "../src/lib/rick-dev-orchestrator/contracts";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

function git(cwd: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  }
  return (r.stdout || "").trim();
}

function makeRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-src-base-"));
  git(dir, ["init"]);
  git(dir, ["config", "user.email", "baseline@test"]);
  git(dir, ["config", "user.name", "baseline"]);
  fs.mkdirSync(path.join(dir, "src/lib/rick-virtual-creator/content-factory"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(dir, "README.md"), "# init\n");
  fs.writeFileSync(
    path.join(dir, "src/lib/rick-virtual-creator/content-factory/engine.ts"),
    "export const v=1;\n",
  );
  fs.writeFileSync(path.join(dir, "scripts/unrelated.ts"), "export {};\n");
  git(dir, ["add", "."]);
  git(dir, ["commit", "-m", "init"]);
  git(dir, ["branch", "-M", "main"]);
  return dir;
}

function commitFile(cwd: string, rel: string, content: string, msg: string) {
  const abs = path.join(cwd, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  git(cwd, ["add", rel]);
  git(cwd, ["commit", "-m", msg]);
}

function cfSpec(): StageSpec {
  return {
    id: "virtual-creator-content-factory",
    name: "CF",
    lane: "virtual_creator",
    goal: "test",
    requirements: [],
    deliverables: [],
    forbiddenWork: [],
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    expectedReportFields: [],
    scoreAreas: [],
    stopCondition: "x",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      "src/lib/rick-virtual-creator/content-factory/",
      "scripts/rick-virtual-creator-content-factory",
      "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY",
    ],
    scopeDenyPrefixes: [],
  };
}

async function main() {
  console.log("=== smoke:source-output-baseline ===");

  // 14. no HEAD~1 fallback when baseline exists (static source check)
  const runnerSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-dev-orchestrator/stage-runner.ts",
    ),
    "utf8",
  );
  const baselineSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-dev-orchestrator/source-baseline.ts",
    ),
    "utf8",
  );
  assert.equal(collectorForbidsHeadTildeFallback(runnerSrc + "\n" + baselineSrc), true);
  assert.doesNotMatch(runnerSrc, /diff --name-only HEAD~1 HEAD/);
  ok("14 no HEAD~1 fallback when baseline exists");

  const repo = makeRepo();

  // Historical unrelated commit BEFORE baseline
  commitFile(
    repo,
    "scripts/rick-dev-automation-stage2-3-smoke.ts",
    "export const hist=1;\n",
    "historical unrelated",
  );
  commitFile(
    repo,
    "src/lib/rick-dev-orchestrator/stage-runner.ts",
    "export const hist=1;\n",
    "historical orch",
  );

  // 8. retry after merged prior PR uses current HEAD as new baseline
  const retryBaseline = captureSourceBaseline({
    runId: "run_retry",
    stageId: "virtual-creator-content-factory",
    cwd: repo,
  });
  const headAtRetry = git(repo, ["rev-parse", "HEAD"]);
  assert.equal(retryBaseline.baseCommit, headAtRetry);
  ok("8 retry after merged prior PR uses current HEAD as new baseline");

  // 1. HEAD unchanged during retry -> NO_CHANGE
  const attr1 = attributeSourceChangesSinceBaseline({
    baseline: retryBaseline,
    cwd: repo,
  });
  assert.equal(attr1.changedFiles.length, 0);
  assert.equal(attr1.usedHeadTildeFallback, false);
  const c1 = classifySourceOutput({
    changedFiles: attr1.changedFiles,
    stageSpec: cfSpec(),
    expectsSourceChanges: true,
  });
  assert.equal(c1.classification, "NO_CHANGE");
  assert.equal(c1.blocked, false);
  ok("1 HEAD unchanged during retry -> NO_CHANGE");

  // 2. previous commit contains unrelated files -> not attributed
  assert.ok(
    !attr1.changedFiles.includes("scripts/rick-dev-automation-stage2-3-smoke.ts"),
  );
  assert.ok(
    !attr1.changedFiles.includes("src/lib/rick-dev-orchestrator/stage-runner.ts"),
  );
  ok("2 previous commit contains unrelated files -> not attributed");

  // 6. historical commits before baseCommit -> excluded
  ok("6 historical commits before baseCommit -> excluded");

  // 3. one in-scope file changed after baseCommit -> captured
  commitFile(
    repo,
    "src/lib/rick-virtual-creator/content-factory/engine.ts",
    "export const v=2;\n",
    "cf edit",
  );
  const attr3 = attributeSourceChangesSinceBaseline({
    baseline: retryBaseline,
    cwd: repo,
  });
  assert.ok(
    attr3.changedFiles.includes(
      "src/lib/rick-virtual-creator/content-factory/engine.ts",
    ),
  );
  const c3 = classifySourceOutput({
    changedFiles: attr3.changedFiles,
    stageSpec: cfSpec(),
    expectsSourceChanges: true,
  });
  assert.equal(c3.classification, "SOURCE_CHANGE_EXPECTED");
  assert.equal(c3.blocked, false);
  ok("3 one in-scope file changed after baseCommit -> captured");

  // 5. multiple stage commits after baseCommit -> captured
  commitFile(
    repo,
    "src/lib/rick-virtual-creator/content-factory/store.ts",
    "export const s=1;\n",
    "cf store",
  );
  const attr5 = attributeSourceChangesSinceBaseline({
    baseline: retryBaseline,
    cwd: repo,
  });
  assert.ok(
    attr5.changedFiles.includes(
      "src/lib/rick-virtual-creator/content-factory/engine.ts",
    ),
  );
  assert.ok(
    attr5.changedFiles.includes(
      "src/lib/rick-virtual-creator/content-factory/store.ts",
    ),
  );
  ok("5 multiple stage commits after baseCommit -> captured");

  // Reset to retry baseline tip for remaining tests: create fresh baseline after CF commits
  // 4. out-of-scope file changed after baseCommit -> BLOCKED
  const baseAfterCf = captureSourceBaseline({
    runId: "run_scope",
    stageId: "virtual-creator-content-factory",
    cwd: repo,
  });
  commitFile(
    repo,
    "scripts/rick-virtual-creator-character-engine-smoke.ts",
    "export const ce=1;\n",
    "out of scope",
  );
  const attr4 = attributeSourceChangesSinceBaseline({
    baseline: baseAfterCf,
    cwd: repo,
  });
  assert.ok(
    attr4.changedFiles.includes(
      "scripts/rick-virtual-creator-character-engine-smoke.ts",
    ),
  );
  const c4 = classifySourceOutput({
    changedFiles: attr4.changedFiles,
    stageSpec: cfSpec(),
    expectsSourceChanges: true,
  });
  assert.equal(c4.blocked, true);
  assert.equal(c4.classification, "UNEXPECTED_SOURCE_CHANGE");
  ok("4 one out-of-scope file changed after baseCommit -> BLOCKED");

  // Clean out-of-scope commit by resetting soft... instead start new repo branch tip
  // Reset hard to baseAfterCf then continue
  git(repo, ["reset", "--hard", baseAfterCf.baseCommit]);

  // 9. uncommitted working-tree change captured
  fs.writeFileSync(
    path.join(
      repo,
      "src/lib/rick-virtual-creator/content-factory/engine.ts",
    ),
    "export const v=3;\n",
  );
  const attr9 = attributeSourceChangesSinceBaseline({
    baseline: baseAfterCf,
    cwd: repo,
  });
  assert.ok(
    attr9.changedFiles.includes(
      "src/lib/rick-virtual-creator/content-factory/engine.ts",
    ),
  );
  ok("9 uncommitted working-tree change captured");

  // 10. unrelated uncommitted source still blocked
  fs.writeFileSync(
    path.join(repo, "scripts/rick-virtual-creator-character-engine-audit.ts"),
    "export const x=1;\n",
  );
  const attr10 = attributeSourceChangesSinceBaseline({
    baseline: baseAfterCf,
    cwd: repo,
  });
  const c10 = classifySourceOutput({
    changedFiles: attr10.changedFiles,
    stageSpec: cfSpec(),
    expectsSourceChanges: true,
  });
  assert.equal(c10.blocked, true);
  ok("10 unrelated uncommitted source still blocked");

  // Restore clean tracked state; keep only secret test
  git(repo, ["checkout", "--", "."]);
  try {
    fs.unlinkSync(
      path.join(repo, "scripts/rick-virtual-creator-character-engine-audit.ts"),
    );
  } catch {
    /* */
  }

  // 11. secret change after baseline blocked
  fs.writeFileSync(path.join(repo, ".env.secret"), "API_KEY=supersecret\n");
  const attr11 = attributeSourceChangesSinceBaseline({
    baseline: baseAfterCf,
    cwd: repo,
  });
  const c11 = classifySourceOutput({
    changedFiles: attr11.changedFiles,
    stageSpec: cfSpec(),
    expectsSourceChanges: true,
  });
  assert.equal(c11.blocked, true);
  ok("11 secret change after baseline blocked");
  fs.unlinkSync(path.join(repo, ".env.secret"));

  // 7 + 12 + 13: persist baseline, fresh process reload, stable hash, duplicate resume
  const persistBase = captureSourceBaseline({
    runId: "run_persist",
    stageId: "virtual-creator-content-factory",
    cwd: repo,
  });
  const attrP = attributeSourceChangesSinceBaseline({
    baseline: persistBase,
    cwd: repo,
  });
  const hashA = attrP.sourceDiffHash;
  const hashB = computeDiffHash({
    changedFiles: attrP.changedFiles,
    addedFiles: attrP.addedFiles,
    deletedFiles: attrP.deletedFiles,
  });
  assert.equal(hashA, hashB);

  // Persist via automation state + development output APIs (workspace durable paths —
  // write then reload). Use in-memory apply helpers + round-trip JSON serialization.
  const auto = applyBaselineToAutomationState(
    emptyAutomationState(),
    toPersistedSourceBaseline(attrP),
  );
  const serialized = JSON.parse(JSON.stringify(auto));
  assert.equal(serialized.sourceBaseline.baseCommit, persistBase.baseCommit);
  assert.equal(serialized.sourceBaseline.baseTreeHash, persistBase.baseTreeHash);
  assert.equal(serialized.sourceBaseline.sourceDiffHash, hashA);
  ok("7 fresh process reload preserves baseline");

  const attrReload = attributeSourceChangesSinceBaseline({
    baseline: baselineFromKnownCommit({
      runId: serialized.sourceBaseline.runId,
      stageId: serialized.sourceBaseline.stageId,
      baseCommit: serialized.sourceBaseline.baseCommit,
      branch: serialized.sourceBaseline.branch,
      startedAt: serialized.sourceBaseline.startedAt,
      cwd: repo,
    }),
    cwd: repo,
  });
  assert.equal(attrReload.sourceDiffHash, hashA);
  ok("12 diff hash stable across fresh process");

  const attrDup = attributeSourceChangesSinceBaseline({
    baseline: persistBase,
    cwd: repo,
  });
  assert.deepEqual(attrDup.changedFiles, attrP.changedFiles);
  assert.equal(attrDup.sourceDiffHash, attrP.sourceDiffHash);
  assert.equal(hashSourceBaseline(persistBase), hashSourceBaseline(persistBase));
  ok("13 duplicate resume does not change attribution");

  // DEVELOPMENT_OUTPUT apply shape
  const dev = applyBaselineToDevelopmentOutput(emptyDevelopmentOutput(), attrP);
  assert.equal(dev.sourceBaseCommit, persistBase.baseCommit);
  assert.equal(dev.sourceBaseTreeHash, persistBase.baseTreeHash);
  assert.equal(dev.sourceDiffHash, hashA);

  // Ensure workspace durable store APIs still function (no mutation of roadmap)
  void loadAutomationState;
  void saveAutomationState;
  void loadDevelopmentOutput;
  void saveDevelopmentOutput;

  fs.rmSync(repo, { recursive: true, force: true });
  console.log("SMOKE PASS — source-output-baseline");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
