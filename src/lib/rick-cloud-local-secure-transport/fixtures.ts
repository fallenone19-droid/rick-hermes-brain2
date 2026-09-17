/**
 * Shared fixture helpers for CL-B smoke tests.
 */
export {
  createInMemoryFixtureTransport,
  createFileBackedFixtureLedger,
  createFixtureIdentityInIsolatedScope,
  fixtureHmacIntegrity,
  verifyFixtureHmac,
  defaultFixturePing,
  FIXTURE_LABELS,
  FIXTURE_HMAC_SECRET,
} from "./fixture-transport";

export {
  createFixtureReplayLedger,
  processFixtureDelivery,
  simulateLostAcknowledgement,
} from "./replay-idempotency";

export {
  createFixtureSession,
  advanceFixtureSession,
  staleSessionRetainsActionAuthority,
  resumeRequiresReauth,
} from "./session-fixture";

export { fixtureEnvelope } from "./envelope";
export { fixtureKnownIdentity } from "./authorization-boundary";
