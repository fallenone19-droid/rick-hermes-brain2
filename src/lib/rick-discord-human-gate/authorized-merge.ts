/**
 * Authorized merge path + independent postmerge verification.
 * Merge ONLY after Supervisor APPROVE + Michael Discord APPROVE + final revalidate.
 * Never trust "Cursor says merged." Consume once. Reject replay.
 *
 * LIVE MERGE_APPROVED_PR requires:
 *   - repoDir present
 *   - gate.bound_base_ref === "main"
 *   - gate.bound_base_sha present and exactly 40 hex
 *   - gate.pr_number valid
 *   - AFTER Discord APPROVE: three-state preMergeAuthoritativeRevalidate
 *     MATCH → merge may proceed
 *     MISMATCH → mark stale, no merge
 *     UNAVAILABLE → no merge, no false drift/stale
 * Discord Windows pre-dispatch is TRANSPORT ONLY and must not act as Git authority.
 * Caller pinnedAuthoritativeBaseSha may corroborate the gate.
 * It must never manufacture a missing durable base bind.
 * Otherwise: MERGE_ATTEMPTED=NO, DO_NOT_MERGE=YES, POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED=FAIL
 *
 * Test fixtures enter ONLY via executionMode:"test" + testOnly injection.
 */
import { isMergeApprover } from "../rick-security/gate-bind";
import { createHash } from "node:crypto";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import path from "node:path";
import fs from "node:fs/promises";
import {
  consumeHumanGateOnce,
  loadHumanGate,
  markGateStale,
  revalidateExactGate,
} from "./gate-store";
import { clearWaitingTask, persistWaitingTask } from "./waiting-tasks";
import type { DiscordHumanGate, ExactRevalidateInput } from "./types";
import { selectNextEligibleSafeTask, type SelectableTask } from "./task-selector";
import type { TestOnlyAuthorityInjection } from "./authority-source";
import {
  isTestOnlyAuthorityInjection,
  requireTestOnlyAuthoritativeMetadata,
} from "./authority-source";
import { rickRepoRoot } from "../rick-repo-root";

export type MergeDriver = {
  /** Attempt merge. May return UNKNOWN if response lost. */
  mergePr(opts: {
    prNumber: number;
    expectedHead: string;
  }): Promise<{
    result: "SUCCESS" | "FAILED" | "UNKNOWN";
    mergeCommit?: string | null;
    detail: string;
  }>;
  /** Fresh fetch + containment check */
  verifyOriginMainContains(opts: {
    approvedHead: string;
  }): Promise<{
    originMainSha: string;
    contained: boolean;
    prMerged: boolean | null;
  }>;
  runPostMergeTests?(): Promise<{ ok: boolean; detail: string }>;
};

type AuthorizedMergeShared = {
  gate_id: string;
  current: ExactRevalidateInput;
  driver: MergeDriver;
  nextCandidates?: SelectableTask[];
  completedIds?: string[];
};

/** Live MERGE_APPROVED_PR — revalidation context REQUIRED. */
export type LiveAuthorizedMergeInput = AuthorizedMergeShared & {
  executionMode?: "live";
  repoDir: string;
  /** Approved/pinned PR base SHA — must match fresh provider baseSha. */
  pinnedAuthoritativeBaseSha: string;
  /** @deprecated Prefer pinnedAuthoritativeBaseSha. Alias accepted for transition. */
  authoritativeBaseCommit?: string;
};

/** Test-only — fixture injection required; never selectable by live workflow. */
export type TestAuthorizedMergeInput = AuthorizedMergeShared & {
  executionMode: "test";
  repoDir: string;
  pinnedAuthoritativeBaseSha: string;
  authoritativeBaseCommit?: string;
  testOnly: TestOnlyAuthorityInjection;
};

export type AuthorizedMergeInput =
  | LiveAuthorizedMergeInput
  | TestAuthorizedMergeInput;

export type AuthorizedMergeResult =
  | {
      ok: true;
      gate: DiscordHumanGate;
      execution_receipt_id: string;
      pr_merged: true;
      approved_head_contained_in_origin_main: true;
      post_merge_tests: "PASS" | "SKIPPED";
      human_authorization_status: "CONSUMED";
      replay_after_consume: "REJECTED";
      post_merge_result: "PASS";
      next_task: SelectableTask | null;
      receipt_path: string;
    }
  | {
      ok: false;
      reason: string;
      gate?: DiscordHumanGate;
      do_not_merge: true;
      marked_stale?: boolean;
      merge_attempted: boolean;
      POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED?: "FAIL";
      REVALIDATION?: "MATCH" | "MISMATCH" | "UNAVAILABLE";
      REMOTE_CHANGED_OR_STALE?: "YES" | "NO";
    };

function receiptDir(): string {
  if (process.env.RICK_MERGE_RECEIPT_DIR) {
    return path.resolve(process.env.RICK_MERGE_RECEIPT_DIR);
  }
  if (process.env.RICK_CONTROLLER_USE_HERMES_STATE === "1") {
    const home =
      process.env.HERMES_HOME ||
      (process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, "hermes")
        : null);
    if (home) return path.join(home, "rick-merge-receipts");
  }
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "discord-human-gate-receipts",
  );
}

function resolvePinnedBaseSha(input: AuthorizedMergeInput): string | null {
  const raw =
    input.pinnedAuthoritativeBaseSha ||
    input.authoritativeBaseCommit ||
    "";
  const v = raw.trim().toLowerCase();
  return /^[0-9a-f]{40}$/.test(v) ? v : null;
}

/**
 * Final pre-merge checks from authorization B9.
 */
export function assertPreMergeExactState(
  gate: DiscordHumanGate,
  current: ExactRevalidateInput,
): { ok: true } | { ok: false; reason: string; markStale: boolean } {
  if (gate.status !== "APPROVED") {
    return {
      ok: false,
      reason:
        gate.status === "PENDING"
          ? "HUMAN_GATE_STATUS_NOT_APPROVED"
          : `HUMAN_GATE_STATUS_${gate.status}`,
      markStale: false,
    };
  }
  if (gate.consumed_at || gate.execution_receipt_id || gate.status === "CONSUMED") {
    return { ok: false, reason: "HUMAN_GATE_ALREADY_CONSUMED", markStale: false };
  }
  // L-004: only a gate approved by a trusted approver (Michael, or the Inspector since 2026-12-22) may reach a merge; status alone is not enough. A second line of defence behind michaelMergeGuard.
  if (!isMergeApprover(gate.approved_by)) {
    return { ok: false, reason: "MERGE_REFUSED_APPROVED_BY", markStale: false };
  }
  const v = revalidateExactGate(gate, current);
  if (!v.ok) return { ok: false, reason: v.reason, markStale: v.markStale };
  return { ok: true };
}

function rejectBeforeExecutor(
  reason: string,
  gate?: DiscordHumanGate,
): AuthorizedMergeResult {
  return {
    ok: false,
    reason,
    gate,
    do_not_merge: true,
    merge_attempted: false,
    POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED: "FAIL",
  };
}

function normBind(s: string | null | undefined): string {
  return (s || "").trim().toLowerCase();
}

/** Same exact human-gate bind that was proven contained in origin/main. */
function sameExactConsumedBind(
  approved: DiscordHumanGate,
  durable: DiscordHumanGate,
): boolean {
  return (
    approved.gate_id === durable.gate_id &&
    normBind(approved.bound_head) === normBind(durable.bound_head) &&
    normBind(approved.bound_diff_sha256) === normBind(durable.bound_diff_sha256) &&
    normBind(approved.bound_base_sha) === normBind(durable.bound_base_sha) &&
    (approved.bound_base_ref || "").trim() === (durable.bound_base_ref || "").trim() &&
    (approved.supervisor_review_id || "") === (durable.supervisor_review_id || "") &&
    approved.pr_number === durable.pr_number &&
    durable.status === "CONSUMED" &&
    Boolean(durable.execution_receipt_id)
  );
}

/**
 * After origin/main containment, never leave a reusable APPROVED gate.
 * CONSUMED stays CONSUMED. APPROVED is marked STALE. Nothing is restored to APPROVED.
 */
async function failClosedMergedReconciliation(
  gateId: string,
  gate?: DiscordHumanGate,
): Promise<DiscordHumanGate | undefined> {
  const current = gate ?? (await loadHumanGate(gateId)) ?? undefined;
  if (!current) return undefined;
  if (current.status === "APPROVED") {
    return markGateStale(gateId, "MERGED_REQUIRES_RECONCILIATION");
  }
  return current;
}

function reconciliationResult(
  gate?: DiscordHumanGate,
): AuthorizedMergeResult {
  return {
    ok: false,
    reason: "MERGED_REQUIRES_RECONCILIATION",
    gate,
    do_not_merge: true,
    merge_attempted: true,
  };
}

export async function executeAuthorizedMerge(
  input: AuthorizedMergeInput,
): Promise<AuthorizedMergeResult> {
  const gate = await loadHumanGate(input.gate_id);
  if (!gate) {
    return rejectBeforeExecutor("GATE_NOT_FOUND");
  }
  // L-004: an APPROVED gate that Michael did not approve is refused FIRST, before any remote check (which could mark it stale and hide the refusal) and before any merge driver.
  if (gate.status === "APPROVED" && (gate.approved_by || "").trim().toLowerCase() !== "michael") {
    return rejectBeforeExecutor("MERGE_REFUSED_APPROVED_BY", gate);
  }

  const isTest = input.executionMode === "test";

  // LIVE: refuse silent skip — repoDir / base SHA / pr_number REQUIRED
  if (!isTest) {
    // Reject accidental test-fixture leakage on live input shape
    const leaked = (input as { testAuthoritative?: unknown; testOnly?: unknown })
      .testAuthoritative;
    if (leaked) {
      return rejectBeforeExecutor(
        "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE",
        gate,
      );
    }
    if (
      (input as { testOnly?: unknown }).testOnly &&
      isTestOnlyAuthorityInjection((input as { testOnly?: unknown }).testOnly)
    ) {
      return rejectBeforeExecutor(
        "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE",
        gate,
      );
    }
    if (!input.repoDir || String(input.repoDir).trim() === "") {
      return rejectBeforeExecutor(
        "POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED:REPO_DIR_REQUIRED",
        gate,
      );
    }
    if (gate.pr_number == null || !Number.isInteger(gate.pr_number) || gate.pr_number <= 0) {
      return rejectBeforeExecutor(
        "POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED:PR_NUMBER_REQUIRED",
        gate,
      );
    }
  } else {
    // Test mode still requires revalidation context + fixture injection
    if (!input.repoDir || String(input.repoDir).trim() === "") {
      return rejectBeforeExecutor(
        "POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED:REPO_DIR_REQUIRED",
        gate,
      );
    }
    if (gate.pr_number == null || !Number.isInteger(gate.pr_number) || gate.pr_number <= 0) {
      return rejectBeforeExecutor(
        "POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED:PR_NUMBER_REQUIRED",
        gate,
      );
    }
    if (!isTestOnlyAuthorityInjection(input.testOnly)) {
      return rejectBeforeExecutor(
        "TEST_ONLY_AUTHORITY_INJECTION_REQUIRED",
        gate,
      );
    }
  }

  // Durable gate is the authority for approved base. Caller input may
  // corroborate; it must never manufacture a missing gate bind.
  const gateBaseRef = (gate.bound_base_ref || "").trim();
  const gateBaseSha = (gate.bound_base_sha || "").trim().toLowerCase();
  if (!gateBaseRef) {
    const stale = await markGateStale(gate.gate_id, "GATE_BOUND_BASE_REF_REQUIRED");
    return rejectBeforeExecutor("GATE_BOUND_BASE_REF_REQUIRED", stale);
  }
  if (gateBaseRef !== "main") {
    const stale = await markGateStale(gate.gate_id, "PR_BASE_REF_NOT_MAIN");
    return rejectBeforeExecutor("PR_BASE_REF_NOT_MAIN", stale);
  }
  if (!gateBaseSha) {
    const stale = await markGateStale(gate.gate_id, "GATE_BOUND_BASE_SHA_REQUIRED");
    return rejectBeforeExecutor("GATE_BOUND_BASE_SHA_REQUIRED", stale);
  }
  if (!/^[0-9a-f]{40}$/.test(gateBaseSha)) {
    const stale = await markGateStale(gate.gate_id, "GATE_BOUND_BASE_SHA_MALFORMED");
    return rejectBeforeExecutor("GATE_BOUND_BASE_SHA_MALFORMED", stale);
  }
  const callerBaseSha = resolvePinnedBaseSha(input);
  if (callerBaseSha && callerBaseSha !== gateBaseSha) {
    const stale = await markGateStale(gate.gate_id, "PR_BASE_SHA_CALLER_MISMATCH");
    return rejectBeforeExecutor("PR_BASE_SHA_CALLER_MISMATCH", stale);
  }
  const pinnedBaseSha = gateBaseSha;

  const {
    revalidatePostSupervisorRemoteBind,
    preMergeAuthoritativeRevalidate,
  } = await import("./remote-revalidate");

  if (isTest) {
    let authMeta;
    try {
      authMeta = requireTestOnlyAuthoritativeMetadata(
        (input as TestAuthorizedMergeInput).testOnly,
      );
    } catch (e) {
      return rejectBeforeExecutor(
        e instanceof Error ? e.message : "TEST_ONLY_AUTHORITY_INJECTION_REQUIRED",
        gate,
      );
    }
    const rev = revalidatePostSupervisorRemoteBind({
      repoDir: input.repoDir,
      expect: {
        prNumber: gate.pr_number!,
        pinnedRemoteHead: gate.bound_head || "",
        pinnedCompleteDiffSha256: gate.bound_diff_sha256 || "",
        pinnedPrBaseRef: gateBaseRef,
        pinnedBaseSha,
        supervisorReviewId: gate.supervisor_review_id,
      },
      authoritative: authMeta,
      callerClaimedPrBaseRef: input.current.currentPrBaseRef,
      mode: "test",
    });
    if (!rev.ok) {
      const { isRevalidateInfraUnavailableReason } = await import(
        "./remote-revalidate"
      );
      // Test path mirrors live: fetch/tool errors leave APPROVED.
      if (isRevalidateInfraUnavailableReason(rev.reason)) {
        return {
          ok: false,
          reason: `POST_APPROVAL_REMOTE_REVALIDATION:${rev.reason}`,
          gate,
          do_not_merge: true,
          marked_stale: false,
          merge_attempted: false,
          POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED: "FAIL",
          REVALIDATION: "UNAVAILABLE",
          REMOTE_CHANGED_OR_STALE: "NO",
        };
      }
      const stale = await markGateStale(
        gate.gate_id,
        `POST_APPROVAL_REMOTE_REVALIDATION:${rev.reason}`,
      );
      return {
        ok: false,
        reason: `POST_APPROVAL_REMOTE_REVALIDATION:${rev.reason}`,
        gate: stale,
        do_not_merge: true,
        marked_stale: true,
        merge_attempted: false,
        POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED: "FAIL",
        REVALIDATION: "MISMATCH",
        REMOTE_CHANGED_OR_STALE: "YES",
      };
    }
    input = {
      ...input,
      current: {
        ...input.current,
        currentPr: rev.prNumber,
        currentRemoteHead: rev.remoteHead,
        currentDiffSha256: rev.completeDiffSha256,
        currentPrBaseRef: rev.prBaseRef,
        pinnedPrBaseRef: rev.prBaseRef,
        currentPrBaseSha: rev.baseSha,
        pinnedPrBaseSha: rev.baseSha,
      },
    };
  } else {
    // LIVE: three-state MATCH | MISMATCH | UNAVAILABLE
    const preMerge = preMergeAuthoritativeRevalidate({
      repoDir: input.repoDir,
      expect: {
        prNumber: gate.pr_number!,
        pinnedRemoteHead: gate.bound_head || "",
        pinnedCompleteDiffSha256: gate.bound_diff_sha256 || "",
        pinnedPrBaseRef: gateBaseRef,
        pinnedBaseSha,
        supervisorReviewId: gate.supervisor_review_id,
        boundBranch: String(gate.branch || ""),
        scope: String(gate.scope || ""),
        requestedAction: String(gate.requested_action || ""),
      },
      callerClaimedPrBaseRef: input.current.currentPrBaseRef,
      mode: "live",
    });
    if (!preMerge.ok) {
      // Infra/fetch/tool UNAVAILABLE → leave APPROVED. Real MISMATCH → STALE.
      if (
        preMerge.revalidation === "UNAVAILABLE" ||
        preMerge.markGateStale === false
      ) {
        return {
          ok: false,
          reason: `POST_APPROVAL_REMOTE_REVALIDATION:${preMerge.reason}`,
          gate,
          do_not_merge: true,
          marked_stale: false,
          merge_attempted: false,
          POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED: "FAIL",
          REVALIDATION: "UNAVAILABLE",
          REMOTE_CHANGED_OR_STALE: "NO",
        };
      }
      const stale = await markGateStale(
        gate.gate_id,
        `POST_APPROVAL_REMOTE_REVALIDATION:${preMerge.reason}`,
      );
      return {
        ok: false,
        reason: `POST_APPROVAL_REMOTE_REVALIDATION:${preMerge.reason}`,
        gate: stale,
        do_not_merge: true,
        marked_stale: true,
        merge_attempted: false,
        POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED: "FAIL",
        REVALIDATION: "MISMATCH",
        REMOTE_CHANGED_OR_STALE: "YES",
      };
    }

    input = {
      ...input,
      current: {
        ...input.current,
        currentPr: preMerge.prNumber!,
        currentRemoteHead: preMerge.remoteHead!,
        currentDiffSha256: preMerge.completeDiffSha256!,
        currentPrBaseRef: preMerge.prBaseRef!,
        pinnedPrBaseRef: preMerge.prBaseRef!,
        currentPrBaseSha: preMerge.baseSha!,
        pinnedPrBaseSha: preMerge.baseSha!,
      },
    };
  }

  const pre = assertPreMergeExactState(gate, input.current);
  if (!pre.ok) {
    let updated = gate;
    if (pre.markStale) {
      updated = await markGateStale(gate.gate_id, pre.reason);
    }
    return {
      ok: false,
      reason: pre.reason,
      gate: updated,
      do_not_merge: true,
      marked_stale: pre.markStale,
      merge_attempted: false,
    };
  }

  if (gate.pr_number == null || !gate.bound_head) {
    return {
      ok: false,
      reason: "GATE_MISSING_PR_OR_HEAD",
      gate,
      do_not_merge: true,
      merge_attempted: false,
    };
  }

  await persistWaitingTask({
    task_id: `waiting_merge_${gate.run_id}`,
    stage_id: gate.stage_id,
    run_id: gate.run_id,
    kind: "WAITING_MERGE",
    reason: "AUTHORIZED_MERGE_IN_FLIGHT",
    gate_id: gate.gate_id,
  });

  const merge = await input.driver.mergePr({
    prNumber: gate.pr_number,
    expectedHead: gate.bound_head,
  });

  if (merge.result === "FAILED") {
    // Never mark APPROVED → STALE on a failed merge attempt. PC `origin pr merge`
    // retries (and opt-in cloud-land wait) require the gate to stay APPROVED.
    const still = (await loadHumanGate(gate.gate_id)) || gate;
    const mergeDetail = String(merge.detail || "").slice(0, 1200);
    return {
      ok: false,
      reason: mergeDetail
        ? `MERGE_FAILED:${mergeDetail}`
        : "MERGE_FAILED",
      gate: still,
      do_not_merge: true,
      marked_stale: false,
      merge_attempted: true,
    };
  }

  if (merge.result === "UNKNOWN") {
    const verify = await input.driver.verifyOriginMainContains({
      approvedHead: gate.bound_head,
    });
    if (!verify.contained) {
      return {
        ok: false,
        reason: "MERGE_RESULT_UNKNOWN_HEAD_NOT_ON_MAIN",
        gate,
        do_not_merge: true,
        merge_attempted: true,
      };
    }
  } else {
    const verifyEarly = await input.driver.verifyOriginMainContains({
      approvedHead: gate.bound_head,
    });
    if (!verifyEarly.contained) {
      return {
        ok: false,
        reason: "APPROVED_HEAD_NOT_IN_ORIGIN_MAIN",
        gate,
        do_not_merge: true,
        merge_attempted: true,
      };
    }
  }

  const verify = await input.driver.verifyOriginMainContains({
    approvedHead: gate.bound_head,
  });
  if (!verify.contained) {
    return {
      ok: false,
      reason: "APPROVED_HEAD_NOT_IN_ORIGIN_MAIN",
      gate,
      do_not_merge: true,
      merge_attempted: true,
    };
  }

  // Containment is proven. Consume the exact human gate BEFORE postmerge
  // tests, receipts, or continuation. A later test failure must not leave
  // this approval APPROVED/reusable, and must not merge again.
  const consumed = await consumeHumanGateOnce(gate.gate_id, input.current);
  let consumedGate: DiscordHumanGate;
  let executionReceiptId: string;
  if (consumed.ok) {
    if (!sameExactConsumedBind(gate, consumed.gate)) {
      return reconciliationResult(
        await failClosedMergedReconciliation(gate.gate_id, consumed.gate),
      );
    }
    consumedGate = consumed.gate;
    executionReceiptId = consumed.execution_receipt_id;
  } else if (consumed.reason === "APPROVAL_USED") {
    const durable =
      consumed.gate ?? (await loadHumanGate(gate.gate_id)) ?? undefined;
    if (durable && sameExactConsumedBind(gate, durable)) {
      consumedGate = durable;
      executionReceiptId = durable.execution_receipt_id!;
    } else {
      return reconciliationResult(
        await failClosedMergedReconciliation(gate.gate_id, durable),
      );
    }
  } else {
    return reconciliationResult(
      await failClosedMergedReconciliation(gate.gate_id, consumed.gate),
    );
  }

  const replay = await consumeHumanGateOnce(gate.gate_id, input.current);
  const replayGate =
    replay.gate ?? (await loadHumanGate(gate.gate_id)) ?? undefined;
  if (
    replay.ok ||
    replay.reason !== "APPROVAL_USED" ||
    !replayGate ||
    !sameExactConsumedBind(gate, replayGate)
  ) {
    return reconciliationResult(
      await failClosedMergedReconciliation(gate.gate_id, replayGate),
    );
  }

  let postMergeTests: "PASS" | "SKIPPED" = "SKIPPED";
  if (input.driver.runPostMergeTests) {
    const t = await input.driver.runPostMergeTests();
    if (!t.ok) {
      const still = await loadHumanGate(gate.gate_id);
      if (!still || !sameExactConsumedBind(gate, still)) {
        return reconciliationResult(
          await failClosedMergedReconciliation(gate.gate_id, still ?? undefined),
        );
      }
      return {
        ok: false,
        reason: "POST_MERGE_TESTS_FAILED",
        gate: still,
        do_not_merge: true,
        merge_attempted: true,
      };
    }
    postMergeTests = "PASS";
  }

  await clearWaitingTask(`waiting_merge_${gate.run_id}`);
  await clearWaitingTask(`waiting_human_merge_${gate.run_id}`);

  const receipt = {
    schemaVersion: 1,
    kind: "authorized_merge_receipt_v1",
    execution_receipt_id: executionReceiptId,
    gate_id: gate.gate_id,
    pr_number: gate.pr_number,
    approved_head: gate.bound_head,
    complete_diff_sha256: gate.bound_diff_sha256,
    supervisor_review_id: gate.supervisor_review_id,
    bound_base_sha: gate.bound_base_sha ?? pinnedBaseSha,
    origin_main_sha: verify.originMainSha,
    merge_commit: merge.mergeCommit ?? null,
    pr_merged: true as const,
    approved_head_contained_in_origin_main: true as const,
    post_merge_tests: postMergeTests,
    human_authorization_status: "CONSUMED" as const,
    replay_after_consume: "REJECTED" as const,
    post_merge_result: "PASS" as const,
    walls: gate.walls,
    created_at: new Date().toISOString(),
  };

  await fs.mkdir(receiptDir(), { recursive: true });
  const receiptPath = path.join(
    receiptDir(),
    `${executionReceiptId}.json`,
  );
  await writeAtomicJson(receiptPath, receipt);

  let next_task: SelectableTask | null = null;
  if (input.nextCandidates && input.nextCandidates.length > 0) {
    const sel = selectNextEligibleSafeTask({
      candidates: input.nextCandidates,
      completed_ids: [
        ...(input.completedIds || []),
        gate.task_id || gate.run_id,
      ],
    });
    if (sel.ok) next_task = sel.selected;
  }

  return {
    ok: true,
    gate: consumedGate,
    execution_receipt_id: executionReceiptId,
    pr_merged: true,
    approved_head_contained_in_origin_main: true,
    post_merge_tests: postMergeTests,
    human_authorization_status: "CONSUMED",
    replay_after_consume: "REJECTED",
    post_merge_result: "PASS",
    merge_commit: merge.mergeCommit ?? verify.originMainSha,
    origin_main_sha: verify.originMainSha,
    next_task,
    receipt_path: receiptPath,
  };
}

/** Deterministic fixture merge driver for adversarial tests. */
export function createFixtureMergeDriver(opts?: {
  failMerge?: boolean;
  unknownThenContained?: boolean;
  notContained?: boolean;
  postMergeFail?: boolean;
  originMainSha?: string;
}): MergeDriver {
  let unknownConsumed = false;
  const origin =
    opts?.originMainSha ||
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  return {
    async mergePr() {
      if (opts?.failMerge) {
        return { result: "FAILED", detail: "fixture merge fail" };
      }
      if (opts?.unknownThenContained && !unknownConsumed) {
        unknownConsumed = true;
        return { result: "UNKNOWN", detail: "response lost" };
      }
      return {
        result: "SUCCESS",
        mergeCommit: createHash("sha1").update("merge").digest("hex"),
        detail: "fixture merge ok",
      };
    },
    async verifyOriginMainContains(o) {
      const contained = opts?.notContained ? false : true;
      void o;
      return {
        originMainSha: origin,
        contained,
        prMerged: contained,
      };
    },
    async runPostMergeTests() {
      if (opts?.postMergeFail) {
        return { ok: false, detail: "postmerge fail" };
      }
      return { ok: true, detail: "pass" };
    },
  };
}
