/**
 * Night Shift discovery guard — consult completed fingerprints before new tasks.
 */
export {
  COMPLETED_FINGERPRINT_REGISTRY,
  matchDiscoveryAgainstCompleted,
  listActiveOrdinaryBacklogIds,
} from "./completed-fingerprints";
export type {
  CompletedFingerprint,
  CompletedFingerprintRegistry,
  DiscoveryCandidateInput,
  DiscoveryDisposition,
  DiscoveryDispositionKind,
  SupersededPrRecord,
} from "./types";
