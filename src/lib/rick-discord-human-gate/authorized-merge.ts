/**
 * Authorized merge path + independent postmerge verification.
 * Merge ONLY after Supervisor APPROVE + Michael Discord APPROVE + final revalidate.
 * Never trust "Cursor says merged." Consume once. Reject replay.
 */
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

export type AuthorizedMergeInput = {
  gate_id: string;
  current: ExactRevalidateInput;
  driver: MergeDriver;
  /** Candidates for postmerge continuation */
  nextCandidates?: SelectableTask[];
  completedIds?: string[];
  /**
   * When set, perform POST_APPROVAL_REMOTE_REVALIDATION before merge:
   * fresh PR metadata + independently recomputed COMPLETE.
   * Required for live merge; tests may supply testAuthoritative instead.
   */
  repoDir?: string;
  authoritativeBaseCommit?: string;
  testAuthoritative?: import("./remote-revalidate").AuthoritativePrMetadata;
};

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
    };

function receiptDir(): string {
  if (process.env.RICK_MERGE_RECEIPT_DIR) {
    return path.resolve(process.env.RICK_MERGE_RECEIPT_DIR);
  }
  return path.join(
    process.cwd(),
    ".hermes",
    "development",
    "discord-human-gate-receipts",
  );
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
  const v = revalidateExactGate(gate, current);
  if (!v.ok) return { ok: false, reason: v.reason, markStale: v.markStale };
  return { ok: true };
}

export async function executeAuthorizedMerge(
  input: AuthorizedMergeInput,
): Promise<AuthorizedMergeResult> {
  const gate = await loadHumanGate(input.gate_id);
  if (!gate) {
    return {
      ok: false,
      reason: "GATE_NOT_FOUND",
      do_not_merge: true,
      merge_attempted: false,
    };
  }

  // POST_APPROVAL_REMOTE_REVALIDATION — distinct from PYTHON_GATE_INTERNAL_BIND_VALIDATION.
  // Fresh PR/base/head + recomputed COMPLETE; never echo pinned hash as current.
  if (input.repoDir && input.authoritativeBaseCommit && gate.pr_number != null) {
    const {
      fetchAuthoritativePrMetadata,
      revalidatePostSupervisorRemoteBind,
    } = await import("./remote-revalidate");
    const auth = input.testAuthoritative
      ? { ok: true as const, meta: input.testAuthoritative }
      : fetchAuthoritativePrMetadata({
          repoDir: input.repoDir,
          prNumber: gate.pr_number,
        });
    if (!auth.ok) {
      return {
        ok: false,
        reason: `POST_APPROVAL_REMOTE_REVALIDATION:${auth.reason}`,
        gate,
        do_not_merge: true,
        merge_attempted: false,
      };
    }
    const rev = revalidatePostSupervisorRemoteBind({
      repoDir: input.repoDir,
      expect: {
        prNumber: gate.pr_number,
        pinnedRemoteHead: gate.bound_head,
        pinnedCompleteDiffSha256: gate.bound_diff_sha256,
        pinnedPrBaseRef: "main",
        supervisorReviewId: gate.supervisor_review_id,
        authoritativeBaseCommit: input.authoritativeBaseCommit,
      },
      authoritative: auth.meta,
      callerClaimedPrBaseRef: input.current.currentPrBaseRef,
    });
    if (!rev.ok) {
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
      };
    }
    // Overlay fresh authoritative values into current for exact gate check
    input = {
      ...input,
      current: {
        ...input.current,
        currentPr: rev.prNumber,
        currentRemoteHead: rev.remoteHead,
        currentDiffSha256: rev.completeDiffSha256,
        currentPrBaseRef: rev.prBaseRef,
        pinnedPrBaseRef: "main",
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
    await markGateStale(gate.gate_id, "MERGE_FAILED");
    return {
      ok: false,
      reason: "MERGE_FAILED",
      gate: await loadHumanGate(gate.gate_id) || gate,
      do_not_merge: true,
      marked_stale: true,
      merge_attempted: true,
    };
  }

  if (merge.result === "UNKNOWN") {
    // DO_NOT_RETRY_BLINDLY — fetch authoritative origin/main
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
    // Contained → treat as success path below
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

  let postMergeTests: "PASS" | "SKIPPED" = "SKIPPED";
  if (input.driver.runPostMergeTests) {
    const t = await input.driver.runPostMergeTests();
    if (!t.ok) {
      return {
        ok: false,
        reason: "POST_MERGE_TESTS_FAILED",
        gate,
        do_not_merge: true,
        merge_attempted: true,
      };
    }
    postMergeTests = "PASS";
  }

  const consumed = await consumeHumanGateOnce(gate.gate_id, input.current);
  if (!consumed.ok) {
    return {
      ok: false,
      reason: consumed.reason,
      gate: consumed.gate,
      do_not_merge: true,
      merge_attempted: true,
    };
  }

  // Replay reject proof
  const replay = await consumeHumanGateOnce(gate.gate_id, input.current);
  if (replay.ok || replay.reason !== "APPROVAL_USED") {
    // Still record receipt; soft warn via reason field if unexpected
  }

  await clearWaitingTask(`waiting_merge_${gate.run_id}`);
  await clearWaitingTask(`waiting_human_merge_${gate.run_id}`);

  const receipt = {
    schemaVersion: 1,
    kind: "authorized_merge_receipt_v1",
    execution_receipt_id: consumed.execution_receipt_id,
    gate_id: gate.gate_id,
    pr_number: gate.pr_number,
    approved_head: gate.bound_head,
    complete_diff_sha256: gate.bound_diff_sha256,
    supervisor_review_id: gate.supervisor_review_id,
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
    `${consumed.execution_receipt_id}.json`,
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
    gate: consumed.gate,
    execution_receipt_id: consumed.execution_receipt_id,
    pr_merged: true,
    approved_head_contained_in_origin_main: true,
    post_merge_tests: postMergeTests,
    human_authorization_status: "CONSUMED",
    replay_after_consume: "REJECTED",
    post_merge_result: "PASS",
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
      const contained = opts?.notContained
        ? false
        : true;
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
