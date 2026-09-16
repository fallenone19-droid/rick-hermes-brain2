/**
 * Rick Business Operations Gate — Stage 1 public API.
 * CANONICAL_GATE_STATE = CLOSED. Decision C not authorized.
 */
export {
  BUSINESS_OPERATIONS_GATE_STATE,
  BUSINESS_OPERATIONS_GATE,
  isBusinessOperationsGateClosed,
  isBusinessOperationsGateOpen,
  businessOperationsGateLabel,
  refuseOpenGateAttempt,
} from "./gate-state";

export {
  TENANT_ISOLATION_VERIFIED,
  type BusinessOperationsGateState,
  type BusinessOperationClass,
  type ClassifyBusinessOperationInput,
  type ClassifyBusinessOperationResult,
  type ClassifierProvenance,
  type BusinessActionReceipt,
  type BusinessApprovalPresentation,
} from "./types";

export { classifyBusinessOperation } from "./classifier";
export { mapOperationClass } from "./domain-map";
export {
  enforceBusinessOperationGate,
  tenantIsolationVerified,
  type EnforceDecision,
} from "./enforce";
export {
  makeBusinessActionReceipt,
  hashParameters,
  redactParameters,
  receiptContainsSecrets,
} from "./receipts";
export {
  buildBusinessApprovalPresentation,
  renderBusinessApprovalHtml,
} from "./presentation";
export {
  simulateConsequentialAction,
  REAL_BUSINESS_ACTIONS_EXECUTED,
} from "./adapters/simulated";
export {
  getBogFixtureHarness,
  authorizeWithSimulatedBogOpen,
  tryAuthorizeWithForgedHarness,
} from "./fixture-harness";
