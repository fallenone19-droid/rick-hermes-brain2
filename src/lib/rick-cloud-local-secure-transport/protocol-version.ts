/**
 * Protocol version registry — fixture negotiation only. No live wire protocol.
 */
import {
  FIXTURE_PROTOCOL_VERSION,
  SUPPORTED_FIXTURE_PROTOCOL_VERSIONS,
} from "./types";

export { FIXTURE_PROTOCOL_VERSION, SUPPORTED_FIXTURE_PROTOCOL_VERSIONS };

export function isSupportedProtocolVersion(version: string): boolean {
  return (SUPPORTED_FIXTURE_PROTOCOL_VERSIONS as readonly string[]).includes(
    version,
  );
}

export type ProtocolNegotiationResult =
  | { ok: true; version: string; kind: "FIXTURE_PASS" }
  | { ok: false; reason: "protocol_mismatch"; kind: "VALIDATION_FAIL_CLOSED" };

/** In-memory fixture negotiation — fail closed on mismatch. */
export function negotiateFixtureProtocol(
  peerVersion: string,
  localVersion: string = FIXTURE_PROTOCOL_VERSION,
): ProtocolNegotiationResult {
  if (
    peerVersion === localVersion &&
    isSupportedProtocolVersion(peerVersion)
  ) {
    return { ok: true, version: peerVersion, kind: "FIXTURE_PASS" };
  }
  return {
    ok: false,
    reason: "protocol_mismatch",
    kind: "VALIDATION_FAIL_CLOSED",
  };
}
