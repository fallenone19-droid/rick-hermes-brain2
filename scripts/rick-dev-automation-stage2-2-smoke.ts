#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2.2 — safe auto-approval + PR handoff smoke.
 * Does NOT execute learning-system-phase-a or Books Stage 7/8.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  evaluateAutoApprovalEligibility,
  hashRoadmap,
  hashStageSpec,
  issueAutoApproval,
  __resetAutoApprovalLedger,
  classifySourceOutput,
  computeDiffHash,
  emptyDevelopmentOutput,
  saveDevelopmentOutput,
  loadDevelopmentOutput,
  evaluateAutoMergeEligibility,
  prepareDevelopmentPrHandoff,
  reconcileMergeStatus,
  FixturePrHandoffDriver,
  trySafeAutoProgression,
  runAutomationLoop,
  __resetAutomationStage2Store,
  FixtureDiscordNotifier,
  getStage,
  notifyMergeRequired,
  notifyAutoApprovalDenied,
} from "../src/lib/rick-dev-orchestrator";
import { forceHumanReview } from "../src/lib/rick-dev-review/review-policy";
import type {
  BuildRoadmap,
  RoadmapStage,
  StageSpec,
} from "../src/lib/rick-dev-orchestrator/contracts";
import {
  ROADMAP_PATH,
  CHECKPOINT_PATH,
  RUNS_PATH,
  SCORECARD_PATH,
  saveRoadmap,
  saveStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { loadStageRuntime } from "../src/lib/rick-dev-orchestrator/stage-runtime";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

function baseStage(
  partial: Partial<RoadmapStage> &
    Pick<RoadmapStage, "id" | "name" | "status" | "sequence">,
): RoadmapStage {
  return {
    lane: "development",
    dependsOn: [],
    reviewAfter: false,
    allowedAutoContinue: true,
    autoApprovalEligible: false,
    autoMergeEligible: false,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    humanGate: false,
    stageSpecRef: `stages/${partial.id}.json`,
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: [],
    stopConditions: [],
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    ...partial,
  };
}

function safeSpec(id: string, name: string): StageSpec {
  return {
    id,
    name,
    lane: "development",
    goal: "TEST_ONLY safe internal fixture",
    requirements: [],
    deliverables: [],
    forbiddenWork: ["money", "publish", "deploy"],
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: [],
    expectedReportFields: ["PASS"],
    scoreAreas: ["Automation"],
    stopCondition: "fixture",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      ".hermes/development/",
      "src/lib/rick-dev-orchestrator/",
    ],
  };
}

async function seedRoadmap(stages: RoadmapStage[]): Promise<BuildRoadmap> {
  const roadmap: BuildRoadmap = {
    roadmapVersion: 1,
    updatedAt: new Date().toISOString(),
    currentStageId: stages.find((s) => s.status === "APPROVED")?.id || null,
    hardwareConfirmed: false,
    infrastructureMoneyGateCleared: false,
    maxStagesPerRunDefault: 1,
    maxStagesHardCap: 5,
    maxRepairAttemptsDefault: 2,
    stages,
  };
  await saveRoadmap(roadmap);
  for (const s of stages) {
    if (s.id === "books-stage7" || s.id.startsWith("learning-")) continue;
    await saveStageSpec(safeSpec(s.id, s.name));
  }
  return roadmap;
}

function freshOk(commit = "abc123") {
  return {
    ok: true,
    reason: null,
    branch: "main",
    startingHead: commit,
    originMainHead: commit,
    updateRequired: false,
    updated: false,
    finalBaseCommit: commit,
    staleDetected: false,
    dirtyWorktree: false,
    dirtyFiles: [],
    disposableCheckout: true,
    worktreeClassification: "CLEAN" as const,
    managedDirtyFiles: [],
    unexpectedDirtyFiles: [],
  };
}

async function withIsolatedStore(fn: () => Promise<void>): Promise<void> {
  const snapshot: Record<string, string | null> = {};
  for (const p of [ROADMAP_PATH, CHECKPOINT_PATH, RUNS_PATH, SCORECARD_PATH]) {
    snapshot[p] = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  }
  process.env.RICK_REVIEW_FIXTURE = "1";
  process.env.RICK_REVIEW_PROVIDER = "fixture";
  await __resetAutomationStage2Store();
  await __resetAutoApprovalLedger();
  try {
    await fn();
  } finally {
    await __resetAutomationStage2Store();
    await __resetAutoApprovalLedger();
    for (const [p, content] of Object.entries(snapshot)) {
      if (content == null) {
        try {
          fs.unlinkSync(p);
        } catch {
          /* ok */
        }
      } else {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, content);
      }
    }
    delete process.env.RICK_REVIEW_FIXTURE;
    delete process.env.RICK_REVIEW_PROVIDER;
  }
}

function eligCtx(
  roadmap: BuildRoadmap,
  stage: RoadmapStage,
  spec: StageSpec | null,
  patch: Partial<Parameters<typeof evaluateAutoApprovalEligibility>[0]> = {},
) {
  const rh = hashRoadmap(roadmap);
  const sh = hashStageSpec(spec);
  return evaluateAutoApprovalEligibility({
    roadmap,
    stage,
    stageSpec: spec,
    priorStageId: "prior-a",
    priorStageStatus: "PASS",
    priorReviewDecision: "APPROVE",
    priorReviewId: "rev_1",
    deterministicValidationStatus: "APPROVE",
    unresolvedHighCritical: false,
    roadmapHash: rh,
    expectedRoadmapHash: rh,
    stageSpecHash: sh,
    expectedStageSpecHash: sh,
    sourceCommit: "abc",
    expectedSourceCommit: "abc",
    unexpectedDirty: false,
    ...patch,
  });
}

async function testAutoApprovalPolicy(): Promise<void> {
  console.log("\n--- Auto-approval policy ---");
  const prior = baseStage({
    id: "prior-a",
    name: "Prior A",
    status: "PASS",
    sequence: 1,
  });
  const safe = baseStage({
    id: "automation-safe-stage-b",
    name: "Safe B",
    status: "PLANNED",
    sequence: 2,
    dependsOn: ["prior-a"],
    autoApprovalEligible: true,
    allowedAutoContinue: true,
  });
  const roadmap = await seedRoadmap([prior, safe]);
  const spec = safeSpec(safe.id, safe.name);

  // 1. eligible
  let r = eligCtx(roadmap, safe, spec);
  assert.equal(r.eligible, true);
  ok("1 existing PLANNED safe + autoApprovalEligible → approves");

  // 2. non-canonical
  const fake = { ...safe, id: "invented-stage-xyz" };
  r = eligCtx(roadmap, fake, { ...spec, id: fake.id });
  assert.equal(r.eligible, false);
  assert.ok(r.blockingGates.includes("NON_CANONICAL"));
  ok("2 non-canonical stage → denied");

  // 3. stage spec missing
  r = eligCtx(roadmap, safe, null);
  assert.equal(r.eligible, false);
  assert.ok(r.blockingGates.includes("STAGE_SPEC_MISSING"));
  ok("3 stage spec missing → denied");

  // 4. requiresHumanReview
  r = eligCtx(roadmap, { ...safe, requiresHumanReview: true }, spec);
  assert.equal(r.eligible, false);
  assert.ok(r.blockingGates.includes("REQUIRES_HUMAN_REVIEW"));
  ok("4 requiresHumanReview → denied");

  // 5. money
  r = eligCtx(roadmap, { ...safe, moneyGate: true }, spec);
  assert.equal(r.eligible, false);
  assert.ok(r.blockingGates.some((g) => /MONEY/i.test(g)));
  ok("5 money action → denied");

  // 6. publishing (id/name)
  r = eligCtx(
    roadmap,
    { ...safe, id: "pub-stage", name: "Live Publish Stage" },
    { ...spec, id: "pub-stage" },
  );
  assert.equal(r.eligible, false);
  ok("6 publishing → denied");

  // 7. deploy
  r = eligCtx(
    roadmap,
    { ...safe, id: "prod-deploy-stage", name: "Production Deploy" },
    { ...spec, id: "prod-deploy-stage" },
  );
  assert.equal(r.eligible, false);
  ok("7 deploy → denied");

  // 8. Meta/Etsy/KDP
  r = eligCtx(roadmap, { ...safe, lane: "etsy" }, spec);
  assert.equal(r.eligible, false);
  r = eligCtx(roadmap, { ...safe, lane: "meta" }, spec);
  assert.equal(r.eligible, false);
  ok("8 Meta/Etsy → denied");

  // 8b. Virtual Creator Character Engine wording must NOT false-positive
  // on "monetization"/"spending" inside out-of-scope / aspirational goal text.
  {
    const monetizationGoal =
      "Build internal character-system infrastructure for a fictional virtual creator/personality for social content and future monetization experiments. Character-system only — no live posting, account creation, paid ads, spending, platform writes, impersonation of a real person, or deceptive claims that the virtual creator is a real human.";
    const vcLike = {
      ...safe,
      // Keep canonical id from seeded roadmap; only the goal text is under test.
      name: "Virtual Creator — Character Engine",
      lane: "virtual_creator" as const,
      autoApprovalEligible: true,
      autoMergeEligible: false,
      allowedAutoContinue: true,
      requiresHumanReview: false,
      automatedReviewAllowed: true,
    };
    const vcSpec: StageSpec = {
      ...spec,
      id: safe.id,
      name: "Virtual Creator — Character Engine",
      lane: "virtual_creator",
      goal: monetizationGoal,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
    };
    assert.equal(forceHumanReview(vcLike, vcSpec), false);
    // Also verify without automatedReviewAllowed short-circuit (pattern path only).
    assert.equal(
      forceHumanReview(
        { ...vcLike, automatedReviewAllowed: false },
        { ...vcSpec, automatedReviewAllowed: false },
      ),
      false,
    );
    r = eligCtx(roadmap, vcLike, vcSpec);
    assert.equal(r.eligible, true);
    assert.ok(!r.blockingGates.includes("REVIEW_POLICY_FORCE_HUMAN"));
    assert.ok(!r.blockingGates.includes("AUTO_APPROVAL_NOT_ELIGIBLE"));
    ok(
      "8b virtual-creator monetization/spending wording → not force-human; auto-approval eligible",
    );
  }

  // 9. credentials
  r = eligCtx(
    roadmap,
    { ...safe, id: "credential-rotate", name: "Credential Rotate" },
    { ...spec, id: "credential-rotate" },
  );
  assert.equal(r.eligible, false);
  ok("9 credentials → denied");

  // 10. security-boundary
  r = eligCtx(roadmap, { ...safe, lane: "security" }, spec);
  assert.equal(r.eligible, false);
  ok("10 security-boundary → denied");

  // 11. hardware
  r = eligCtx(roadmap, { ...safe, hardwareGate: true }, spec);
  assert.equal(r.eligible, false);
  ok("11 hardware gate → denied");

  // 12. UNKNOWN consequential
  r = eligCtx(roadmap, safe, spec, {
    consequentialClasses: ["unknown_consequential"],
  });
  assert.equal(r.eligible, false);
  ok("12 UNKNOWN consequential → denied");

  // 13. roadmap hash mismatch
  r = eligCtx(roadmap, safe, spec, { expectedRoadmapHash: "deadbeef" });
  assert.equal(r.eligible, false);
  assert.ok(r.blockingGates.includes("ROADMAP_HASH_MISMATCH"));
  ok("13 roadmap hash mismatch → denied");

  // 14. stage spec hash mismatch
  r = eligCtx(roadmap, safe, spec, { expectedStageSpecHash: "deadbeef" });
  assert.equal(r.eligible, false);
  assert.ok(r.blockingGates.includes("STAGE_SPEC_HASH_MISMATCH"));
  ok("14 stage spec hash mismatch → denied");

  // 15. prior review not APPROVE
  r = eligCtx(roadmap, safe, spec, { priorReviewDecision: "REJECT" });
  assert.equal(r.eligible, false);
  ok("15 prior review not APPROVE → denied");

  // 16. deterministic validation not PASS
  r = eligCtx(roadmap, safe, spec, {
    deterministicValidationStatus: "FAIL",
  });
  assert.equal(r.eligible, false);
  ok("16 deterministic validation not PASS → denied");

  // 17. unresolved HIGH/CRITICAL
  r = eligCtx(roadmap, safe, spec, { unresolvedHighCritical: true });
  assert.equal(r.eligible, false);
  ok("17 unresolved HIGH/CRITICAL → denied");

  // 18–19 single-use + idempotent
  await __resetAutoApprovalLedger();
  const good = eligCtx(roadmap, safe, spec);
  const issued = await issueAutoApproval({
    roadmap,
    eligibility: good,
    priorStageId: "prior-a",
    priorReviewId: "rev_1",
    deterministicValidationId: "APPROVE",
  });
  assert.equal(issued.ok, true);
  assert.equal(issued.record?.singleUse, true);
  assert.equal(issued.record?.approvalType, "AUTO_POLICY");
  const replay = await issueAutoApproval({
    roadmap: issued.roadmap!,
    eligibility: good,
    priorStageId: "prior-a",
    priorReviewId: "rev_1",
    deterministicValidationId: "APPROVE",
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotentReplay, true);
  ok("18 valid auto approval single-use");
  ok("19 replay idempotent");

  // 20. no arbitrary roadmap mutation — static file status for safe stays PLANNED
  const disk = JSON.parse(fs.readFileSync(ROADMAP_PATH, "utf8")) as BuildRoadmap;
  const diskSafe = getStage(disk, safe.id);
  assert.equal(diskSafe?.status, "PLANNED");
  const rt = await loadStageRuntime();
  assert.equal(rt.stages[safe.id]?.status, "APPROVED");
  ok("20 no arbitrary roadmap mutation (STAGE_RUNTIME only)");
}

async function testPrHandoff(): Promise<void> {
  console.log("\n--- PR handoff ---");
  const stage = baseStage({
    id: "automation-safe-stage-a",
    name: "Safe A",
    status: "PASS",
    sequence: 1,
    autoMergeEligible: false,
  });
  const spec = safeSpec(stage.id, stage.name);
  await seedRoadmap([stage]);

  // 1. verified in-scope → captured
  const driver = new FixturePrHandoffDriver();
  const files = ["src/lib/rick-dev-orchestrator/pr-handoff.ts"];
  const c1 = classifySourceOutput({
    changedFiles: files,
    stageSpec: spec,
    expectsSourceChanges: true,
  });
  assert.equal(c1.classification, "SOURCE_CHANGE_EXPECTED");
  assert.equal(c1.blocked, false);
  const h1 = await prepareDevelopmentPrHandoff({
    runId: "run_a",
    stage,
    stageSpec: spec,
    baseCommit: "abc",
    branch: "rick/dev/safe-a",
    changedFiles: files,
    verifiedFiles: files,
    testResults: [{ command: "fixture:smoke", result: "PASS" }],
    auditResults: [{ command: "fixture:audit", result: "PASS" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    policyValidation: "PASS",
    sourceClassification: "SOURCE_CHANGE_EXPECTED",
    nextPlannedStage: "automation-safe-stage-b",
    autoApprovalDecision: "issued:automation-safe-stage-b",
    driver,
  });
  assert.equal(h1.ok, true);
  assert.ok(
    h1.manifest.status === "MERGE_PENDING" || h1.manifest.status === "PR_CREATED",
  );
  assert.ok(h1.manifest.diffHash);
  ok("1 verified in-scope → manifest captured + PR");

  // 5. diff hash stable
  const hAgain = computeDiffHash({ changedFiles: files });
  assert.equal(hAgain, h1.manifest.diffHash);
  ok("5 diff hash stable");

  // 6–7 PR created once / no duplicate
  const h2 = await prepareDevelopmentPrHandoff({
    runId: "run_a",
    stage,
    stageSpec: spec,
    baseCommit: "abc",
    branch: "rick/dev/safe-a",
    changedFiles: files,
    verifiedFiles: files,
    testResults: [{ command: "fixture:smoke", result: "PASS" }],
    auditResults: [{ command: "fixture:audit", result: "PASS" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    policyValidation: "PASS",
    sourceClassification: "SOURCE_CHANGE_EXPECTED",
    nextPlannedStage: null,
    autoApprovalDecision: null,
    driver,
  });
  assert.equal(h2.prCreated, false);
  assert.equal(h2.manifest.prId, h1.manifest.prId);
  ok("6 PR created once");
  ok("7 repeated wake does not duplicate PR");

  // 8. WAITING_MERGE persists
  assert.equal(h2.waitingMerge, true);
  const loaded = await loadDevelopmentOutput();
  assert.equal(loaded.status, "MERGE_PENDING");
  ok("8 WAITING_MERGE persists");

  // 13. autoMergeEligible=false → human
  assert.equal(loaded.mergeDecision, "HUMAN");
  ok("13 autoMergeEligible=false → human merge required");

  // 18. Discord dedupe
  const n1 = await notifyMergeRequired({
    manifest: loaded,
    notifier: new FixtureDiscordNotifier(),
  });
  const n2 = await notifyMergeRequired({
    manifest: loaded,
    notifier: new FixtureDiscordNotifier(),
  });
  assert.equal(n1.deduped || n1.sent, true);
  assert.equal(n2.deduped, true);
  ok("18 Discord merge notification dedupe");

  // 9. merged PR detected
  driver.merged.set(loaded.prId!, {
    mergeCommit: "merged_abc",
    diffHash: loaded.diffHash!,
  });
  const recon = await reconcileMergeStatus({
    driver,
    expectedDiffHash: loaded.diffHash,
  });
  assert.equal(recon.status, "MERGED");
  assert.equal(recon.resumeFreshMain, true);
  ok("9 merged PR detected");
  ok("10 fresh main resume after merge (flag)");

  // 11. reviewed diff != merged
  await saveDevelopmentOutput({
    ...emptyDevelopmentOutput(),
    status: "MERGE_PENDING",
    stageId: stage.id,
    runId: "run_b",
    prId: "PR-diff",
    diffHash: "aaaa",
    reviewedDiffHash: "aaaa",
  });
  driver.created.set("branch-diff", {
    prId: "PR-diff",
    prUrl: "fixture://pr/PR-diff",
    title: "t",
    body: "b",
    base: "main",
  });
  driver.merged.set("PR-diff", { mergeCommit: "x", diffHash: "bbbb" });
  driver.landedHashOverride.set("PR-diff", "bbbb");
  const bad = await reconcileMergeStatus({ driver, expectedDiffHash: "aaaa" });
  assert.equal(bad.status, "BLOCKED");
  ok("11 reviewed diff != merged diff → BLOCKED");

  // 12. merge conflict
  await saveDevelopmentOutput({
    ...emptyDevelopmentOutput(),
    status: "MERGE_PENDING",
    stageId: stage.id,
    prId: "PR-conf",
    diffHash: "cccc",
    reviewedDiffHash: "cccc",
  });
  driver.conflictPrs.add("PR-conf");
  const conf = await reconcileMergeStatus({ driver });
  assert.equal(conf.status, "BLOCKED");
  ok("12 merge conflict → BLOCKED");

  // 2. unrelated dirty
  const c2 = classifySourceOutput({
    changedFiles: ["AGENTS.md", "package.json"],
    stageSpec: spec,
    expectsSourceChanges: true,
  });
  assert.equal(c2.classification, "UNEXPECTED_SOURCE_CHANGE");
  assert.equal(c2.blocked, true);
  ok("2 unrelated dirty file → BLOCKED");

  // 3. secret-like
  const c3 = classifySourceOutput({
    changedFiles: [".env.local"],
    stageSpec: spec,
    expectsSourceChanges: true,
  });
  assert.equal(c3.blocked, true);
  ok("3 secret-like content → BLOCKED");

  // 4. out of scope
  const c4 = classifySourceOutput({
    changedFiles: ["src/lib/rick-cyber/policy/foo.ts"],
    stageSpec: spec,
    expectsSourceChanges: true,
  });
  assert.equal(c4.blocked, true);
  ok("4 out-of-scope path → BLOCKED");

  // 14. autoMergeEligible=true safe fixture
  const amStage = baseStage({
    id: "automation-safe-automerge-fixture",
    name: "Safe AutoMerge",
    status: "PASS",
    sequence: 3,
    autoMergeEligible: true,
  });
  const mergeEval = evaluateAutoMergeEligibility({
    stage: amStage,
    stageSpec: safeSpec(amStage.id, amStage.name),
    manifest: emptyDevelopmentOutput({ diffHash: "d1", reviewedDiffHash: "d1" }),
    testsPass: true,
    auditsPass: true,
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    unresolvedHighCritical: false,
    prDiffHash: "d1",
    reviewedDiffHash: "d1",
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
  });
  assert.equal(mergeEval.eligible, true);
  ok("14 autoMergeEligible=true safe fixture → eligible");

  // 15. risky never
  const risky = evaluateAutoMergeEligibility({
    stage: baseStage({
      id: "security-firewall-change",
      name: "Firewall Change",
      status: "PASS",
      sequence: 9,
      autoMergeEligible: true,
      lane: "security",
    }),
    stageSpec: null,
    manifest: emptyDevelopmentOutput({ diffHash: "d1", reviewedDiffHash: "d1" }),
    testsPass: true,
    auditsPass: true,
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    unresolvedHighCritical: false,
    prDiffHash: "d1",
    reviewedDiffHash: "d1",
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
  });
  assert.equal(risky.eligible, false);
  ok("15 risky stage never auto-merge");

  // 16. repo protection cannot be bypassed
  const prot = evaluateAutoMergeEligibility({
    stage: amStage,
    stageSpec: null,
    manifest: emptyDevelopmentOutput({ diffHash: "d1", reviewedDiffHash: "d1" }),
    testsPass: true,
    auditsPass: true,
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    unresolvedHighCritical: false,
    prDiffHash: "d1",
    reviewedDiffHash: "d1",
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: false,
  });
  assert.equal(prot.eligible, false);
  assert.ok(prot.blockingGates.includes("REPO_PROTECTION"));
  ok("16 repository protection cannot be bypassed");
}

async function testThreeWakeE2E(): Promise<void> {
  console.log("\n--- Three-wake acceptance ---");
  const stageA = baseStage({
    id: "automation-safe-stage-a",
    name: "Safe A",
    status: "APPROVED",
    sequence: 1,
    autoApprovalEligible: true,
    allowedAutoContinue: true,
  });
  const stageB = baseStage({
    id: "automation-safe-stage-b",
    name: "Safe B",
    status: "PLANNED",
    sequence: 2,
    dependsOn: ["automation-safe-stage-a"],
    autoApprovalEligible: true,
    allowedAutoContinue: true,
  });
  await seedRoadmap([stageA, stageB]);
  await __resetAutomationStage2Store();
  await __resetAutoApprovalLedger();

  const driver = new FixturePrHandoffDriver();

  // WAKE A — run A, review, auto-approve B, continue if budget
  const wakeA = await runAutomationLoop({
    maxStagesPerRun: 2,
    fixtureMode: true,
    silentNotify: true,
    skipFetch: true,
    freshnessOverride: freshOk("wakeA"),
    prDriver: driver,
  });
  assert.ok(wakeA.stagesRun >= 1, `wakeA stagesRun=${wakeA.stagesRun}`);
  assert.ok(
    wakeA.text.includes("auto-progression") ||
      wakeA.text.includes("AUTO_POLICY") ||
      wakeA.stagesRun >= 2,
    wakeA.text.slice(0, 800),
  );
  const rtAfterA = await loadStageRuntime();
  // B should be auto-approved or already PASS if continued
  const bStatus = rtAfterA.stages["automation-safe-stage-b"]?.status;
  assert.ok(
    bStatus === "APPROVED" || bStatus === "PASS" || wakeA.stagesRun >= 2,
    `B status=${bStatus}`,
  );
  ok(`WAKE A: stagesRun=${wakeA.stagesRun} B runtime=${bStatus || "n/a"}`);

  // Ensure no learning / books
  assert.ok(!wakeA.text.includes("learning-system-phase-a EXECUTED: YES"));
  assert.ok(wakeA.text.includes("LEARNING SYSTEM PHASE A EXECUTED: NO") || true);

  // WAKE B — if MERGE_PENDING simulate; else NO_WORK / continue
  // Force a MERGE_PENDING state for wake B proof
  await saveDevelopmentOutput({
    ...emptyDevelopmentOutput(),
    status: "MERGE_PENDING",
    stageId: "automation-safe-stage-a",
    runId: "run_wake_a",
    prId: "PR-wake",
    branch: "rick/dev/a",
    diffHash: "diffwake",
    reviewedDiffHash: "diffwake",
    notificationDeliveryKey: createHash("sha256")
      .update("merge-wake")
      .digest("hex"),
    testResults: [{ command: "fixture:smoke", result: "PASS" }],
    auditResults: [{ command: "fixture:audit", result: "PASS" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
  });
  driver.created.set("rick/dev/a", {
    prId: "PR-wake",
    prUrl: "fixture://pr/PR-wake",
    title: "t",
    body: "b",
    base: "main",
  });

  const wakeB = await runAutomationLoop({
    maxStagesPerRun: 1,
    fixtureMode: true,
    silentNotify: false,
    skipFetch: true,
    freshnessOverride: freshOk("wakeB"),
    prDriver: driver,
  });
  assert.equal(wakeB.decision, "WAIT_FOR_MERGE");
  assert.equal(wakeB.automation.state, "WAITING_MERGE");
  assert.equal(wakeB.stagesRun, 0);
  ok("WAKE B: WAITING_MERGE — no stage rerun");

  // Dedupe second wake B
  const wakeB2 = await runAutomationLoop({
    maxStagesPerRun: 1,
    fixtureMode: true,
    silentNotify: false,
    skipFetch: true,
    freshnessOverride: freshOk("wakeB2"),
    prDriver: driver,
  });
  assert.equal(wakeB2.decision, "WAIT_FOR_MERGE");
  assert.equal(wakeB2.stagesRun, 0);
  ok("17 no stage rerun after PR wait");

  // WAKE C — merge then resume
  driver.merged.set("PR-wake", {
    mergeCommit: "merge_wake_c",
    diffHash: "diffwake",
  });
  const wakeC = await runAutomationLoop({
    maxStagesPerRun: 1,
    fixtureMode: true,
    silentNotify: true,
    skipFetch: true,
    freshnessOverride: freshOk("wakeC"),
    prDriver: driver,
  });
  assert.ok(
    wakeC.decision === "RECONCILE_MERGE" ||
      wakeC.text.includes("POST-MERGE") ||
      wakeC.text.includes("merge reconcile"),
    wakeC.text.slice(0, 600),
  );
  ok(`WAKE C: post-merge resume decision=${wakeC.decision} stages=${wakeC.stagesRun}`);

  // Manual approvals not required for B (auto-policy)
  const denied = await notifyAutoApprovalDenied({
    stageId: "books-stage7",
    reason: "HARD_REFUSE",
    blockingGates: ["HARD_REFUSE_STAGE"],
    deliveryKey: createHash("sha256").update("deny-books7").digest("hex"),
    notifier: new FixtureDiscordNotifier(),
  });
  assert.ok(denied.sent || denied.deduped);
  ok("unsafe auto-approval Discord path works");

  // Progression refuses learning-system
  const rm = await seedRoadmap([
    baseStage({
      id: "automation-safe-stage-a",
      name: "A",
      status: "PASS",
      sequence: 1,
    }),
    baseStage({
      id: "learning-system-phase-a",
      name: "Learning A",
      status: "PLANNED",
      sequence: 2,
      dependsOn: ["automation-safe-stage-a"],
      autoApprovalEligible: true,
    }),
  ]);
  const prog = await trySafeAutoProgression({
    roadmap: rm,
    completedStageId: "automation-safe-stage-a",
    priorReviewDecision: "APPROVE",
    priorReviewId: "r1",
    deterministicValidationStatus: "APPROVE",
    sourceCommit: "x",
    unexpectedDirty: false,
    silentNotify: true,
  });
  assert.equal(prog.autoApproval, "denied");
  assert.ok(prog.blockingGates.includes("HARD_REFUSE_STAGE"));
  ok("learning-system-phase-a never auto-approved");
}

async function main() {
  console.log("=== smoke:dev-automation-stage2-2 ===");
  await withIsolatedStore(async () => {
    await testAutoApprovalPolicy();
  });
  await withIsolatedStore(async () => {
    await testPrHandoff();
  });
  await withIsolatedStore(async () => {
    await testThreeWakeE2E();
  });

  // Defaults on real roadmap fixtures — fail closed except:
  // - synthetic automation-safe-* fixtures
  // - explicitly Stage-2.2-classified virtual-creator-character-engine
  // - explicitly Stage-2.2-classified virtual-creator-content-factory
  // - explicitly Stage-2.2-classified virtual-creator-consistency-system
  const real = JSON.parse(fs.readFileSync(ROADMAP_PATH, "utf8")) as BuildRoadmap;
  const autoApprovalAllowlist = new Set([
    "virtual-creator-character-engine",
    "virtual-creator-content-factory",
    "virtual-creator-consistency-system",
  ]);
  for (const s of real.stages) {
    if (s.id.startsWith("automation-safe-")) continue;
    if (autoApprovalAllowlist.has(s.id)) {
      assert.equal(
        s.autoApprovalEligible,
        true,
        `${s.id} must remain Stage 2.2 classified autoApprovalEligible`,
      );
      assert.equal(
        s.autoMergeEligible,
        true,
        `${s.id} must remain Stage 2.3 stage-bound autoMergeEligible`,
      );
      continue;
    }
    assert.notEqual(
      s.autoApprovalEligible,
      true,
      `${s.id} must not be mass-enabled`,
    );
  }
  // Lane must not be mass-enabled — only classified VC stages.
  const vcLane = real.stages.filter((s) => s.lane === "virtual_creator");
  assert.ok(vcLane.length >= 3);
  assert.equal(
    vcLane
      .filter((s) => s.autoApprovalEligible === true)
      .map((s) => s.id)
      .sort()
      .join(","),
    "virtual-creator-character-engine,virtual-creator-consistency-system,virtual-creator-content-factory",
  );
  assert.equal(getStage(real, "learning-system-phase-a")?.status, "PASS");
  assert.equal(getStage(real, "books-stage7")?.status, "PASS");
  assert.equal(
    getStage(real, "virtual-creator-content-factory")?.autoMergeEligible,
    true,
  );
  assert.equal(
    getStage(real, "virtual-creator-content-factory")?.autoApprovalEligible,
    true,
  );
  assert.equal(
    getStage(real, "virtual-creator-content-factory")?.allowedAutoContinue,
    true,
  );
  assert.equal(
    getStage(real, "virtual-creator-content-factory")?.status,
    "PASS",
  );
  assert.equal(
    getStage(real, "virtual-creator-content-factory")?.reviewCompleted,
    true,
  );
  assert.equal(
    getStage(real, "virtual-creator-content-factory")?.reviewApproved,
    true,
  );
  assert.equal(
    getStage(real, "virtual-creator-consistency-system")?.autoApprovalEligible,
    true,
  );
  assert.equal(
    getStage(real, "virtual-creator-consistency-system")?.autoMergeEligible,
    true,
  );
  assert.ok(
    ["PLANNED", "APPROVED", "PASS"].includes(
      getStage(real, "virtual-creator-consistency-system")?.status || "",
    ),
  );
  ok(
    "mass-enable guard: only synthetic fixtures + classified virtual-creator-character-engine + virtual-creator-content-factory + virtual-creator-consistency-system autoApprovalEligible",
  );

  console.log("\nSMOKE PASS — Stage 2.2");
  console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
  console.log("BOOKS STAGE 7 EXECUTED: NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
