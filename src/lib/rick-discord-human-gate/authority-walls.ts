/**
 * Canonical standing authority walls for Slice B Discord human-gate.
 * Inspected by preflight — never hard-code PASS without reading these.
 */
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  BUSINESS_OPERATIONS_GATE,
} from "@/lib/rick-business-operations-gate/gate-state";

/** Standing Decision D — live authority remains NOT_AUTHORIZED until an explicit Decision D PR. */
export const STANDING_LIVE_AUTHORITY_DECISION_D = "NOT_AUTHORIZED" as const;

/** Standing authority expansion — NO unless an explicit expansion PR changes this constant. */
export const STANDING_AUTHORITY_EXPANSION = "NO" as const;

export type AuthorityWallSnapshot = {
  BUSINESS_OPERATIONS_GATE: "CLOSED" | "OPEN";
  BUSINESS_OPERATIONS_GATE_LEGACY_CLOSED_BOOL: boolean;
  LIVE_AUTHORITY_DECISION_D: string;
  AUTHORITY_EXPANSION: string;
};

/** Read authoritative wall state from gate-state + standing Decision D / expansion constants. */
export function inspectAuthorityWalls(opts?: {
  decisionD?: string;
  authorityExpansion?: string;
  bogState?: "CLOSED" | "OPEN";
}): AuthorityWallSnapshot {
  const bog = opts?.bogState ?? BUSINESS_OPERATIONS_GATE_STATE;
  return {
    BUSINESS_OPERATIONS_GATE: bog,
    BUSINESS_OPERATIONS_GATE_LEGACY_CLOSED_BOOL:
      bog === "CLOSED" ? true : false,
    LIVE_AUTHORITY_DECISION_D:
      opts?.decisionD ?? STANDING_LIVE_AUTHORITY_DECISION_D,
    AUTHORITY_EXPANSION:
      opts?.authorityExpansion ?? STANDING_AUTHORITY_EXPANSION,
  };
}

export type AuthorityWallCheck =
  | { ok: true; walls: AuthorityWallSnapshot }
  | { ok: false; reason: string; walls: AuthorityWallSnapshot };

export function assertAuthorityWallsClosed(
  walls: AuthorityWallSnapshot = inspectAuthorityWalls(),
): AuthorityWallCheck {
  if (walls.BUSINESS_OPERATIONS_GATE !== "CLOSED") {
    return { ok: false, reason: "BOG_NOT_CLOSED", walls };
  }
  if (walls.BUSINESS_OPERATIONS_GATE_LEGACY_CLOSED_BOOL !== true) {
    return { ok: false, reason: "BOG_LEGACY_BOOL_NOT_CLOSED", walls };
  }
  // Cross-check legacy shim export
  if (BUSINESS_OPERATIONS_GATE !== true && walls.BUSINESS_OPERATIONS_GATE === "CLOSED") {
    return { ok: false, reason: "BOG_SHIM_MISMATCH", walls };
  }
  if (walls.LIVE_AUTHORITY_DECISION_D !== "NOT_AUTHORIZED") {
    return { ok: false, reason: "DECISION_D_UNEXPECTED", walls };
  }
  if (walls.AUTHORITY_EXPANSION !== "NO") {
    return { ok: false, reason: "AUTHORITY_EXPANSION_UNEXPECTED", walls };
  }
  return { ok: true, walls };
}
