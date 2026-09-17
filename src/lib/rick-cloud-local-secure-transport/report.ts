/**
 * Report generation + hard-wall stamps.
 */
import { createHash } from "node:crypto";
import type {
  CompositeTransportAttestation,
  TransportReport,
} from "./types";
import { attestCloudLocalTransport, type InspectOptions } from "./inspect";
import { scrubSecrets } from "./evidence";
import { attemptSetLiveSecureTransportVerified } from "./status";

export async function buildTransportReport(
  opts: InspectOptions = {},
): Promise<TransportReport> {
  const composite = await attestCloudLocalTransport(opts);
  return stampReport(composite);
}

export function stampReport(
  composite: CompositeTransportAttestation,
): TransportReport {
  const reportId =
    "rpt_" +
    createHash("sha256")
      .update(composite.generatedAt + composite.observerEndpoint)
      .digest("hex")
      .slice(0, 12);

  // Structural: refuse any live YES
  const wall = attemptSetLiveSecureTransportVerified("YES");

  const safeNotes = composite.notes.map(scrubSecrets);
  const safeDims = composite.dimensions.map((d) => ({
    ...d,
    notes: d.notes.map(scrubSecrets),
    evidence: d.evidence.map((e) => ({
      ...e,
      summary: scrubSecrets(e.summary),
    })),
  }));

  return {
    reportId,
    generatedAt: new Date().toISOString(),
    composite: {
      ...composite,
      notes: [
        ...safeNotes,
        `live_status_wall=${wall.kind}:${wall.value}`,
      ],
      dimensions: safeDims,
      liveStatus: {
        CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
        SECURE_TRANSPORT_VERIFIED: "NO",
        CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO",
        CURRENT_SECURE_CHANNEL_STATUS:
          composite.liveStatus.CURRENT_SECURE_CHANNEL_STATUS,
      },
      tenantIsolationVerified: false,
    },
    authority: {
      CL_A_DESIGN: "APPROVED",
      CL_B_IMPLEMENTATION: "APPROVED",
      CL_C_PERSISTENT_CONNECTION: "NOT_AUTHORIZED",
      CL_D_NETWORK_TUNNEL_RELAY: "NOT_AUTHORIZED",
      CL_E_REMOTE_EXECUTION: "NOT_AUTHORIZED",
      CL_F_CREDENTIAL_MUTATION: "NOT_AUTHORIZED",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      GATE_OPEN_DECISION_C: "KEEP_CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
      CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO",
      REAL_TRANSPORT_MUTATIONS_EXECUTED: "NO",
    },
  };
}

export function reportContainsSecrets(report: TransportReport): boolean {
  const blob = JSON.stringify(report);
  return /(sk-[a-zA-Z0-9]{10,}|api[_-]?key\s*[:=]\s*['\"]?\w{8,})/i.test(blob);
}

export function clBExposesLiveConnector(): boolean {
  return false;
}

export function clBExposesArbitraryShellExecutor(): boolean {
  return false;
}

export function clBMutatesNetworkOrCredentials(): boolean {
  return false;
}
