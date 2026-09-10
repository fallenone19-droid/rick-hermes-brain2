#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2.3 — safe auto-merge activation smoke.
 * Does NOT execute learning-system-phase-a or Books Stage 7/8.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  evaluateAutoMergeEligibility,
  classifySafeAutoMergeClass,
  AUTO_MERGE_POLICY_VERSION,
  isContentFactoryPackageJsonScriptOnlyChange,
  isConsistencySystemPackageJsonScriptOnlyChange,
  emptyDevelopmentOutput,
  saveDevelopmentOutput,
  loadDevelopmentOutput,
  computeDiffHash,
  prepareDevelopmentPrHandoff,
  reconcileMergeStatus,
  attemptSafeAutoMerge,
  FixturePrHandoffDriver,
  formatAutomationStatus,
  runAutomationLoop,
  __resetAutomationStage2Store,
  __resetDevelopmentOutput,
  __resetAutoApprovalLedger,
} from "../src/lib/rick-dev-orchestrator";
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
      "docs/",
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
  await __resetDevelopmentOutput();
  try {
    await fn();
  } finally {
    await __resetAutomationStage2Store();
    await __resetAutoApprovalLedger();
    await __resetDevelopmentOutput();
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

function mergeCtx(
  stage: RoadmapStage,
  patch: Partial<Parameters<typeof evaluateAutoMergeEligibility>[0]> = {},
) {
  const files =
    (patch.changedFiles as string[] | undefined) || ["docs/safe-note.md"];
  const hash = computeDiffHash({ changedFiles: files });
  return evaluateAutoMergeEligibility({
    stage,
    stageSpec: safeSpec(stage.id, stage.name),
    manifest: emptyDevelopmentOutput({
      changedFiles: files,
      diffHash: hash,
      reviewedDiffHash: hash,
    }),
    testsPass: true,
    auditsPass: true,
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    unresolvedHighCritical: false,
    prDiffHash: hash,
    reviewedDiffHash: hash,
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
    changedFiles: files,
    sourceCommit: "abc",
    stageCanonical: true,
    internalDevelopmentOnly: true,
    ...patch,
  });
}

async function testPolicyMatrix(): Promise<void> {
  console.log("\n--- Auto-merge policy matrix ---");
  assert.equal(AUTO_MERGE_POLICY_VERSION, "2.3.0");
  ok("policy version 2.3.0");

  const safe = baseStage({
    id: "automation-safe-automerge-fixture",
    name: "Safe AutoMerge",
    status: "PASS",
    sequence: 3,
    autoMergeEligible: true,
  });

  const docs = mergeCtx(safe, { changedFiles: ["docs/readme.md"] });
  assert.equal(docs.eligible, true);
  assert.equal(docs.decision, "AUTO");
  ok("1 docs-only eligible PR → auto-merge PASS");

  const report = mergeCtx(safe, {
    changedFiles: [".hermes/development/reports/RICK_X_REPORT.md"],
  });
  assert.equal(report.eligible, true);
  ok("2 report-only eligible PR → PASS");

  const fix = mergeCtx(safe, {
    changedFiles: ["src/lib/rick-dev-orchestrator/fixtures/sample.json"],
  });
  assert.equal(fix.eligible, true);
  ok("3 test fixture cleanup → PASS");

  const no = mergeCtx(
    baseStage({
      id: "automation-safe-automerge-fixture",
      name: "Safe",
      status: "PASS",
      sequence: 3,
      autoMergeEligible: false,
    }),
  );
  assert.equal(no.eligible, false);
  assert.equal(no.decision, "HUMAN");
  ok("4 autoMergeEligible=false → no merge");

  const mism = mergeCtx(safe, {
    changedFiles: ["docs/a.md"],
    manifest: emptyDevelopmentOutput({
      changedFiles: ["docs/b.md"],
      diffHash: "x",
      reviewedDiffHash: "x",
    }),
    prDiffHash: "x",
    reviewedDiffHash: "x",
  });
  assert.equal(mism.eligible, false);
  assert.ok(mism.blockingGates.includes("MANIFEST_FILE_MISMATCH"));
  ok("5 source diff / manifest mismatch → BLOCK");

  const hashMis = mergeCtx(safe, {
    prDiffHash: "aaa",
    reviewedDiffHash: "bbb",
  });
  assert.equal(hashMis.eligible, false);
  assert.ok(hashMis.blockingGates.includes("DIFF_HASH_MISMATCH"));
  ok("6 reviewed hash mismatch → BLOCK");

  const secret = mergeCtx(safe, { secretDetected: true });
  assert.equal(secret.eligible, false);
  assert.ok(secret.blockingGates.includes("SECRET_DETECTED"));
  ok("7 secret-like content → BLOCK");

  const auth = mergeCtx(safe, { changedFiles: ["src/auth/oauth.ts"] });
  assert.equal(auth.eligible, false);
  ok("8 auth file change → BLOCK");

  const sec = mergeCtx(safe, { changedFiles: ["src/security/firewall.ts"] });
  assert.equal(sec.eligible, false);
  ok("9 security file change → BLOCK");

  const net = mergeCtx(safe, { changedFiles: ["src/network/proxy.ts"] });
  assert.equal(net.eligible, false);
  ok("10 firewall/network change → BLOCK");

  for (const f of [
    "src/billing/stripe.ts",
    "src/publish/kdp.ts",
    "src/deploy/prod.ts",
  ]) {
    assert.equal(mergeCtx(safe, { changedFiles: [f] }).eligible, false, f);
  }
  ok("11 money/publish/deploy → BLOCK");

  for (const f of [
    "src/meta/ads.ts",
    "src/etsy/listings.ts",
    "src/kdp/upload.ts",
  ]) {
    assert.equal(mergeCtx(safe, { changedFiles: [f] }).eligible, false, f);
  }
  ok("12 Meta/Etsy/KDP → BLOCK");

  const hw = mergeCtx(
    baseStage({
      id: "automation-safe-automerge-fixture",
      name: "Safe",
      status: "PASS",
      sequence: 3,
      autoMergeEligible: true,
      hardwareGate: true,
    }),
  );
  assert.equal(hw.eligible, false);
  assert.ok(hw.blockingGates.includes("HUMAN_OR_SAFETY_GATE"));
  ok("13 hardware-gated → BLOCK");

  const hi = mergeCtx(safe, { unresolvedHighCritical: true });
  assert.equal(hi.eligible, false);
  assert.ok(hi.blockingGates.includes("HIGH_CRITICAL"));
  ok("14 unresolved HIGH/CRITICAL → BLOCK");

  const rev = mergeCtx(safe, { reviewDecision: "CHANGES_REQUESTED" });
  assert.equal(rev.eligible, false);
  assert.ok(rev.blockingGates.includes("REVIEW_NOT_APPROVE"));
  ok("15 OpenAI not APPROVE → BLOCK");

  const val = mergeCtx(safe, { deterministicValidation: "FAIL" });
  assert.equal(val.eligible, false);
  assert.ok(val.blockingGates.includes("VALIDATION_NOT_PASS"));
  ok("16 deterministic validation fail → BLOCK");

  const conf = mergeCtx(safe, { mergeConflict: true });
  assert.equal(conf.eligible, false);
  assert.ok(conf.blockingGates.includes("MERGE_CONFLICT"));
  ok("17 merge conflict → BLOCK/WAIT");

  const stale = mergeCtx(safe, { branchUpToDate: false });
  assert.equal(stale.eligible, false);
  assert.ok(stale.blockingGates.includes("BRANCH_STALE"));
  ok("18 branch behind main → BLOCK/refresh policy");

  assert.ok(
    classifySafeAutoMergeClass("automation-safe-x", ["docs/a.md"]).includes(
      "synthetic",
    ) ||
      classifySafeAutoMergeClass("automation-safe-x", ["docs/a.md"]) ===
        "synthetic-automation-stage",
  );
  ok("safe class classifier works");

  // --- virtual-creator-character-engine stage-bound safe class ---
  const vcStage = baseStage({
    id: "virtual-creator-character-engine",
    name: "Virtual Creator — Character Engine",
    lane: "virtual_creator",
    status: "PLANNED",
    sequence: 400,
    autoApprovalEligible: true,
    allowedAutoContinue: true,
    autoMergeEligible: true,
    automatedReviewAllowed: true,
    requiresHumanReview: false,
  });

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-character-engine", [
      "src/lib/rick-virtual-creator/character.ts",
    ]),
    "virtual-creator-character-engine",
  );
  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/lib/rick-virtual-creator/character.ts"],
    }).eligible,
    true,
  );
  ok("VC1 Character Engine in-scope library file → eligible");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/character.test.ts",
      ],
    }).eligible,
    true,
  );
  ok("VC2 Character Engine focused test → eligible");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: [
        "scripts/rick-virtual-creator-character-engine-smoke.ts",
      ],
    }).eligible,
    true,
  );
  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: [
        "RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md",
        ".hermes/development/reports/virtual-creator-character-engine-audit.md",
      ],
    }).eligible,
    true,
  );
  ok("VC3 Character Engine smoke/report/audit → eligible");

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-character-engine", [
      "src/lib/rick-books/draft.ts",
    ]),
    "unknown",
  );
  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/lib/rick-books/draft.ts"],
    }).eligible,
    false,
  );
  ok("VC4 unrelated src path → denied");

  assert.equal(
    mergeCtx(vcStage, { changedFiles: ["src/auth/session.ts"] }).eligible,
    false,
  );
  ok("VC5 auth path → denied");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/security/firewall.ts"],
    }).eligible,
    false,
  );
  ok("VC6 security path → denied");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/network/proxy.ts"],
    }).eligible,
    false,
  );
  ok("VC7 network path → denied");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/lib/rick-virtual-creator/secrets.ts"],
    }).eligible,
    false,
  );
  assert.equal(
    mergeCtx(vcStage, { secretDetected: true, changedFiles: [
      "src/lib/rick-virtual-creator/character.ts",
    ] }).eligible,
    false,
  );
  ok("VC8 credential/secret change → denied");

  for (const f of [
    "src/meta/ads.ts",
    "src/etsy/listings.ts",
    "src/kdp/upload.ts",
  ]) {
    assert.equal(mergeCtx(vcStage, { changedFiles: [f] }).eligible, false, f);
  }
  ok("VC9 Meta/Etsy/KDP path → denied");

  for (const f of [
    "src/publish/kdp.ts",
    "src/deploy/prod.ts",
  ]) {
    assert.equal(mergeCtx(vcStage, { changedFiles: [f] }).eligible, false, f);
  }
  ok("VC10 publishing/deploy path → denied");

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-character-engine", [
      "package.json",
    ]),
    "unknown",
  );
  assert.equal(
    mergeCtx(vcStage, { changedFiles: ["package.json"] }).eligible,
    false,
  );
  ok("VC11 dependency/package change → denied");

  const mixed = mergeCtx(vcStage, {
    changedFiles: [
      "src/lib/rick-virtual-creator/character.ts",
      "src/lib/rick-books/draft.ts",
    ],
  });
  assert.equal(mixed.eligible, false);
  assert.ok(mixed.blockingGates.includes("SAFE_CLASS_UNKNOWN"));
  ok("VC12 mixed safe + unsafe diff → denied");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/lib/rick-virtual-creator/character.ts"],
      prDiffHash: "aaa",
      reviewedDiffHash: "bbb",
    }).eligible,
    false,
  );
  ok("VC13 diff hash mismatch → denied");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/lib/rick-virtual-creator/character.ts"],
      reviewDecision: "CHANGES_REQUESTED",
    }).eligible,
    false,
  );
  ok("VC14 OpenAI non-APPROVE → denied");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/lib/rick-virtual-creator/character.ts"],
      deterministicValidation: "FAIL",
    }).eligible,
    false,
  );
  ok("VC15 deterministic validation fail → denied");

  assert.equal(
    mergeCtx(vcStage, {
      changedFiles: ["src/lib/rick-virtual-creator/character.ts"],
      repositoryMergePolicyAllows: false,
    }).eligible,
    false,
  );
  ok("VC16 repository protection remains authoritative");

  // Wrong stage id must not inherit the Character Engine safe class.
  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-content-factory", [
      "src/lib/rick-virtual-creator/character.ts",
    ]),
    "unknown",
  );
  ok("VC17 content-factory cannot use Character Engine core via wrong class inheritance alone");

  // Character Engine class must not auto-merge Content Factory subtree.
  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-character-engine", [
      "src/lib/rick-virtual-creator/content-factory/brief.ts",
    ]),
    "unknown",
  );
  ok("VC18 Character Engine safe class excludes content-factory/ (CE core remains canonical)");

  // --- virtual-creator-content-factory stage-bound safe class ---
  const cfStage = baseStage({
    id: "virtual-creator-content-factory",
    name: "Virtual Creator — Content Factory",
    lane: "virtual_creator",
    status: "PLANNED",
    sequence: 410,
    autoApprovalEligible: true,
    allowedAutoContinue: true,
    autoMergeEligible: true,
    automatedReviewAllowed: true,
    requiresHumanReview: false,
  });

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-content-factory", [
      "src/lib/rick-virtual-creator/content-factory/brief.ts",
    ]),
    "virtual-creator-content-factory",
  );
  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-virtual-creator/content-factory/brief.ts"],
    }).eligible,
    true,
  );
  ok("CF1 Content Factory in-scope code → eligible");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/content-factory/brief.test.ts",
      ],
    }).eligible,
    true,
  );
  ok("CF2 Content Factory focused test → eligible");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: [
        "scripts/rick-virtual-creator-content-factory-smoke.ts",
        "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_REPORT.md",
        ".hermes/development/reports/virtual-creator-content-factory-audit.md",
      ],
    }).eligible,
    true,
  );
  ok("CF3 Content Factory smoke/report/audit → eligible");

  // Character Engine dependency remains read-only/canonical under Content Factory class.
  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-content-factory", [
      "src/lib/rick-virtual-creator/engine.ts",
    ]),
    "unknown",
  );
  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-virtual-creator/engine.ts"],
    }).eligible,
    false,
  );
  ok("CF4 Character Engine core path → denied (read-only/canonical)");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-books/draft.ts"],
    }).eligible,
    false,
  );
  ok("CF5 unrelated src path → denied");

  assert.equal(
    mergeCtx(cfStage, { changedFiles: ["src/auth/session.ts"] }).eligible,
    false,
  );
  ok("CF6 auth path → denied");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/security/firewall.ts"],
    }).eligible,
    false,
  );
  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/network/proxy.ts"],
    }).eligible,
    false,
  );
  ok("CF7 security/network path → denied");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-virtual-creator/content-factory/secrets.ts"],
    }).eligible,
    false,
  );
  assert.equal(
    mergeCtx(cfStage, {
      secretDetected: true,
      changedFiles: ["src/lib/rick-virtual-creator/content-factory/brief.ts"],
    }).eligible,
    false,
  );
  ok("CF8 credential/secret change → denied");

  for (const f of [
    "src/meta/ads.ts",
    "src/etsy/listings.ts",
    "src/kdp/upload.ts",
  ]) {
    assert.equal(mergeCtx(cfStage, { changedFiles: [f] }).eligible, false, f);
  }
  ok("CF9 Meta/Etsy/KDP path → denied");

  for (const f of ["src/publish/kdp.ts", "src/deploy/prod.ts"]) {
    assert.equal(mergeCtx(cfStage, { changedFiles: [f] }).eligible, false, f);
  }
  ok("CF10 publishing/deploy path → denied");

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-content-factory", [
      "package-lock.json",
    ]),
    "unknown",
  );
  assert.equal(
    mergeCtx(cfStage, { changedFiles: ["package-lock.json"] }).eligible,
    false,
  );
  ok("CF11 lockfile edit → denied");

  // package.json without script-only evidence → fail closed
  assert.equal(
    mergeCtx(cfStage, { changedFiles: ["package.json"] }).eligible,
    false,
  );
  ok("CF11b package.json without script-only payloads → denied");

  // dependency-field package.json → denied
  const pkgDepBefore = {
    name: "rick-hermes-brain",
    scripts: { "smoke:x": "echo" },
    dependencies: { leftpad: "1.0.0" },
  };
  const pkgDepAfter = {
    name: "rick-hermes-brain",
    scripts: {
      "smoke:x": "echo",
      "smoke:virtual-creator-content-factory": "npx tsx scripts/cf-smoke.ts",
    },
    dependencies: { leftpad: "1.0.0", "node-html-parser": "^9.0.4" },
  };
  assert.equal(
    isContentFactoryPackageJsonScriptOnlyChange({
      before: pkgDepBefore,
      after: pkgDepAfter,
    }).ok,
    false,
  );
  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/content-factory/brief.ts",
        "package.json",
      ],
      packageJsonBefore: pkgDepBefore,
      packageJsonAfter: pkgDepAfter,
    }).eligible,
    false,
  );
  ok("CF11c dependency-field package.json edit → denied");

  // exact script-only package.json → allowed with CF code
  const pkgScriptBefore = {
    name: "rick-hermes-brain",
    version: "0.1.0",
    scripts: {
      "smoke:virtual-creator-character-engine": "npx tsx scripts/ce-smoke.ts",
    },
    dependencies: { leftpad: "1.0.0" },
  };
  const pkgScriptAfter = {
    name: "rick-hermes-brain",
    version: "0.1.0",
    scripts: {
      "smoke:virtual-creator-character-engine": "npx tsx scripts/ce-smoke.ts",
      "smoke:virtual-creator-content-factory": "npx tsx scripts/cf-smoke.ts",
      "audit:virtual-creator-content-factory": "npx tsx scripts/cf-audit.ts",
    },
    dependencies: { leftpad: "1.0.0" },
  };
  assert.equal(
    isContentFactoryPackageJsonScriptOnlyChange({
      before: pkgScriptBefore,
      after: pkgScriptAfter,
    }).ok,
    true,
  );
  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-content-factory", [
      "src/lib/rick-virtual-creator/content-factory/brief.ts",
      "package.json",
    ]),
    "virtual-creator-content-factory",
  );
  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/content-factory/brief.ts",
        "package.json",
      ],
      packageJsonBefore: pkgScriptBefore,
      packageJsonAfter: pkgScriptAfter,
    }).eligible,
    true,
  );
  ok("CF11d package.json exact script-only rule → PASS");

  // mixed CF + Character Engine report pollution → denied
  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/content-factory/brief.ts",
        "RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md",
      ],
    }).eligible,
    false,
  );
  ok("CF11e mixed safe + Character Engine report pollution → denied");

  const cfMixed = mergeCtx(cfStage, {
    changedFiles: [
      "src/lib/rick-virtual-creator/content-factory/brief.ts",
      "src/lib/rick-books/draft.ts",
    ],
  });
  assert.equal(cfMixed.eligible, false);
  assert.ok(cfMixed.blockingGates.includes("SAFE_CLASS_UNKNOWN"));
  ok("CF12 mixed safe + unsafe diff → denied");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-virtual-creator/content-factory/brief.ts"],
      prDiffHash: "aaa",
      reviewedDiffHash: "bbb",
    }).eligible,
    false,
  );
  ok("CF13 diff hash mismatch → denied");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-virtual-creator/content-factory/brief.ts"],
      reviewDecision: "CHANGES_REQUESTED",
    }).eligible,
    false,
  );
  ok("CF14 OpenAI non-APPROVE → denied");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-virtual-creator/content-factory/brief.ts"],
      deterministicValidation: "FAIL",
    }).eligible,
    false,
  );
  ok("CF15 deterministic validation fail → denied");

  assert.equal(
    mergeCtx(cfStage, {
      changedFiles: ["src/lib/rick-virtual-creator/content-factory/brief.ts"],
      repositoryMergePolicyAllows: false,
    }).eligible,
    false,
  );
  ok("CF16 repository protection remains authoritative");

  // Character Engine / Content Factory must not inherit Consistency System class.
  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-character-engine", [
      "src/lib/rick-virtual-creator/consistency-system/engine.ts",
    ]),
    "unknown",
  );
  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-content-factory", [
      "src/lib/rick-virtual-creator/consistency-system/engine.ts",
    ]),
    "unknown",
  );
  ok("CS0 CE/CF classes exclude consistency-system/");

  // --- virtual-creator-consistency-system stage-bound safe class ---
  const csStage = baseStage({
    id: "virtual-creator-consistency-system",
    name: "Virtual Creator — Consistency System",
    lane: "virtual_creator",
    status: "PLANNED",
    sequence: 420,
    autoApprovalEligible: true,
    allowedAutoContinue: true,
    autoMergeEligible: true,
    automatedReviewAllowed: true,
    requiresHumanReview: false,
  });

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-consistency-system", [
      "src/lib/rick-virtual-creator/consistency-system/engine.ts",
    ]),
    "virtual-creator-consistency-system",
  );
  assert.equal(
    mergeCtx(csStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/consistency-system/engine.ts",
      ],
    }).eligible,
    true,
  );
  ok("CS1 Consistency System in-scope code → eligible");

  assert.equal(
    mergeCtx(csStage, {
      changedFiles: [
        "scripts/rick-virtual-creator-consistency-system-smoke.ts",
        "RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_REPORT.md",
      ],
    }).eligible,
    true,
  );
  ok("CS2 Consistency System smoke/report → eligible");

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-consistency-system", [
      "src/lib/rick-virtual-creator/engine.ts",
    ]),
    "unknown",
  );
  assert.equal(
    mergeCtx(csStage, {
      changedFiles: ["src/lib/rick-virtual-creator/engine.ts"],
    }).eligible,
    false,
  );
  ok("CS3 Character Engine core path → denied");

  assert.equal(
    classifySafeAutoMergeClass("virtual-creator-consistency-system", [
      "src/lib/rick-virtual-creator/content-factory/engine.ts",
    ]),
    "unknown",
  );
  assert.equal(
    mergeCtx(csStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/content-factory/engine.ts",
      ],
    }).eligible,
    false,
  );
  ok("CS4 Content Factory core path → denied");

  assert.equal(
    mergeCtx(csStage, {
      changedFiles: ["src/lib/rick-books/draft.ts"],
    }).eligible,
    false,
  );
  ok("CS5 unrelated src path → denied");

  assert.equal(
    mergeCtx(csStage, { changedFiles: ["package-lock.json"] }).eligible,
    false,
  );
  ok("CS6 lockfile edit → denied");

  assert.equal(
    mergeCtx(csStage, { changedFiles: ["package.json"] }).eligible,
    false,
  );
  ok("CS7 package.json without script-only payloads → denied");

  const csPkgBefore = {
    name: "rick-hermes-brain",
    version: "0.1.0",
    scripts: {
      "smoke:virtual-creator-content-factory": "npx tsx scripts/cf-smoke.ts",
    },
    dependencies: { leftpad: "1.0.0" },
  };
  const csPkgAfter = {
    name: "rick-hermes-brain",
    version: "0.1.0",
    scripts: {
      "smoke:virtual-creator-content-factory": "npx tsx scripts/cf-smoke.ts",
      "smoke:virtual-creator-consistency-system": "npx tsx scripts/cs-smoke.ts",
      "audit:virtual-creator-consistency-system": "npx tsx scripts/cs-audit.ts",
    },
    dependencies: { leftpad: "1.0.0" },
  };
  assert.equal(
    isConsistencySystemPackageJsonScriptOnlyChange({
      before: csPkgBefore,
      after: csPkgAfter,
    }).ok,
    true,
  );
  assert.equal(
    mergeCtx(csStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/consistency-system/engine.ts",
        "package.json",
      ],
      packageJsonBefore: csPkgBefore,
      packageJsonAfter: csPkgAfter,
    }).eligible,
    true,
  );
  ok("CS8 package.json exact script-only rule → PASS");

  const csMixed = mergeCtx(csStage, {
    changedFiles: [
      "src/lib/rick-virtual-creator/consistency-system/engine.ts",
      "src/lib/rick-books/draft.ts",
    ],
  });
  assert.equal(csMixed.eligible, false);
  assert.ok(csMixed.blockingGates.includes("SAFE_CLASS_UNKNOWN"));
  ok("CS9 mixed safe + unsafe diff → denied");

  assert.equal(
    mergeCtx(csStage, {
      changedFiles: [
        "src/lib/rick-virtual-creator/consistency-system/engine.ts",
      ],
      repositoryMergePolicyAllows: false,
    }).eligible,
    false,
  );
  ok("CS10 repository protection remains authoritative");
}

async function handoffOpts(
  stage: RoadmapStage,
  driver: FixturePrHandoffDriver,
  patch: Record<string, unknown> = {},
) {
  const files = (patch.verifiedFiles as string[]) || ["docs/stage23-safe.md"];
  return {
    runId: "run_s23_1",
    stage,
    stageSpec: safeSpec(stage.id, stage.name),
    baseCommit: "abc",
    branch: "rick/dev/s23",
    changedFiles: files,
    verifiedFiles: files,
    testResults: [{ command: "fixture:smoke", result: "PASS" }],
    auditResults: [{ command: "fixture:audit", result: "PASS" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    policyValidation: "PASS",
    sourceClassification: "SOURCE_CHANGE_EXPECTED" as const,
    nextPlannedStage: null,
    autoApprovalDecision: null,
    driver,
    repositoryMergePolicyAllows: true,
    ...patch,
  };
}

async function testPrIdempotencyAndRepoProtection(): Promise<void> {
  console.log("\n--- PR / merge idempotency + repo protection ---");
  const stage = baseStage({
    id: "automation-safe-automerge-fixture",
    name: "Safe AutoMerge",
    status: "PASS",
    sequence: 3,
    autoMergeEligible: true,
  });
  const driver = new FixturePrHandoffDriver();
  driver.allowAutoMerge = true;

  const h1 = await prepareDevelopmentPrHandoff(
    await handoffOpts(stage, driver, { runId: "run_s23_1" }),
  );
  assert.equal(h1.waitingMerge, true);
  assert.equal(h1.autoMerged, false);
  assert.equal(h1.manifest.mergeEligible, true);
  assert.ok(
    ["MERGE_POLICY_PASS", "MERGE_PENDING", "PR_CREATED"].includes(
      h1.manifest.status,
    ),
  );
  const prId = h1.manifest.prId!;
  ok("19a wake A creates verified PR (deferred auto-merge)");

  const h2 = await prepareDevelopmentPrHandoff(
    await handoffOpts(stage, driver, { runId: "run_s23_1" }),
  );
  assert.equal(h2.prCreated, false);
  assert.equal(h2.manifest.prId, prId);
  assert.equal(driver.created.size, 1);
  ok("19 duplicate wake → no duplicate PR/merge");

  const am1 = await attemptSafeAutoMerge({
    driver,
    stage,
    stageSpec: safeSpec(stage.id, stage.name),
    repositoryMergePolicyAllows: true,
    sourceCommit: "abc",
  });
  assert.equal(am1.ok, true, am1.detail);
  assert.equal(am1.autoMerged, true);
  assert.equal(am1.manifest.status, "MERGED");
  ok("19b wake B: merge policy + auto-merge");

  const am2 = await attemptSafeAutoMerge({
    driver,
    stage,
    repositoryMergePolicyAllows: true,
  });
  assert.equal(am2.autoMerged, true);
  assert.equal(driver.merged.size, 1);
  ok("19c merge idempotent — no duplicate merge");

  await __resetDevelopmentOutput();
  const driver2 = new FixturePrHandoffDriver();
  driver2.allowAutoMerge = false;
  const hBlocked = await prepareDevelopmentPrHandoff(
    await handoffOpts(stage, driver2, {
      runId: "run_s23_prot",
      branch: "rick/dev/s23p",
      repositoryMergePolicyAllows: false,
    }),
  );
  assert.equal(hBlocked.manifest.mergeEligible, false);
  const amBlocked = await attemptSafeAutoMerge({
    driver: driver2,
    stage,
    repositoryMergePolicyAllows: false,
  });
  assert.equal(amBlocked.autoMerged, false);
  ok("22 repository protection respected");
}

async function testThreeWakeAutoMerge(): Promise<void> {
  console.log("\n--- Three-wake safe auto-merge acceptance ---");
  const stage = baseStage({
    id: "automation-safe-automerge-fixture",
    name: "Safe AutoMerge Fixture",
    status: "APPROVED",
    sequence: 193,
    autoMergeEligible: true,
    autoApprovalEligible: true,
    allowedAutoContinue: false,
  });
  await seedRoadmap([stage]);
  await __resetAutomationStage2Store();
  await __resetDevelopmentOutput();

  const driver = new FixturePrHandoffDriver();
  driver.allowAutoMerge = true;
  const files = ["docs/stage23-e2e.md"];

  const wakeA = await prepareDevelopmentPrHandoff(
    await handoffOpts(stage, driver, {
      runId: "run_wake_a_s23",
      branch: "rick/dev/s23-e2e",
      verifiedFiles: files,
      changedFiles: files,
      baseCommit: "wakeA",
    }),
  );
  assert.equal(wakeA.autoMerged, false);
  assert.equal(wakeA.waitingMerge, true);
  assert.ok(wakeA.manifest.prId);
  assert.equal(wakeA.manifest.mergeEligible, true);
  ok(`WAKE A: PR ${wakeA.manifest.prId} created; auto-merge deferred`);

  // Persist WAITING_MERGE-compatible development output for loop
  await saveDevelopmentOutput({
    ...wakeA.manifest,
    status:
      wakeA.manifest.status === "MERGE_POLICY_PASS"
        ? "MERGE_POLICY_PASS"
        : "MERGE_PENDING",
  });

    // WAKE B — evaluate merge policy + auto-merge (same path the loop uses)
  const am = await attemptSafeAutoMerge({
    driver,
    stage,
    stageSpec: safeSpec(stage.id, stage.name),
    repositoryMergePolicyAllows: true,
    sourceCommit: "wakeB",
  });
  assert.equal(am.autoMerged, true, am.detail);
  const merged = am.manifest;
  // Also exercise the loop WAIT_FOR_MERGE path on an already-MERGED manifest (idempotent)
  await saveDevelopmentOutput(merged);
  const wakeBLoop = await runAutomationLoop({
    maxStagesPerRun: 1,
    fixtureMode: true,
    silentNotify: true,
    skipFetch: true,
    freshnessOverride: freshOk("wakeB"),
    prDriver: driver,
  });
  assert.equal(merged.status, "MERGED");
  assert.equal(merged.mergeDecision, "AUTO");
  ok(
    `WAKE B: auto-merged loopDecision=${wakeBLoop.decision} status=${merged.status}`,
  );

  // Loop post-merge resume may clear DEVELOPMENT_OUTPUT; restore MERGED snapshot
  // for explicit reconcileMergeStatus proof (idempotent MERGED → resumeFreshMain).
  await saveDevelopmentOutput(merged);
  const recon = await reconcileMergeStatus({
    driver,
    expectedDiffHash: merged.reviewedDiffHash,
  });
  assert.equal(recon.resumeFreshMain, true);
  assert.equal(recon.status, "MERGED");
  ok("WAKE C: fresh-main resume (no chat context required)");

  const status = await formatAutomationStatus({ skipFetch: true });
  assert.ok(status.includes("PR:"));
  assert.ok(
    status.includes("MERGE POLICY:") ||
      status.includes("MERGE STATE:") ||
      status.includes("MERGE:"),
  );
  ok("status UX includes PR / merge policy sections");

  ok("20 merge completion → fresh-main resume");
  ok("21 no chat memory required");
}

async function main() {
  console.log("=== smoke:dev-automation-stage2-3 ===");
  console.log(`policy=${AUTO_MERGE_POLICY_VERSION}`);

  await withIsolatedStore(async () => {
    await testPolicyMatrix();
    await testPrIdempotencyAndRepoProtection();
    await testThreeWakeAutoMerge();
  });

  console.log("\nSMOKE PASS — Stage 2.3");
  console.log("MANUAL MERGE CLICK: REMOVED (safe eligible only)");
  console.log("CHAT DEPENDENCY: REMOVED");
  console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
  console.log("BOOKS STAGE 8: NOT INVENTED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
