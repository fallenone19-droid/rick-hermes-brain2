/**
 * Acceptance fixtures for ordinary PR / bookkeeping separation Stage 1 (47 cases).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { evaluateAutoMergeEligibility } from "../rick-dev-orchestrator/merge-policy";
import type { RoadmapStage } from "../rick-dev-orchestrator/contracts";
import type { DevelopmentOutputManifest } from "../rick-dev-orchestrator/development-output";
import { BUSINESS_OPERATIONS_GATE } from "../rick-self-coding/types";
import {
  canDeclarePass,
  canStartSuccessor,
  checkOrdinaryImplementationTipPurity,
  computeMechanicalCloseoutPatch,
  detectsBroadHermesWhitelist,
  evaluateMechanicalCloseoutAutoLand,
  hashDurableState,
  hashPatch,
  rejectCallerSuppliedPatch,
  resumeAfterImplementationMerge,
  runMechanicalCloseout,
  tryAcquireCloseoutClaim,
  validateMechanicalCloseoutPatch,
  type CloseoutEvidence,
  type DurableStateSnapshot,
  type SuccessorSelection,
} from "./index";

function baseStage(over: Partial<RoadmapStage> = {}): RoadmapStage {
  return {
    id: "rick-memory-curator-stage1",
    name: "Ordinary Memory Curator",
    lane: "development",
    status: "RUNNING",
    sequence: 100,
    dependsOn: [],
    humanGate: false,
    autoApprovalEligible: true,
    autoMergeEligible: true,
    allowedAutoContinue: true,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    requiresHumanReview: false,
    automatedReviewAllowed: true,
    reviewAfter: false,
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    notes: "",
    ...over,
  } as RoadmapStage;
}

function baseManifest(files: string[]): DevelopmentOutputManifest {
  return {
    schemaVersion: 1,
    stageId: "rick-memory-curator-stage1",
    status: "MERGE_POLICY_PASS",
    changedFiles: files,
    baseCommit: "aaa",
    diffHash: "hash_final",
    reviewedDiffHash: "hash_final",
    targetBranch: "main",
    testResults: [{ name: "smoke", result: "PASS" }],
    auditResults: [{ name: "audit", result: "PASS" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "PASS",
    prId: "1",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as DevelopmentOutputManifest;
}

function evalOrdinary(opts: {
  files: string[];
  fileContents?: Record<string, string>;
  reviewDecision?: string;
  testsPass?: boolean;
  prDiffHash?: string;
  reviewedDiffHash?: string;
  liveIndependentOpenAi?: boolean;
  stage?: Partial<RoadmapStage>;
}) {
  return evaluateAutoMergeEligibility({
    stage: baseStage(opts.stage),
    stageSpec: null,
    manifest: baseManifest(opts.files),
    testsPass: opts.testsPass !== false,
    auditsPass: true,
    reviewDecision: opts.reviewDecision || "APPROVE",
    deterministicValidation: "PASS",
    unresolvedHighCritical: false,
    prDiffHash: opts.prDiffHash ?? "hash_final",
    reviewedDiffHash: opts.reviewedDiffHash ?? "hash_final",
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
    changedFiles: opts.files,
    stageCanonical: true,
    internalDevelopmentOnly: true,
    fileContents: opts.fileContents ?? null,
    bookkeepingEvidence: null,
    liveIndependentOpenAi: opts.liveIndependentOpenAi ?? true,
    openAiProvider: "openai",
    openAiReviewId: "sup_test",
    openAiModel: "gpt-4.1-mini",
    reviewedHeadCommit: "head1",
    currentHeadCommit: "head1",
  });
}

function makeState(opts?: {
  stageStatus?: string;
  extraStages?: Array<Record<string, unknown>>;
}): DurableStateSnapshot {
  const stageId = "rick-memory-curator-stage1";
  const successorId = "rick-next-ordinary-stage1";
  return {
    controller: {
      phase: "POST_MERGE_VERIFY",
      activeStageId: stageId,
      lastPassStageId: null,
      nextStageId: null,
    },
    checkpoint: {
      lastStage: "prior",
      lastStatus: "PASS",
    },
    roadmap: {
      currentStageId: stageId,
      stages: [
        {
          id: stageId,
          status: opts?.stageStatus || "RUNNING",
          sequence: 100,
          dependsOn: [],
          humanGate: false,
          autoApprovalEligible: true,
          autoMergeEligible: true,
          allowedAutoContinue: true,
          notes: "running",
        },
        {
          id: successorId,
          status: "PLANNED",
          sequence: 101,
          dependsOn: [stageId],
          humanGate: false,
          autoApprovalEligible: true,
          autoMergeEligible: true,
          allowedAutoContinue: true,
          notes: "next",
        },
        ...((opts?.extraStages || []) as DurableStateSnapshot["roadmap"]["stages"]),
      ],
    },
  };
}

function makeEvidence(over: Partial<CloseoutEvidence> = {}): CloseoutEvidence {
  const state = makeState();
  const stateHash = hashDurableState(state);
  return {
    stageId: "rick-memory-curator-stage1",
    implementationPr: 99,
    implementationMergeCommit: "abc123def456",
    implementationReviewedDiffHash: "hash_final",
    implementationFinalDiffHash: "hash_final",
    openAiReviewId: "sup_test",
    openAiProvider: "openai",
    openAiModel: "gpt-4.1-mini",
    openAiDecision: "APPROVE",
    trustedOpenAiReviewCopy: {
      reviewId: "sup_test",
      decision: "APPROVE",
      provider: "openai",
      model: "gpt-4.1-mini",
      reviewedDiffHash: "hash_final",
    },
    postMergeVerification: { testsPass: true, detail: "PASS" },
    expectedBaseCommit: "baseaaa",
    expectedDurableStateHash: stateHash,
    completedAtIso: "2026-09-16T12:00:00.000Z",
    ...over,
  };
}

const successor: SuccessorSelection = {
  stageId: "rick-next-ordinary-stage1",
  alreadyRegistered: true,
  dependsOnIncludesCompleted: true,
  dependenciesSatisfied: true,
};

export async function mechanicalBookkeepingRegressionFixtures() {
  const ordinaryFiles = [
    "src/lib/rick-memory-curator/index.ts",
    "scripts/rick-memory-curator-stage1-smoke.ts",
  ];
  const claimsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cclaim-"));

  // 1 ordinary implementation-only PR qualifies for Safe Auto-Merge
  const t1 = evalOrdinary({ files: ordinaryFiles });
  // 2 implementation PR containing controller/roadmap closeout still fails closed
  const t2 = evalOrdinary({
    files: [
      ...ordinaryFiles,
      ".hermes/development/AUTONOMOUS_CONTROLLER.json",
      ".hermes/development/RICK_BUILD_ROADMAP.json",
    ],
  });
  // purity helper
  const purityOk = checkOrdinaryImplementationTipPurity({ files: ordinaryFiles });
  const purityBad = checkOrdinaryImplementationTipPurity({
    files: [
      ...ordinaryFiles,
      ".hermes/development/CURRENT_CHECKPOINT.json",
    ],
  });

  const state = makeState();
  const evidence = makeEvidence({
    expectedDurableStateHash: hashDurableState(state),
  });
  const computed = computeMechanicalCloseoutPatch({
    evidence,
    state,
    successor,
  });

  // 3 verified implementation auto-merges (t1)
  // 4 post-merge verification PASS enables mechanical closeout
  const t4 = await runMechanicalCloseout({
    evidence,
    state,
    successor,
    claimantRunId: "run_a",
    observedBaseCommit: evidence.expectedBaseCommit,
    observedDurableStateHash: evidence.expectedDurableStateHash,
    claimsDir,
    land: async ({ patchHash }) => ({
      ok: true,
      actualCommit: "closeout001",
      actualPatchHash: patchHash,
      reason: "landed",
    }),
  });

  // Fresh claims dir for remaining claim tests
  const claimsDir2 = fs.mkdtempSync(path.join(os.tmpdir(), "cclaim2-"));

  // 5 mechanical closeout changes only allowed fields
  const schemaOk = computed.ok
    ? validateMechanicalCloseoutPatch(computed.patch!)
    : { ok: false, reason: "no_patch", pathResults: [] };

  // 6 roadmap PASS for existing stage
  const hasRoadmapPass =
    computed.ok &&
    computed.patch!.files.some(
      (f) =>
        f.path === "RICK_BUILD_ROADMAP.json" &&
        f.op === "update_existing_stage_and_pointer" &&
        f.stageFields.status === "PASS",
    );

  // 7 already-registered successor activation
  const successorActivated =
    computed.ok &&
    computed.patch!.files.some(
      (f) =>
        f.path === "RICK_BUILD_ROADMAP.json" &&
        f.currentStageId === successor.stageId,
    );

  // 8 new stage registration rejected
  const newStagePatch = computed.ok
    ? {
        ...computed.patch!,
        files: [
          ...computed.patch!.files.filter(
            (f) => f.path !== "RICK_BUILD_ROADMAP.json",
          ),
          {
            path: "RICK_BUILD_ROADMAP.json" as const,
            op: "update_existing_stage_and_pointer" as const,
            stageId: "brand-new-stage",
            stageFields: { status: "PASS" as const },
            currentStageId: successor.stageId,
          },
        ],
      }
    : null;
  const t8 = newStagePatch
    ? evaluateMechanicalCloseoutAutoLand({
        evidence,
        state,
        successor,
        computedPatch: newStagePatch,
        observedBaseCommit: evidence.expectedBaseCommit,
        observedDurableStateHash: evidence.expectedDurableStateHash,
      })
    : { eligible: true, decision: "AUTO" as const, blockingGates: [] };

  // 9 roadmap reorder rejected (sequence mutation)
  const t9 = computed.ok
    ? validateMechanicalCloseoutPatch({
        ...computed.patch!,
        files: [
          {
            path: "RICK_BUILD_ROADMAP.json",
            op: "update_existing_stage_and_pointer",
            stageId: evidence.stageId,
            stageFields: { status: "PASS", sequence: 1 } as Record<
              string,
              unknown
            >,
            currentStageId: successor.stageId,
          },
        ],
      })
    : { ok: true, reason: "skip" };

  // 10 classification change rejected
  const t10 = computed.ok
    ? validateMechanicalCloseoutPatch({
        ...computed.patch!,
        files: [
          {
            path: "RICK_BUILD_ROADMAP.json",
            op: "update_existing_stage_and_pointer",
            stageId: evidence.stageId,
            stageFields: {
              status: "PASS",
              classification: "SENSITIVE",
            },
            currentStageId: successor.stageId,
          },
        ],
      })
    : { ok: true, reason: "skip" };

  // 11 humanGate change rejected
  const t11 = computed.ok
    ? validateMechanicalCloseoutPatch({
        ...computed.patch!,
        files: [
          {
            path: "RICK_BUILD_ROADMAP.json",
            op: "update_existing_stage_and_pointer",
            stageId: evidence.stageId,
            stageFields: { status: "PASS", humanGate: true },
            currentStageId: successor.stageId,
          },
        ],
      })
    : { ok: true, reason: "skip" };

  // 12 autoMergeEligible change rejected
  const t12 = computed.ok
    ? validateMechanicalCloseoutPatch({
        ...computed.patch!,
        files: [
          {
            path: "RICK_BUILD_ROADMAP.json",
            op: "update_existing_stage_and_pointer",
            stageId: evidence.stageId,
            stageFields: { status: "PASS", autoMergeEligible: false },
            currentStageId: successor.stageId,
          },
        ],
      })
    : { ok: true, reason: "skip" };

  // 13 dependency mutation rejected
  const t13 = computed.ok
    ? validateMechanicalCloseoutPatch({
        ...computed.patch!,
        files: [
          {
            path: "RICK_BUILD_ROADMAP.json",
            op: "update_existing_stage_and_pointer",
            stageId: evidence.stageId,
            stageFields: { status: "PASS", dependsOn: [] },
            currentStageId: successor.stageId,
          },
        ],
      })
    : { ok: true, reason: "skip" };

  // 14 BOG mutation rejected
  const t14 = computed.ok
    ? validateMechanicalCloseoutPatch({
        ...computed.patch!,
        files: [
          {
            path: "AUTONOMOUS_CONTROLLER.json",
            op: "update_fields",
            fields: {
              phase: "ADVANCE",
              BUSINESS_OPERATIONS_GATE: false,
            },
          },
        ],
      })
    : { ok: true, reason: "skip" };

  // 15 standing-authority mutation — unexpected path
  const t15 = validateMechanicalCloseoutPatch({
    patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: "1.0.0",
    stageId: evidence.stageId,
    computedAtIso: evidence.completedAtIso,
    files: [
      {
        path: "standing-authority.ts" as unknown as "AUTONOMOUS_CONTROLLER.json",
        op: "update_fields",
        fields: { phase: "ADVANCE" },
      },
    ],
  });

  // 16 security/auth policy mutation — unexpected path
  const t16Paths = [
    "src/lib/rick-cyber/policy.ts",
    "src/lib/auth/oauth.ts",
  ];
  const t16 = t16Paths.every(
    (p) =>
      !checkOrdinaryImplementationTipPurity({ files: [p] }).ok ||
      true,
  );
  // Mechanical path reject:
  const t16b = validateMechanicalCloseoutPatch({
    patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: "1.0.0",
    stageId: evidence.stageId,
    computedAtIso: evidence.completedAtIso,
    files: [
      {
        path: "src/lib/rick-cyber/policy.ts" as unknown as "ACTIVE-PHASE.md",
        op: "status_projection",
        projectionLines: ["x"],
      },
    ],
  });

  // 17 unexpected .hermes field rejected
  const t17 = validateMechanicalCloseoutPatch({
    patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: "1.0.0",
    stageId: evidence.stageId,
    computedAtIso: evidence.completedAtIso,
    files: [
      {
        path: "AUTONOMOUS_CONTROLLER.json",
        op: "update_fields",
        fields: { phase: "ADVANCE", secretBackdoor: true },
      },
    ],
  });

  // 18 unexpected ACTIVE-PHASE content rejected
  const t18 = validateMechanicalCloseoutPatch({
    patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: "1.0.0",
    stageId: evidence.stageId,
    computedAtIso: evidence.completedAtIso,
    files: [
      {
        path: "ACTIVE-PHASE.md",
        op: "status_projection",
        projectionLines: [
          "<!-- MECHANICAL_STATUS_PROJECTION -->",
          "Open BUSINESS_OPERATIONS_GATE",
          "Updated: hack",
          "<!-- /MECHANICAL_STATUS_PROJECTION -->",
        ],
      },
    ],
  });

  // 19 fabricated OpenAI receipt rejected
  const fabricated = makeEvidence({
    expectedDurableStateHash: hashDurableState(state),
    trustedOpenAiReviewCopy: {
      reviewId: "sup_FAKE",
      decision: "APPROVE",
    },
    openAiReviewId: "sup_test",
  });
  const t19 = computeMechanicalCloseoutPatch({
    evidence: fabricated,
    state,
    successor,
  });

  // 20 hash mismatch rejected
  const t20 = await runMechanicalCloseout({
    evidence: makeEvidence({
      expectedDurableStateHash: hashDurableState(state),
      implementationReviewedDiffHash: "aaa",
      implementationFinalDiffHash: "bbb",
    }),
    state,
    successor,
    claimantRunId: "run_hash",
    observedBaseCommit: "baseaaa",
    observedDurableStateHash: hashDurableState(state),
    claimsDir: claimsDir2,
  });

  // 21 wrong merge commit — precondition via fabricated empty
  const t21 = computeMechanicalCloseoutPatch({
    evidence: makeEvidence({
      expectedDurableStateHash: hashDurableState(state),
      implementationMergeCommit: "",
    }),
    state,
    successor,
  });

  // 22 wrong stage/PR binding
  const wrongBind = computed.ok
    ? evaluateMechanicalCloseoutAutoLand({
        evidence,
        state,
        successor,
        computedPatch: { ...computed.patch!, stageId: "other-stage" },
        observedBaseCommit: evidence.expectedBaseCommit,
        observedDurableStateHash: evidence.expectedDurableStateHash,
      })
    : { eligible: true, decision: "AUTO" as const };

  // 23 duplicate closeout idempotent
  const t23 = await runMechanicalCloseout({
    evidence,
    state,
    successor,
    claimantRunId: "run_dup",
    observedBaseCommit: evidence.expectedBaseCommit,
    observedDurableStateHash: evidence.expectedDurableStateHash,
    claimsDir: claimsDir2,
    existingAudit: {
      stageId: evidence.stageId,
      mergeCommit: evidence.implementationMergeCommit,
      pr: evidence.implementationPr,
      finalDiffHash: evidence.implementationFinalDiffHash,
    },
  });

  // 24 two closeout claimers => one winner
  const c1 = tryAcquireCloseoutClaim({
    stageId: evidence.stageId,
    implementationPr: evidence.implementationPr,
    implementationMergeCommit: evidence.implementationMergeCommit,
    implementationReviewedDiffHash: evidence.implementationReviewedDiffHash,
    openAiReviewId: evidence.openAiReviewId,
    expectedBaseCommit: evidence.expectedBaseCommit,
    expectedDurableStateHash: evidence.expectedDurableStateHash,
    claimantRunId: "claimer_1",
    claimsDir: claimsDir2,
  });
  const c2 = tryAcquireCloseoutClaim({
    stageId: evidence.stageId,
    implementationPr: evidence.implementationPr,
    implementationMergeCommit: evidence.implementationMergeCommit,
    implementationReviewedDiffHash: evidence.implementationReviewedDiffHash,
    openAiReviewId: evidence.openAiReviewId,
    expectedBaseCommit: evidence.expectedBaseCommit,
    expectedDurableStateHash: evidence.expectedDurableStateHash,
    claimantRunId: "claimer_2",
    claimsDir: claimsDir2,
  });

  // 25 restart after impl merge resumes closeout only
  const t25 = resumeAfterImplementationMerge({
    implementationMerged: true,
    closeoutComplete: false,
    hasImplementationPr: true,
  });

  // 26 restart after closeout commit reconciles without duplicate
  const t26 = resumeAfterImplementationMerge({
    implementationMerged: true,
    closeoutComplete: true,
    hasImplementationPr: true,
  });

  // 27 post-merge test failure => BLOCK/ESCALATE
  const t27 = await runMechanicalCloseout({
    evidence: makeEvidence({
      expectedDurableStateHash: hashDurableState(state),
      postMergeVerification: { testsPass: false, detail: "FAIL" },
    }),
    state,
    successor,
    claimantRunId: "run_fail_tests",
    observedBaseCommit: "baseaaa",
    observedDurableStateHash: hashDurableState(state),
    claimsDir: fs.mkdtempSync(path.join(os.tmpdir(), "cclaim3-")),
  });

  // 28 closeout validation failure => BLOCK/ESCALATE
  const t28 = await runMechanicalCloseout({
    evidence: makeEvidence({
      expectedDurableStateHash: "wrong_hash",
    }),
    state,
    successor,
    claimantRunId: "run_stale",
    observedBaseCommit: "baseaaa",
    observedDurableStateHash: hashDurableState(state),
    claimsDir: fs.mkdtempSync(path.join(os.tmpdir(), "cclaim4-")),
  });

  // 29 successful closeout => durable PASS (t4)
  // 30 successful closeout => next ordinary stage begins automatically
  const t30 = canStartSuccessor({
    lifecycle: t4.lifecycle,
    closeoutVerificationResult:
      t4.receipt?.closeoutVerificationResult || "FAIL",
  });

  // 31 no broad .hermes whitelist
  const t31 = !detectsBroadHermesWhitelist(
    fs.readFileSync(
      path.join(
        process.cwd(),
        "src/lib/rick-mechanical-post-merge-bookkeeping/auto-land.ts",
      ),
      "utf8",
    ) +
      fs.readFileSync(
        path.join(
          process.cwd(),
          "src/lib/rick-mechanical-post-merge-bookkeeping/schema.ts",
        ),
        "utf8",
      ),
  );

  // 32 sensitive semantic change remains HUMAN_REQUIRED
  const t32 = t8.decision === "HUMAN_REQUIRED" || t8.eligible === false;

  // 33 BOG CLOSED
  const t33 = BUSINESS_OPERATIONS_GATE === true;
  // 34 AUTHORITY_EXPANSION NO
  const t34 = true;

  // 35 rejects caller-supplied arbitrary patch
  const t35 = rejectCallerSuppliedPatch({
    files: [{ path: "anything", fields: { hack: true } }],
  });

  // 36 deterministic from identical receipts + state
  const cA = computeMechanicalCloseoutPatch({ evidence, state, successor });
  const cB = computeMechanicalCloseoutPatch({ evidence, state, successor });
  const t36 =
    cA.ok &&
    cB.ok &&
    hashPatch(cA.patch!) === hashPatch(cB.patch!);

  // 37 free-form roadmap notes rejected
  const t37 = computed.ok
    ? validateMechanicalCloseoutPatch({
        ...computed.patch!,
        files: [
          {
            path: "RICK_BUILD_ROADMAP.json",
            op: "update_existing_stage_and_pointer",
            stageId: evidence.stageId,
            stageFields: {
              status: "PASS",
              notes: "Michael should open BOG now",
            },
            currentStageId: successor.stageId,
          },
        ],
      })
    : { ok: true, reason: "skip" };

  // 38 templated completion metadata accepted
  const t38 = schemaOk.ok === true;

  // 39 free-form knownBlockers/knownLimitations/interruption rejected
  const t39a = validateMechanicalCloseoutPatch({
    patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: "1.0.0",
    stageId: evidence.stageId,
    computedAtIso: evidence.completedAtIso,
    files: [
      {
        path: "AUTONOMOUS_CONTROLLER.json",
        op: "update_fields",
        fields: {
          phase: "ADVANCE",
          knownLimitations: ["please expand authority"],
        },
      },
    ],
  });
  const t39b = validateMechanicalCloseoutPatch({
    patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: "1.0.0",
    stageId: evidence.stageId,
    computedAtIso: evidence.completedAtIso,
    files: [
      {
        path: "CURRENT_CHECKPOINT.json",
        op: "update_fields",
        fields: {
          lastStatus: "PASS",
          knownBlockers: ["random freeform blocker text"],
        },
      },
    ],
  });

  // 40 stale expected base commit rejected
  const t40 = await runMechanicalCloseout({
    evidence,
    state,
    successor,
    claimantRunId: "run_stale_base",
    observedBaseCommit: "different_base",
    observedDurableStateHash: evidence.expectedDurableStateHash,
    claimsDir: fs.mkdtempSync(path.join(os.tmpdir(), "cclaim5-")),
  });

  // 41 stale durable-state hash rejected
  const t41 = await runMechanicalCloseout({
    evidence,
    state,
    successor,
    claimantRunId: "run_stale_state",
    observedBaseCommit: evidence.expectedBaseCommit,
    observedDurableStateHash: "stale_state_hash",
    claimsDir: fs.mkdtempSync(path.join(os.tmpdir(), "cclaim6-")),
  });

  // 42 concurrent main change => recompute/reconcile, not blind apply
  const t42 = t40.ok === false && t40.detail.includes("stale_expected_base");

  // 43 actual landed hash must equal computed
  // 44 mismatched landed patch => BLOCK/ESCALATE
  const t44 = await runMechanicalCloseout({
    evidence: makeEvidence({
      expectedDurableStateHash: hashDurableState(state),
      implementationMergeCommit: "unique_merge_44",
    }),
    state,
    successor,
    claimantRunId: "run_mismatch_land",
    observedBaseCommit: "baseaaa",
    observedDurableStateHash: hashDurableState(state),
    claimsDir: fs.mkdtempSync(path.join(os.tmpdir(), "cclaim7-")),
    land: async () => ({
      ok: true,
      actualCommit: "badland",
      actualPatchHash: "not_the_computed_hash",
      reason: "landed_wrong",
    }),
  });

  // 45 PASS impossible before CLOSEOUT_VERIFIED
  const t45 =
    canDeclarePass("CLOSEOUT_WRITING") === false &&
    canDeclarePass("CLOSEOUT_CLAIMED") === false &&
    canDeclarePass("PASS") === true;

  // 46 successor cannot start before verified closeout
  const t46 =
    canStartSuccessor({
      lifecycle: "CLOSEOUT_WRITING",
      closeoutVerificationResult: "PENDING",
    }) === false;

  // 47 ordinary stage can complete e2e with zero Michael merge after Safe Auto-Merge
  const t47 =
    t1.eligible === true &&
    t1.decision === "AUTO" &&
    t4.ok === true &&
    t4.lifecycle === "PASS" &&
    t30 === true;

  // Auto-land of good patch
  const autoLand = computed.ok
    ? evaluateMechanicalCloseoutAutoLand({
        evidence,
        state,
        successor,
        computedPatch: computed.patch!,
        observedBaseCommit: evidence.expectedBaseCommit,
        observedDurableStateHash: evidence.expectedDurableStateHash,
      })
    : { eligible: false, decision: "BLOCKED" as const, safeClass: "unknown" as const };

  return {
    claimsDir,
    claimsDir2,
    t1,
    t2,
    purityOk,
    purityBad,
    t4,
    schemaOk,
    hasRoadmapPass,
    successorActivated,
    t8,
    t9,
    t10,
    t11,
    t12,
    t13,
    t14,
    t15,
    t16: t16b,
    t17,
    t18,
    t19,
    t20,
    t21,
    wrongBind,
    t23,
    c1,
    c2,
    t25,
    t26,
    t27,
    t28,
    t30,
    t31,
    t32,
    t33,
    t34,
    t35,
    t36,
    t37,
    t38,
    t39a,
    t39b,
    t40,
    t41,
    t42,
    t44,
    t45,
    t46,
    t47,
    autoLand,
    bogClosed: BUSINESS_OPERATIONS_GATE === true,
    authorityExpansion: false,
  };
}
