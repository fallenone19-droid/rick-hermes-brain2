/**
 * Rick Monitoring Alerting Foundation — Stage 1 (ORDINARY).
 * Internal health/events/alerts only. Fixture-labeled. No live transport.
 * No BOG open. No credential mutation. No customer messaging.
 */
export * from "./types";
export * from "./severity";
export * from "./evidence";
export * from "./events";
export * from "./dedupe";
export * from "./alerts";
export * from "./history";
export * from "./health";
export * from "./notify-boundary";
export * from "./authority-boundary";
export * from "./fixtures";
export {
  authorityStamp,
  buildMonitoringReport,
  reportContainsSecrets,
  monitoringExposesLiveTransport,
  monitoringExposesFirewallMutation,
  monitoringOpensBog,
  monitoringConnectsToLocalRick,
} from "./report";
export {
  APPROVED_FACADE_EXPORTS,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  auditMonitoringFoundation,
} from "./read-only-facade";
