/**
 * Read-only host firewall state inspection.
 * Never applies rules. Windows remote host ⇒ EXTERNAL_OPS from Cursor.
 */
import fs from "node:fs/promises";
import type { HostIdentity, PerimeterStatus, ScopeAttestation } from "./types";
import { buildEvidence } from "./evidence";
import { statusFromEvidence } from "./status";
import { detectHostEnvironmentReadOnly } from "./read-only-facade";
import { externalOpsHostIdentity } from "./host-identity";

export type HostFirewallInspectionInput = {
  observer: HostIdentity;
  /** Force target host kind (e.g. request Windows attestation from Cursor). */
  targetHostKind?: HostIdentity["hostKind"];
  /** Fixture override */
  fixture?: {
    status: PerimeterStatus;
    summary: string;
    hasFirewallCli?: boolean;
  };
};

async function readFirewallEnforcementMemory(): Promise<{
  state?: string;
  backend?: string;
  note?: string;
} | null> {
  try {
    const raw = await fs.readFile(
      ".hermes/memory/rick-firewall-enforcement.json",
      "utf8",
    );
    return JSON.parse(raw) as { state?: string; backend?: string; note?: string };
  } catch {
    return null;
  }
}

export async function inspectHostFirewall(
  input: HostFirewallInspectionInput,
): Promise<ScopeAttestation> {
  const targetKind =
    input.targetHostKind ?? input.observer.hostKind;
  const notes: string[] = [];

  // Cross-host: Cursor cannot certify Windows Local Rick
  if (
    input.observer.hostKind === "CURSOR_CLOUD_AGENT" &&
    targetKind === "WINDOWS_LOCAL_RICK" &&
    !input.fixture
  ) {
    const host = externalOpsHostIdentity("WINDOWS_LOCAL_RICK", input.observer);
    const evidence = buildEvidence({
      hostId: host.hostId,
      hostKind: host.hostKind,
      scope: "HOST_FIREWALL",
      source: "DIRECT_OBSERVATION",
      summary:
        "WINDOWS_LOCAL_RICK not inspectable from CURSOR_CLOUD_AGENT — EXTERNAL_OPS_VERIFICATION_REQUIRED",
    });
    return {
      scope: "HOST_FIREWALL",
      status: "EXTERNAL_VERIFICATION_REQUIRED",
      host,
      evidence: [evidence],
      notes: [
        "WINDOWS_LOCAL_HOST_VERIFIED=NO",
        "HP-B must not create remote access to Windows",
      ],
    };
  }

  if (input.fixture) {
    const evidence = buildEvidence({
      hostId: input.observer.hostId,
      hostKind: input.observer.hostKind,
      scope: "HOST_FIREWALL",
      source: "FIXTURE",
      summary: input.fixture.summary,
      details: { hasFirewallCli: input.fixture.hasFirewallCli },
    });
    return {
      scope: "HOST_FIREWALL",
      status: statusFromEvidence({
        scope: "HOST_FIREWALL",
        evidence,
        observedStatus: input.fixture.status,
      }),
      host: input.observer,
      evidence: [evidence],
      notes: ["fixture host firewall inspection"],
    };
  }

  const env = await detectHostEnvironmentReadOnly();
  const mem = await readFirewallEnforcementMemory();
  const hasCli = env.hasUfw || env.hasNft || env.hasIptables;
  notes.push(
    `cli ufw=${env.hasUfw} nft=${env.hasNft} iptables=${env.hasIptables}`,
  );
  if (mem?.state) notes.push(`durable_memory_state=${mem.state}`);

  let observedStatus: PerimeterStatus = "UNKNOWN";
  if (!hasCli && env.platform === "linux") {
    observedStatus = "NOT_ENFORCED";
  } else if (mem?.state === "FIREWALL_NOT_ENFORCED") {
    observedStatus = "NOT_ENFORCED";
  } else if (hasCli) {
    // Presence of CLI ≠ ENFORCED_VERIFIED without rule verification
    observedStatus = "PARTIALLY_ENFORCED";
    notes.push(
      "firewall CLI present but HP-B does not claim ENFORCED_VERIFIED without verified rules",
    );
  } else if (env.platform === "windows") {
    // Would need read-only WF query — if we lack it:
    observedStatus = "EXTERNAL_VERIFICATION_REQUIRED";
  } else {
    observedStatus = "EXTERNAL_VERIFICATION_REQUIRED";
  }

  const evidence = buildEvidence({
    hostId: input.observer.hostId,
    hostKind: input.observer.hostKind,
    scope: "HOST_FIREWALL",
    source: mem ? "DURABLE_ATTESTATION" : "DIRECT_OBSERVATION",
    summary: `host firewall status=${observedStatus}`,
    details: {
      hasCli,
      memoryState: mem?.state ?? null,
      platform: env.platform,
    },
  });

  return {
    scope: "HOST_FIREWALL",
    status: statusFromEvidence({
      scope: "HOST_FIREWALL",
      evidence,
      observedStatus,
    }),
    host: input.observer,
    evidence: [evidence],
    notes,
  };
}
