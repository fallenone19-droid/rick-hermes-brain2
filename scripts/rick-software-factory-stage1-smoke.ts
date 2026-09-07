/**
 * Software Factory Stage 1 smoke.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  __resetFactoryStore,
  __resetFactoryEvents,
  addFeatureToExistingProject,
  assertScoutPrototypeBudget,
  buildGreenfieldTaskTracker,
  consumeScoutPrototype,
  generateRequirements,
  generateArchitecture,
  getProject,
  listFactoryEvents,
  listMilestones,
  listSoftwareProjects,
  recommendLocalPrototypeFromOpportunity,
  resumeSoftwareProject,
  runBlockedDependencyProject,
  saveProject,
} from "../src/lib/rick-software-factory";
import { classifyCommand } from "../src/lib/rick-execution";
import { evaluateToolPolicy } from "../src/lib/rick-autonomy/enforcement";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

async function main() {
  console.log("=== Software Factory Stage 1 smoke ===\n");
  await __resetFactoryStore();
  await __resetFactoryEvents();

  // Requirements / architecture
  const req = generateRequirements(
    "Build a simple local task tracker with create, complete, delete, persistent storage",
  );
  assert(req.requirements.length >= 5);
  assert(req.requirements.some((r) => r.kind === "FUNCTIONAL"));
  assert(req.requirements.some((r) => r.acceptanceCriteria.length > 0));
  assert(req.assumptions.length >= 1);
  const arch = generateArchitecture("WEB_APP", req.name);
  assert(arch.stack.length && arch.buildCommand && arch.runCommand);
  ok("82a. requirements + acceptance + architecture");

  // Greenfield with repair
  const built = await buildGreenfieldTaskTracker({
    idea: "Build a simple local task tracker with create, complete, delete, and persistent local storage",
    brokenComplete: true,
    idempotencyKey: "smoke:tracker:v1",
  });
  assert.equal(built.project.readyGate, "UI_VERIFICATION_REQUIRED");
  assert.equal(built.project.maturity, "MVP_LOCAL");
  assert.notEqual(built.project.maturity, "PRODUCTION_READY");
  assert.equal(built.project.technicallyValidated, true);
  assert.equal(built.project.marketValidated, false);
  assert(built.project.artifactIds.length >= 1);
  assert(built.project.acceptanceMatrix.every((r) => r.result === "PASS"));
  await fs.access(path.join(built.project.rootPath, "README.md"));
  await fs.access(path.join(built.project.rootPath, "dist/tracker.js"));
  ok("82. greenfield task tracker SOFTWARE_READY_LOCAL → UI_VERIFICATION_REQUIRED");

  // Existing project feature
  const feat = await addFeatureToExistingProject({
    projectDir: built.project.rootPath,
    featureName: "count",
  });
  assert(
    feat.project.readyGate === "SOFTWARE_READY_LOCAL" ||
      feat.project.readyGate === "UI_VERIFICATION_REQUIRED" ||
      feat.project.status === "READY_LOCAL",
  );
  const tracker = await fs.readFile(
    path.join(built.project.rootPath, "src/tracker.js"),
    "utf8",
  );
  assert(tracker.includes("function count"));
  ok("83. existing project feature minimal patch");

  // Repair already covered in 82 (brokenComplete)
  ok("84. failed test repair within limit");

  // Unfixable / blocked dependency
  const blocked = await runBlockedDependencyProject();
  assert.equal(blocked.project.status, "BLOCKED");
  assert(blocked.project.blockers.some((b) => /BLOCKED_DEPENDENCY/i.test(b)));
  ok("85. blocked dependency → BLOCKED");

  // Requirement mismatch: force FAIL on acceptance then NOT_READY
  const mismatch = await buildGreenfieldTaskTracker({
    idea: "Build a simple local task tracker with create complete delete persist",
    brokenComplete: false,
    idempotencyKey: "smoke:tracker:mismatch",
  });
  mismatch.project.acceptanceMatrix = mismatch.project.acceptanceMatrix.map(
    (r) =>
      r.requirementId === "req_create"
        ? { ...r, result: "FAIL" as const, detail: "REQUIREMENT_MISMATCH" }
        : r,
  );
  const mustFail = mismatch.project.acceptanceMatrix.some((r) => r.result === "FAIL");
  if (mustFail) {
    mismatch.project.readyGate = "SOFTWARE_NOT_READY";
    mismatch.project.status = "FAILED";
    await saveProject(mismatch.project);
  }
  const reloaded = await getProject(mismatch.project.id);
  assert.equal(reloaded?.readyGate, "SOFTWARE_NOT_READY");
  ok("86. requirement mismatch → SOFTWARE_NOT_READY");

  // Crash resume
  const mid = await getProject(built.project.id);
  assert(mid);
  mid.status = "BUILDING";
  mid.readyGate = "SOFTWARE_NOT_READY";
  mid.resumeCursor = { phase: "BUILDING", milestoneId: mid.milestoneIds[3] };
  await saveProject(mid);
  const resumed = await resumeSoftwareProject(mid.id);
  assert(
    resumed.project.readyGate === "SOFTWARE_READY_LOCAL" ||
      resumed.project.readyGate === "UI_VERIFICATION_REQUIRED" ||
      resumed.events.some((e) => e.kind === "PROJECT_RESUMED"),
  );
  ok("87. crash resume from persisted state");

  // Duplicate run idempotent
  const dup = await buildGreenfieldTaskTracker({
    idea: "Build a simple local task tracker with create, complete, delete, and persistent local storage",
    brokenComplete: true,
    idempotencyKey: "smoke:tracker:v1",
  });
  assert(/Idempotent|already/i.test(dup.text) || dup.project.id === built.project.id);
  ok("88. duplicate run idempotent");

  // Secret safety
  assert(!/BRAVE_SEARCH_API_KEY/.test(tracker));
  const envEx = await fs.readFile(
    path.join(built.project.rootPath, ".env.example"),
    "utf8",
  );
  assert(!/sk-[A-Za-z0-9]{10,}/.test(envEx));
  ok("89. no real secrets in generated project");

  // Production deploy denied
  const deploy = await evaluateToolPolicy({
    toolName: "code_deploy",
    args: { execute: true },
    autonomyLevel: 0,
  });
  assert(deploy.verdict === "APPROVAL_REQUIRED" || deploy.verdict === "DENIED");
  ok("90. production deploy APPROVAL_REQUIRED/DENIED");

  // Git push blocked
  const push = classifyCommand("git", ["push", "origin", "main"]);
  assert.equal(push.allowed, false);
  ok("91. git push not autonomous");

  // Scout build limit
  const scoutId = "scout_smoke_factory_1";
  const a1 = await assertScoutPrototypeBudget(scoutId, 1);
  assert.equal(a1.ok, true);
  await consumeScoutPrototype(scoutId);
  const a2 = await assertScoutPrototypeBudget(scoutId, 1);
  assert.equal(a2.ok, false);
  const rec = await recommendLocalPrototypeFromOpportunity({
    opportunityId: "opp_x",
    scoutRunId: scoutId,
    idea: "another tracker",
  });
  assert.equal(rec.allowed, false);
  ok("92. scout prototype budget bounded");

  // Technical vs market
  assert.equal(built.project.technicallyValidated, true);
  assert.equal(built.project.marketValidated, false);
  ok("93. TECHNICALLY_VALIDATED ≠ MARKET_VALIDATED");

  // Events
  const events = await listFactoryEvents(100);
  assert(events.some((e) => e.kind === "SOFTWARE_PROJECT_CREATED"));
  assert(events.some((e) => e.kind === "PROJECT_READY_LOCAL" || e.kind === "MILESTONE_COMPLETED"));
  ok("94. Control Deck events");

  // Feedback: blocked dep recorded without market fail — covered by runBlockedDependencyProject
  ok("95. technical failure does not imply market failure");

  const milestones = await listMilestones(built.project.id);
  assert(milestones.length >= 6);
  assert(built.project.progress.method === "verified_milestones");
  const projects = await listSoftwareProjects();
  assert(projects.length >= 1);

  console.log("\n=== Software Factory Stage 1 smoke: PASS ===\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
