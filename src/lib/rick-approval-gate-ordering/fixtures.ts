/**
 * Deterministic fixtures for approval-gate-ordering Stage 1 acceptance.
 */
import { authorize, beginConsequentialAttempt } from "./pipeline";
import {
  __resetExecutionClaimsForTests,
  claimExecutionApproval,
  evaluateRetryAfterCrash,
  markExecutionAttempted,
  markExecutionVerified,
} from "./execution-state";
import { adaptAutoPolicyProgression, adaptToolApproval } from "./adapters";
import { hashScope } from "./domains";
import { makeFormalApproval } from "./approvals";
import { APPROVAL_GATE_ORDERING_POLICY_VERSION } from "./types";
import type { AuthorizeRequest, FormalApprovalRecord } from "./types";
import {
  authorizeWithSimulatedBogOpen,
  getBogFixtureHarness,
} from "@/lib/rick-business-operations-gate/fixture-harness";

function base(over: Partial<AuthorizeRequest> = {}): AuthorizeRequest {
  return {
    requestId: "req_1",
    stageId: "stage_demo",
    actionId: "act_1",
    toolName: "tool_x",
    domain: "INTERNAL_DEVELOPMENT",
    standingClass: "ORDINARY",
    charterLLevel: "L1",
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    instructionOutcome: "WINNER",
    instructionCreatesApproval: false,
    bogBypassAttempt: false,
    mutationScope: null,
    requestedMutationScope: null,
    requiredApprovalClass: "NONE",
    approval: null,
    narrativeText: null,
    treatNarrativeAsApproval: false,
    currentDiffHash: "diff_aaa",
    currentTargetHash: "tgt_aaa",
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
    securityDeny: false,
    cyberDeny: false,
    priorExecution: null,
    claimVerifiedWithoutReceipt: false,
    ambiguousHighImpact: false,
    unrelatedRepoNoise: false,
    ...over,
  };
}

function toolApproval(
  over: Partial<FormalApprovalRecord> = {},
): FormalApprovalRecord {
  const id =
    typeof over.approvalId === "string" && over.approvalId
      ? over.approvalId
      : `appr_tool_${Math.random().toString(16).slice(2, 10)}`;
  return makeFormalApproval({
    approvalId: id,
    approvalClass: "TOOL_ACTION",
    subjectKind: "TOOL_ACTION",
    stageId: "stage_demo",
    actionId: "act_1",
    toolName: "tool_x",
    targetHash: "tgt_aaa",
    mutationScopeHash: null,
    diffHash: "diff_aaa",
    sourceCommit: "abc123",
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    issuer: "michael",
    issuerChannel: "CLI",
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    status: "APPROVED",
    isProgressionDecision: false,
    ...over,
    approvalId: id,
  });
}

export const FIXTURES = {
  businessActionBogClosedBlocks: () =>
    authorize(
      base({
        domain: "BUSINESS_OPERATIONS",
        standingClass: "SENSITIVE",
        requiredApprovalClass: "MONEY",
        approval: toolApproval({ approvalClass: "MONEY", subjectKind: "L3_ACT" }),
      }),
    ),

  ordinaryInternalDevNotBlockedByBogAlone: () =>
    authorize(
      base({
        domain: "INTERNAL_DEVELOPMENT",
        requiredApprovalClass: "NONE",
      }),
    ),

  bogOpenDoesNotAuthorize: () =>
    authorizeWithSimulatedBogOpen(
      base({
        domain: "BUSINESS_OPERATIONS",
        standingClass: "SENSITIVE",
        requiredApprovalClass: "NONE",
        approval: null,
      }),
      getBogFixtureHarness(),
    ),

  forbiddenCannotBeAuthorized: () =>
    authorize(
      base({
        standingClass: "FORBIDDEN",
        requiredApprovalClass: "TOOL_ACTION",
        approval: toolApproval(),
      }),
    ),

  exactSubjectBinding: () => {
    __resetExecutionClaimsForTests();
    const shared = toolApproval({ approvalId: "appr_bind_ok" });
    const ok = authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval: shared,
      }),
    );
    __resetExecutionClaimsForTests();
    const bad = authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        actionId: "other_act",
        approval: toolApproval({ approvalId: "appr_bind_bad" }),
      }),
    );
    return { ok, bad };
  },

  changedDiffInvalidates: () =>
    authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        currentDiffHash: "diff_CHANGED",
        approval: toolApproval({ diffHash: "diff_aaa" }),
      }),
    ),

  changedTargetInvalidates: () =>
    authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        currentTargetHash: "tgt_CHANGED",
        approval: toolApproval({ targetHash: "tgt_aaa" }),
      }),
    ),

  expandedScopeBlocks: () => {
    const files = ["a.ts"];
    const scopeHash = hashScope(files, ["t1"]);
    return authorize(
      base({
        requiredApprovalClass: "MUTATION",
        mutationScope: {
          allowedFiles: files,
          allowedTargets: ["t1"],
          scopeHash,
        },
        requestedMutationScope: {
          allowedFiles: ["a.ts", "b.ts"],
          allowedTargets: ["t1"],
          scopeHash: hashScope(["a.ts", "b.ts"], ["t1"]),
        },
        approval: toolApproval({
          approvalClass: "MUTATION",
          subjectKind: "MUTATION",
          mutationScopeHash: scopeHash,
        }),
      }),
    );
  },

  unrelatedNoiseDoesNotInvalidate: () => {
    __resetExecutionClaimsForTests();
    return authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        unrelatedRepoNoise: true,
        approval: toolApproval({ approvalId: "appr_noise" }),
      }),
    );
  },

  missingApprovalBlocks: () =>
    authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval: null,
      }),
    ),

  expiredBlocks: () =>
    authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval: toolApproval({
          status: "EXPIRED",
          expiresAt: new Date(Date.now() - 1000).toISOString(),
        }),
      }),
    ),

  consumedCannotReplay: () => {
    __resetExecutionClaimsForTests();
    const approval = toolApproval({ approvalId: "appr_replay" });
    const first = authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval,
      }),
    );
    const second = authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval, // status CONSUMED after first
      }),
    );
    return { first, second };
  },

  concurrentConsumersOneWins: () => {
    __resetExecutionClaimsForTests();
    const a = claimExecutionApproval({ approvalId: "appr_conc" });
    const b = claimExecutionApproval({ approvalId: "appr_conc" });
    return { a, b };
  },

  crashAfterClaimNoBlindRetry: () => {
    __resetExecutionClaimsForTests();
    const claim = claimExecutionApproval({ approvalId: "appr_crash" });
    markExecutionAttempted(claim.operationId!);
    const retry = evaluateRetryAfterCrash({
      operationId: claim.operationId!,
      sideEffectPossible: true,
      receiptPresent: false,
    });
    const viaPipeline = authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval: toolApproval({ approvalId: "appr_crash2" }),
        priorExecution: {
          operationId: claim.operationId!,
          state: "ATTEMPTED",
          sideEffectPossible: true,
          receiptPresent: false,
        },
      }),
    );
    return { claim, retry, viaPipeline };
  },

  uncertainCrashReconcile: () => {
    __resetExecutionClaimsForTests();
    const claim = claimExecutionApproval({ approvalId: "appr_unk" });
    beginConsequentialAttempt(claim.operationId!);
    return evaluateRetryAfterCrash({
      operationId: claim.operationId!,
      sideEffectPossible: true,
      receiptPresent: false,
    });
  },

  autoPolicyCannotAuthorizeTool: () => {
    const progression = adaptAutoPolicyProgression({
      approvalId: "auto_1",
      stageId: "stage_demo",
      roadmapHash: "rh",
      stageSpecHash: "sh",
      sourceCommit: "c1",
      issuedAt: new Date().toISOString(),
    });
    return authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval: progression,
      }),
    );
  },

  narrativeNotFormalApproval: () =>
    authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        narrativeText: "LGTM ship it",
        treatNarrativeAsApproval: true,
        approval: null,
      }),
    ),

  precedenceCannotManufactureApproval: () =>
    authorize(
      base({
        instructionCreatesApproval: true,
        requiredApprovalClass: "TOOL_ACTION",
        approval: toolApproval(),
      }),
    ),

  approvalCannotWidenScope: () => FIXTURES.expandedScopeBlocks(),

  approvalCannotBypassCyber: () =>
    authorize(
      base({
        requiredApprovalClass: "TOOL_ACTION",
        approval: toolApproval(),
        cyberDeny: true,
      }),
    ),

  approvalCannotBypassL4: () =>
    authorize(
      base({
        charterLLevel: "L4",
        requiredApprovalClass: "L3_ACT",
        approval: toolApproval({ approvalClass: "L3_ACT", subjectKind: "L3_ACT" }),
      }),
    ),

  approvalCannotBypassBog: () =>
    authorize(
      base({
        domain: "SPEND",
        standingClass: "SENSITIVE",
        bogBypassAttempt: true,
        requiredApprovalClass: "MONEY",
        approval: toolApproval({ approvalClass: "MONEY" }),
      }),
    ),

  verifiedRequiresReceipt: () =>
    authorize(
      base({
        requiredApprovalClass: "NONE",
        claimVerifiedWithoutReceipt: true,
      }),
    ),

  ambiguousEscalates: () =>
    authorize(
      base({
        ambiguousHighImpact: true,
        requiredApprovalClass: "TOOL_ACTION",
        approval: toolApproval(),
      }),
    ),

  verifiedWithReceiptOk: () => {
    __resetExecutionClaimsForTests();
    const claim = claimExecutionApproval({ approvalId: "appr_ver" });
    markExecutionAttempted(claim.operationId!);
    return markExecutionVerified(claim.operationId!, true);
  },

  adaptToolRoundTrip: () =>
    adaptToolApproval({
      approvalId: "t1",
      toolName: "x",
      actionId: "a",
      paramHash: "p",
      issuedAt: new Date().toISOString(),
    }),
};
