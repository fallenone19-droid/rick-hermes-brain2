/**
 * Restart-safe recovery for durable human gates + merge ambiguity.
 * NEVER retry merge blindly — fetch origin/main first, reconcile.
 */
import { loadHumanGate, markGateStale } from "./gate-store";
import type { DiscordHumanGate, HumanGateStatus } from "./types";

export type MergeNetworkResult =
  | "SUCCESS"
  | "FAILED"
  | "UNKNOWN"
  | "RESPONSE_LOST";

export type RestartReconcileInput = {
  gate_id: string;
  /** Freshly fetched origin/main SHA */
  origin_main_sha: string | null;
  /** Whether approved HEAD is ancestor of origin/main */
  approved_head_contained_in_origin_main: boolean | null;
  /** Authoritative PR merged flag when known */
  pr_merged: boolean | null;
  /** Last observed merge network result */
  merge_network_result?: MergeNetworkResult;
};

export type RestartReconcileResult = {
  gate: DiscordHumanGate | null;
  status: HumanGateStatus | "MISSING";
  action:
    | "RESUME_PENDING"
    | "RESUME_APPROVED_NOT_CONSUMED"
    | "RECONCILE_CONSUMED"
    | "HOLD_DENIED"
    | "HOLD_STALE"
    | "DO_NOT_RETRY_BLINDLY"
    | "MARK_STALE_HEAD_LANDED"
    /** @deprecated Prefer DO_NOT_RETRY_BLINDLY — MERGE_FAILED must not STALE. */
    | "MARK_STALE_MERGE_FAILED"
    | "MISSING_GATE";
  do_not_retry_blindly: boolean;
  detail: string;
};

/**
 * Recover durable gate state after process restart / lost merge response.
 */
export async function reconcileGateAfterRestart(
  input: RestartReconcileInput,
): Promise<RestartReconcileResult> {
  const gate = await loadHumanGate(input.gate_id);
  if (!gate) {
    return {
      gate: null,
      status: "MISSING",
      action: "MISSING_GATE",
      do_not_retry_blindly: true,
      detail: "GATE_NOT_FOUND",
    };
  }

  if (gate.status === "PENDING") {
    return {
      gate,
      status: "PENDING",
      action: "RESUME_PENDING",
      do_not_retry_blindly: true,
      detail: "Durable PENDING gate — await human interaction",
    };
  }

  if (gate.status === "DENIED") {
    return {
      gate,
      status: "DENIED",
      action: "HOLD_DENIED",
      do_not_retry_blindly: true,
      detail: "DENIED gate — do not execute",
    };
  }

  if (gate.status === "STALE" || gate.status === "CANCELLED") {
    return {
      gate,
      status: gate.status,
      action: "HOLD_STALE",
      do_not_retry_blindly: true,
      detail: `Gate ${gate.status} — create new gate if still required`,
    };
  }

  if (gate.status === "CONSUMED") {
    return {
      gate,
      status: "CONSUMED",
      action: "RECONCILE_CONSUMED",
      do_not_retry_blindly: true,
      detail: "Already CONSUMED — reject replay",
    };
  }

  // APPROVED — not yet consumed
  if (gate.status !== "APPROVED") {
    return {
      gate,
      status: gate.status,
      action: "HOLD_STALE",
      do_not_retry_blindly: true,
      detail: `Unexpected status ${gate.status}`,
    };
  }

  const network = input.merge_network_result;

  // Ambiguous merge/network → never retry blindly
  if (network === "UNKNOWN" || network === "RESPONSE_LOST") {
    if (!input.origin_main_sha) {
      return {
        gate,
        status: "APPROVED",
        action: "DO_NOT_RETRY_BLINDLY",
        do_not_retry_blindly: true,
        detail: "Fetch origin/main first before any merge retry",
      };
    }
    if (input.approved_head_contained_in_origin_main === true) {
      // HEAD already landed — do not re-merge; leave APPROVED for consume/postmerge path
      return {
        gate,
        status: "APPROVED",
        action: "DO_NOT_RETRY_BLINDLY",
        do_not_retry_blindly: true,
        detail:
          "Approved HEAD already contained in origin/main — reconcile to postmerge/consume, do not re-merge",
      };
    }
    if (input.pr_merged === true) {
      return {
        gate,
        status: "APPROVED",
        action: "DO_NOT_RETRY_BLINDLY",
        do_not_retry_blindly: true,
        detail: "Authoritative PR merged — verify containment then consume",
      };
    }
    return {
      gate,
      status: "APPROVED",
      action: "DO_NOT_RETRY_BLINDLY",
      do_not_retry_blindly: true,
      detail:
        "Merge result UNKNOWN — fetch origin/main, verify containment, then reconcile",
    };
  }

  if (network === "FAILED") {
    return {
      gate,
      status: "APPROVED",
      action: "DO_NOT_RETRY_BLINDLY",
      do_not_retry_blindly: true,
      detail:
        "Merge failed — leave gate APPROVED (never STALE on MERGE_FAILED); defer to cloud-land wait or inspect",
    };
  }

  if (network === "SUCCESS") {
    if (input.approved_head_contained_in_origin_main !== true) {
      return {
        gate,
        status: "APPROVED",
        action: "DO_NOT_RETRY_BLINDLY",
        do_not_retry_blindly: true,
        detail:
          "Merge reported SUCCESS but HEAD not yet verified in origin/main — re-fetch",
      };
    }
    return {
      gate,
      status: "APPROVED",
      action: "RESUME_APPROVED_NOT_CONSUMED",
      do_not_retry_blindly: true,
      detail: "Merge success + containment — proceed postmerge verify then consume",
    };
  }

  // No network result yet — APPROVED-not-consumed after restart
  if (input.approved_head_contained_in_origin_main === true) {
    const stale = await markGateStale(
      gate.gate_id,
      "APPROVED_HEAD_ALREADY_ON_MAIN_WITHOUT_CONSUME",
    );
    return {
      gate: stale,
      status: "STALE",
      action: "MARK_STALE_HEAD_LANDED",
      do_not_retry_blindly: true,
      detail:
        "Approved HEAD already on main without consume record — mark STALE; create new gate if still required",
    };
  }

  return {
    gate,
    status: "APPROVED",
    action: "RESUME_APPROVED_NOT_CONSUMED",
    do_not_retry_blindly: true,
    detail: "Durable APPROVED-not-consumed — resume exact revalidate then execute",
  };
}
