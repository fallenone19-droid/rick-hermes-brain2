/**
 * GAP-03 residual channel — C/D host/shared residuals.
 *
 * APPROVE_GAP_03_COMPOSITE_LIVE_PATH authorizes the live composite path +
 * residual *channel* implementation only.
 *
 * It does NOT accept residual risk. Human acceptance requires a separate
 * named Michael decision:
 *   ACCEPT_GAP_03_RESIDUAL_<id>
 *   or ACCEPT_GAP_03_RESIDUAL_BATCH listing exact residual ids.
 *
 * Does NOT set TENANT_ISOLATION_VERIFIED=YES / ACCEPT_TENANT_ISOLATION_VERIFIED.
 */
import type { SharedComponentClass } from "./types";

export const GAP_03_AUTHORIZATION = "APPROVE_GAP_03_COMPOSITE_LIVE_PATH" as const;

/** Separate residual-acceptance batch token (not issued in this run). */
export const GAP_03_RESIDUAL_BATCH_ACCEPT =
  "ACCEPT_GAP_03_RESIDUAL_BATCH" as const;

/** Host-global by design (packet class C). Still needs named residual accept. */
export const GAP_03_RESIDUAL_C_IDS = [
  "tool_registries",
  "transport_metadata",
  "hermes_host_runtime",
] as const;

/** Explicit human residual (packet class D). */
export const GAP_03_RESIDUAL_D_IDS = [
  "hermes_tree",
  "monitoring_history",
  "recovery_artifacts",
  "audit_logs",
  "hermes_flat_historical_residue",
] as const;

export const GAP_03_RESIDUAL_IDS = [
  ...GAP_03_RESIDUAL_C_IDS,
  ...GAP_03_RESIDUAL_D_IDS,
] as const;

export type Gap03ResidualId = (typeof GAP_03_RESIDUAL_IDS)[number];

export type Gap03ResidualClass = "C" | "D";

export type Gap03ResidualRecord = {
  componentId: Gap03ResidualId;
  residualClass: Gap03ResidualClass;
  /** Channel exists under APPROVE — not the same as human acceptance. */
  channelImplemented: true;
  /** True only after ACCEPT_GAP_03_RESIDUAL_* (never via APPROVE alone). */
  humanAccepted: boolean;
  authorization: string | null;
  reason: string | null;
  acceptedAt: string | null;
};

const residualStore = new Map<string, Gap03ResidualRecord>();

let gap03Authorized = false;
let residualChannelImplemented = false;

export function authorizeGap03CompositeLivePath(
  token: typeof GAP_03_AUTHORIZATION,
): boolean {
  if (token !== GAP_03_AUTHORIZATION) return false;
  gap03Authorized = true;
  return true;
}

export function gap03CompositeLivePathAuthorized(): boolean {
  return gap03Authorized;
}

export function gap03ResidualChannelImplemented(): boolean {
  return residualChannelImplemented;
}

export function gap03ResidualHumanAcceptanceIssued(): boolean {
  return GAP_03_RESIDUAL_IDS.every(
    (id) => residualStore.get(id)?.humanAccepted === true,
  );
}

export function acceptGap03ResidualTokenFor(
  id: Gap03ResidualId,
): `ACCEPT_GAP_03_RESIDUAL_${Gap03ResidualId}` {
  return `ACCEPT_GAP_03_RESIDUAL_${id}`;
}

export function residualClassFor(id: Gap03ResidualId): Gap03ResidualClass {
  return (GAP_03_RESIDUAL_C_IDS as readonly string[]).includes(id) ? "C" : "D";
}

/** Test/reset only — does not expand authority. */
export function resetGap03AuthorizationForTests(): void {
  gap03Authorized = false;
  residualChannelImplemented = false;
  residualStore.clear();
}

/**
 * Implement residual channel under APPROVE only.
 * Leaves every C/D residual PENDING (humanAccepted=false).
 * Does NOT mark RESIDUAL_ACCEPTED / human acceptance.
 */
export function implementGap03ResidualChannel(): {
  ok: true;
  channelImplemented: true;
  pending: Gap03ResidualId[];
  humanAccepted: false;
} | { ok: false; code: string } {
  if (!gap03Authorized) return { ok: false, code: "GAP_03_NOT_AUTHORIZED" };
  const pending: Gap03ResidualId[] = [];
  for (const id of GAP_03_RESIDUAL_IDS) {
    const existing = residualStore.get(id);
    if (existing?.humanAccepted === true) {
      // Preserve prior explicit acceptances (if any); still mark channel.
      continue;
    }
    residualStore.set(id, {
      componentId: id,
      residualClass: residualClassFor(id),
      channelImplemented: true,
      humanAccepted: false,
      authorization: null,
      reason: null,
      acceptedAt: null,
    });
    pending.push(id);
  }
  residualChannelImplemented = true;
  return {
    ok: true,
    channelImplemented: true,
    pending,
    humanAccepted: false,
  };
}

/**
 * @deprecated Unauthorized under APPROVE alone. Kept as hard refusal so
 * call sites cannot silently accept residuals via the old stamp path.
 */
export function stampGap03PacketResidualsUnderApprove(): {
  ok: false;
  code: "RESIDUAL_ACCEPTANCE_REQUIRES_SEPARATE_NAMED_DECISION";
} {
  return {
    ok: false,
    code: "RESIDUAL_ACCEPTANCE_REQUIRES_SEPARATE_NAMED_DECISION",
  };
}

/**
 * Record human residual acceptances.
 * Requires ACCEPT_GAP_03_RESIDUAL_<id> per id, or ACCEPT_GAP_03_RESIDUAL_BATCH
 * with exact acceptedIds. APPROVE_GAP_03_COMPOSITE_LIVE_PATH is rejected.
 */
export function recordGap03ResidualAcceptances(
  ids: readonly Gap03ResidualId[],
  opts: {
    authorization: string;
    reason: string;
    /** Required when authorization is ACCEPT_GAP_03_RESIDUAL_BATCH. */
    acceptedIds?: readonly Gap03ResidualId[];
  },
): { ok: true; recorded: Gap03ResidualId[] } | { ok: false; code: string } {
  if (!residualChannelImplemented && !gap03Authorized) {
    return { ok: false, code: "GAP_03_RESIDUAL_CHANNEL_NOT_IMPLEMENTED" };
  }
  if (opts.authorization === GAP_03_AUTHORIZATION) {
    return {
      ok: false,
      code: "APPROVE_DOES_NOT_ACCEPT_RESIDUAL_RISK",
    };
  }

  const recorded: Gap03ResidualId[] = [];
  const now = new Date().toISOString();

  if (opts.authorization === GAP_03_RESIDUAL_BATCH_ACCEPT) {
    const batch = opts.acceptedIds ?? [];
    if (batch.length === 0) {
      return { ok: false, code: "BATCH_ACCEPTED_IDS_REQUIRED" };
    }
    const batchSet = new Set(batch);
    const idSet = new Set(ids);
    if (batchSet.size !== idSet.size || [...idSet].some((i) => !batchSet.has(i))) {
      return { ok: false, code: "BATCH_IDS_MUST_EXACTLY_MATCH" };
    }
    for (const id of ids) {
      if (!(GAP_03_RESIDUAL_IDS as readonly string[]).includes(id)) {
        return { ok: false, code: `UNKNOWN_RESIDUAL_ID:${id}` };
      }
      residualStore.set(id, {
        componentId: id,
        residualClass: residualClassFor(id),
        channelImplemented: true,
        humanAccepted: true,
        authorization: GAP_03_RESIDUAL_BATCH_ACCEPT,
        reason: opts.reason,
        acceptedAt: now,
      });
      recorded.push(id);
    }
    residualChannelImplemented = true;
    return { ok: true, recorded };
  }

  // Per-id mode: exactly one id whose ACCEPT_GAP_03_RESIDUAL_<id> matches.
  if (ids.length !== 1) {
    return {
      ok: false,
      code: "MULTI_ID_REQUIRES_ACCEPT_GAP_03_RESIDUAL_BATCH",
    };
  }
  const id = ids[0]!;
  if (!(GAP_03_RESIDUAL_IDS as readonly string[]).includes(id)) {
    return { ok: false, code: `UNKNOWN_RESIDUAL_ID:${id}` };
  }
  const expected = acceptGap03ResidualTokenFor(id);
  if (opts.authorization !== expected) {
    return {
      ok: false,
      code: `RESIDUAL_ACCEPT_TOKEN_MISMATCH:expected_${expected}`,
    };
  }
  residualStore.set(id, {
    componentId: id,
    residualClass: residualClassFor(id),
    channelImplemented: true,
    humanAccepted: true,
    authorization: opts.authorization,
    reason: opts.reason,
    acceptedAt: now,
  });
  recorded.push(id);
  residualChannelImplemented = true;
  return { ok: true, recorded };
}

export function isGap03ResidualAccepted(componentId: string): boolean {
  return residualStore.get(componentId)?.humanAccepted === true;
}

export function listGap03ResidualAcceptances(): Gap03ResidualRecord[] {
  return [...residualStore.values()].map((r) => ({ ...r }));
}

export function gap03ResidualDisposition(id: Gap03ResidualId): {
  residualClass: Gap03ResidualClass;
  channelImplemented: boolean;
  humanAccepted: boolean;
  acceptanceStatus:
    | "ACCEPTED"
    | "PENDING_HUMAN_DECISION"
    | "CHANNEL_NOT_IMPLEMENTED";
  hostGlobalByDesign: boolean;
} {
  const rec = residualStore.get(id);
  const residualClass = residualClassFor(id);
  if (rec?.humanAccepted === true) {
    return {
      residualClass,
      channelImplemented: true,
      humanAccepted: true,
      acceptanceStatus: "ACCEPTED",
      hostGlobalByDesign: residualClass === "C",
    };
  }
  if (residualChannelImplemented || rec?.channelImplemented === true) {
    return {
      residualClass,
      channelImplemented: true,
      humanAccepted: false,
      acceptanceStatus: "PENDING_HUMAN_DECISION",
      hostGlobalByDesign: residualClass === "C",
    };
  }
  return {
    residualClass,
    channelImplemented: false,
    humanAccepted: false,
    acceptanceStatus: "CHANNEL_NOT_IMPLEMENTED",
    hostGlobalByDesign: residualClass === "C",
  };
}

/**
 * Successor component ids cleared when parent residual id is human-accepted.
 * Flat historical and host_runtime are NOT cleared by ACCEPT_hermes_tree —
 * each requires its own ACCEPT_* (GAP-03 flat-historical remediation).
 */
export const GAP_03_RESIDUAL_SUCCESSORS: Record<string, readonly string[]> = {
  hermes_tree: ["hermes_tree"],
  hermes_host_runtime: ["hermes_host_runtime"],
  hermes_flat_historical_residue: ["hermes_flat_historical_residue"],
  audit_logs: ["audit_logs", "hermes_development_audits"],
  monitoring_history: ["monitoring_history"],
  recovery_artifacts: ["recovery_artifacts"],
  tool_registries: ["tool_registries"],
  transport_metadata: ["transport_metadata"],
};

/** RESIDUAL_ACCEPTED only when humanAccepted=true under ACCEPT_* token. */
export function residualClassificationFor(
  componentId: string,
): SharedComponentClass | null {
  if (isGap03ResidualAccepted(componentId)) return "RESIDUAL_ACCEPTED";
  for (const [parent, successors] of Object.entries(GAP_03_RESIDUAL_SUCCESSORS)) {
    if (
      successors.includes(componentId) &&
      isGap03ResidualAccepted(parent)
    ) {
      return "RESIDUAL_ACCEPTED";
    }
  }
  return null;
}

export function pendingGap03ResidualIds(): Gap03ResidualId[] {
  return GAP_03_RESIDUAL_IDS.filter(
    (id) => residualStore.get(id)?.humanAccepted !== true,
  );
}

export function gap03LetterLockStamp() {
  const pending = pendingGap03ResidualIds();
  return Object.freeze({
    GAP_03_COMPOSITE_LIVE_PATH: gap03Authorized
      ? ("APPROVED" as const)
      : ("NOT_AUTHORIZED" as const),
    GAP_03_AUTHORIZATION,
    RESIDUAL_CHANNEL_IMPLEMENTED: residualChannelImplemented
      ? ("YES" as const)
      : ("NO" as const),
    RESIDUAL_ACCEPTANCE_PENDING:
      residualChannelImplemented && pending.length > 0
        ? ("YES" as const)
        : ("NO" as const),
    RESIDUAL_HUMAN_ACCEPTANCE_ISSUED: gap03ResidualHumanAcceptanceIssued()
      ? ("YES" as const)
      : ("NO" as const),
    HUMAN_ACCEPTED: gap03ResidualHumanAcceptanceIssued()
      ? ("YES" as const)
      : ("NO" as const),
    PENDING_RESIDUAL_IDS: pending.join(",") || "NONE",
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    LIVE_SECRET_ROTATION: "NO" as const,
    RESIDUAL_ACCEPTED_COUNT: GAP_03_RESIDUAL_IDS.filter((id) =>
      isGap03ResidualAccepted(id),
    ).length,
    RESIDUAL_PENDING_COUNT: pending.length,
  });
}
