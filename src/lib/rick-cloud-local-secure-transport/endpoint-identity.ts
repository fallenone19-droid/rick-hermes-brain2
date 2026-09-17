/**
 * Endpoint / runtime identity model — observed vs assumed binding.
 * Evidence from one endpoint never certifies another.
 */
import { createHash } from "node:crypto";
import type {
  EndpointAttestation,
  EndpointKind,
  EvidenceSourceKind,
  ObservedVsAssumed,
  TransportDimension,
} from "./types";

export function makeEndpointId(parts: string[]): string {
  return (
    "ep_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16)
  );
}

export function classifyObserverEndpoint(): EndpointKind {
  if (
    process.env.CURSOR_AGENT ||
    process.env.CURSOR_CLOUD ||
    /cursor/i.test(process.env.HOSTNAME || "")
  ) {
    return "CURSOR_CLOUD_AGENT";
  }
  if (process.platform === "win32") return "WINDOWS_LOCAL_RICK";
  if (process.platform === "linux") return "DURABLE_LINUX_RICK";
  return "UNKNOWN_ENDPOINT";
}

/**
 * Cross-certification hard rule: only same endpointKind may certify.
 * Fixtures never certify live endpoints.
 */
export function canCertifyEndpoint(
  evidenceKind: EndpointKind,
  claimedKind: EndpointKind,
): boolean {
  if (evidenceKind === "FIXTURE_ENDPOINT") return false;
  if (claimedKind === "FIXTURE_ENDPOINT") return false;
  return evidenceKind === claimedKind;
}

export function buildEndpointAttestation(opts: {
  endpointKind: EndpointKind;
  endpointId?: string;
  hostLabel?: string;
  bindAddress?: string;
  observedVsAssumed: ObservedVsAssumed;
  fromNodeId?: string;
  toNodeId?: string;
  purpose?: string;
  stageId?: string;
  runId?: string;
  observedAt?: string;
  observerEndpoint?: EndpointKind;
  dimension: TransportDimension;
  evidenceSource: EvidenceSourceKind;
}): EndpointAttestation {
  const observerEndpoint = opts.observerEndpoint ?? classifyObserverEndpoint();
  const endpointId =
    opts.endpointId ??
    makeEndpointId([
      opts.endpointKind,
      opts.hostLabel || "",
      opts.bindAddress || "",
      opts.observedVsAssumed,
    ]);
  return {
    endpointKind: opts.endpointKind,
    endpointId,
    hostLabel: opts.hostLabel,
    bindAddress: opts.bindAddress,
    observedVsAssumed: opts.observedVsAssumed,
    fromNodeId: opts.fromNodeId,
    toNodeId: opts.toNodeId,
    purpose: opts.purpose,
    stageId: opts.stageId,
    runId: opts.runId,
    observedAt: opts.observedAt ?? new Date().toISOString(),
    observerEndpoint,
    dimension: opts.dimension,
    evidenceSource: opts.evidenceSource,
  };
}

/** Documented localhost bind intent — never certifies Windows exposure. */
export const LOCALHOST_BIND_INTENT = [
  { label: "Rick Next", bindAddress: "127.0.0.1:3847" },
  { label: "Control Center", bindAddress: "127.0.0.1:8788" },
  { label: "Control Deck", bindAddress: "127.0.0.1:3849" },
] as const;
