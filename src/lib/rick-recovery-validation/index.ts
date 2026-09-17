/**
 * Rick Recovery Validation — Stage 1 (ORDINARY).
 * Fixture/sandbox restore simulation only. No live destructive restore.
 * No BOG open. No credential mutation. No production overwrite.
 * LIVE_RECOVERY_VERIFIED always false/NO.
 */
export * from "./types";
export * from "./targets";
export * from "./integrity";
export * from "./plan";
export * from "./execute-fixture";
export * from "./idempotency";
export * from "./receipts";
export * from "./history";
export * from "./authority-boundary";
export * from "./fixtures";
export {
  authorityStamp,
  buildRecoveryReport,
  reportContainsSecrets,
  reportSetsLiveRecoveryVerified,
  recoveryExposesLiveRestore,
  recoveryExposesFirewallMutation,
  recoveryOpensBog,
  recoveryConnectsToLocalRick,
  scrubSecrets,
} from "./report";
export {
  APPROVED_FACADE_EXPORTS,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  auditRecoveryValidation,
} from "./read-only-facade";
