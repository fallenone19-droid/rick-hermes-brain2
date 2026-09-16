/**
 * Canonical BOG state for Control Center — must match TypeScript gate-state.
 * Stage 1: CLOSED only. No OPEN toggle/API.
 */
export const BUSINESS_OPERATIONS_GATE_STATE = "CLOSED";

/** Legacy boolean shim: true === CLOSED */
export const BUSINESS_OPERATIONS_GATE =
  BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

export function isBusinessOperationsGateClosed() {
  return BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
}
