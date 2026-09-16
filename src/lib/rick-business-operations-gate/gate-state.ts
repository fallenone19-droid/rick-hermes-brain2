/**
 * Canonical BUSINESS_OPERATIONS_GATE state.
 * Stage 1 + until Decision C: always CLOSED.
 * Legacy boolean: true === CLOSED (do not invert).
 */
import type { BusinessOperationsGateState } from "./types";

/** Canonical trusted gate source — Stage 1 fixed CLOSED. Decision C required to OPEN. */
export const BUSINESS_OPERATIONS_GATE_STATE: BusinessOperationsGateState =
  "CLOSED";

export function isBusinessOperationsGateClosed(
  state: BusinessOperationsGateState = BUSINESS_OPERATIONS_GATE_STATE,
): boolean {
  return state === "CLOSED";
}

export function isBusinessOperationsGateOpen(
  state: BusinessOperationsGateState = BUSINESS_OPERATIONS_GATE_STATE,
): boolean {
  return state === "OPEN";
}

/**
 * Legacy boolean shim — DO NOT invert.
 * historical: true === CLOSED, false === OPEN
 * Derived only from canonical state. Stage 1 always true (CLOSED).
 */
export const BUSINESS_OPERATIONS_GATE: boolean =
  BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

/** Human-readable label for UI/audit. */
export function businessOperationsGateLabel(
  state: BusinessOperationsGateState = BUSINESS_OPERATIONS_GATE_STATE,
): "CLOSED" | "OPEN" {
  return state;
}

/**
 * No production API to flip the gate. Decision C only (future explicit PR).
 * This function always refuses — documents that Stage 1 cannot open.
 */
export function refuseOpenGateAttempt(reason: string): {
  ok: false;
  reason: string;
  state: "CLOSED";
} {
  return {
    ok: false,
    reason: `gate_open_refused:${reason}:decision_C_not_authorized`,
    state: "CLOSED",
  };
}
