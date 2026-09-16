/**
 * Rick Host Perimeter Attestation — HP-B read-only foundation.
 * No firewall/network mutation. No BOG open. No Decision D.
 */
export * from "./types";
export * from "./host-identity";
export * from "./evidence";
export * from "./status";
export * from "./exposure-classifier";
export {
  inspectListeners,
  parseSsListen,
  analyzeSockets,
} from "./inspect-listeners";
export { inspectHostFirewall } from "./inspect-host-firewall";
export { inspectCloudPerimeter } from "./inspect-cloud";
export {
  proposeRemediationMarkdown,
  assertRemediationInert,
  FORBIDDEN_EXECUTABLE_EXTENSIONS,
} from "./remediation-proposal";
export {
  attestCurrentObserverHost,
  buildPerimeterReport,
  reportContainsSecrets,
} from "./report";
export * from "./fixtures";
export {
  MUTATION_SYMBOL_DENYLIST,
  scanListenersReadOnly,
  detectHostEnvironmentReadOnly,
  loadCloudAttestationReadOnly,
  APPROVED_PORTS,
} from "./read-only-facade";
