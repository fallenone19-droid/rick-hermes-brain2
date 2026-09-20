/**
 * GAP-03 residual acceptances — C/D host/shared residuals.
 * Authorized only under APPROVE_GAP_03_COMPOSITE_LIVE_PATH.
 * Does NOT set TENANT_ISOLATION_VERIFIED=YES / ACCEPT_TENANT_ISOLATION_VERIFIED.
 */
import type { SharedComponentClass } from "./types";

export const GAP_03_AUTHORIZATION = "APPROVE_GAP_03_COMPOSITE_LIVE_PATH" as const;

/** Host-global by design (packet class C). */
export const GAP_03_RESIDUAL_C_IDS = [
  "tool_registries",
  "transport_metadata",
] as const;

/** Explicit human residual (packet class D). */
export const GAP_03_RESIDUAL_D_IDS = [
  "hermes_tree",
  "monitoring_history",
  "recovery_artifacts",
  "audit_logs",
] as const;

export const GAP_03_RESIDUAL_IDS = [
  ...GAP_03_RESIDUAL_C_IDS,
  ...GAP_03_RESIDUAL_D_IDS,
] as const;

export type Gap03ResidualId = (typeof GAP_03_RESIDUAL_IDS)[number];

export type Gap03ResidualRecord = {
  componentId: Gap03ResidualId;
  accepted: true;
  authorization: typeof GAP_03_AUTHORIZATION;
  reason: string;
  acceptedAt: string;
};

const residualStore = new Map<string, Gap03ResidualRecord>();

let gap03Authorized = false;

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

/** Test/reset only — does not expand authority. */
export function resetGap03AuthorizationForTests(): void {
  gap03Authorized = false;
  residualStore.clear();
}

export function recordGap03ResidualAcceptances(
  ids: readonly Gap03ResidualId[],
  opts: { authorization: typeof GAP_03_AUTHORIZATION; reason: string },
): { ok: true; recorded: Gap03ResidualId[] } | { ok: false; code: string } {
  if (opts.authorization !== GAP_03_AUTHORIZATION || !gap03Authorized) {
    return { ok: false, code: "GAP_03_NOT_AUTHORIZED" };
  }
  const recorded: Gap03ResidualId[] = [];
  const now = new Date().toISOString();
  for (const id of ids) {
    if (!(GAP_03_RESIDUAL_IDS as readonly string[]).includes(id)) {
      return { ok: false, code: `UNKNOWN_RESIDUAL_ID:${id}` };
    }
    residualStore.set(id, {
      componentId: id,
      accepted: true,
      authorization: GAP_03_AUTHORIZATION,
      reason: opts.reason,
      acceptedAt: now,
    });
    recorded.push(id);
  }
  return { ok: true, recorded };
}

/** Stamp packet C+D residuals under named APPROVE (implementation plan §5.4). */
export function stampGap03PacketResidualsUnderApprove(): {
  ok: true;
  recorded: Gap03ResidualId[];
} | { ok: false; code: string } {
  if (!gap03Authorized) return { ok: false, code: "GAP_03_NOT_AUTHORIZED" };
  return recordGap03ResidualAcceptances(GAP_03_RESIDUAL_IDS, {
    authorization: GAP_03_AUTHORIZATION,
    reason:
      "APPROVE_GAP_03_COMPOSITE_LIVE_PATH — packet C host-global + D residual disposition",
  });
}

export function isGap03ResidualAccepted(componentId: string): boolean {
  return residualStore.get(componentId)?.accepted === true;
}

export function listGap03ResidualAcceptances(): Gap03ResidualRecord[] {
  return [...residualStore.values()].map((r) => ({ ...r }));
}

export function residualClassificationFor(
  componentId: string,
): SharedComponentClass | null {
  if (!isGap03ResidualAccepted(componentId)) return null;
  return "RESIDUAL_ACCEPTED";
}

export function gap03LetterLockStamp() {
  return Object.freeze({
    GAP_03_COMPOSITE_LIVE_PATH: gap03Authorized
      ? ("APPROVED" as const)
      : ("NOT_AUTHORIZED" as const),
    GAP_03_AUTHORIZATION,
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    LIVE_SECRET_ROTATION: "NO" as const,
    RESIDUAL_COUNT: residualStore.size,
  });
}
