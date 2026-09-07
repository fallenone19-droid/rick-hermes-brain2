/**
 * Cloud firewall / security-group attestation — Stage 4.
 * If not inspectable: EXTERNAL_OPS_VERIFICATION_REQUIRED / UNKNOWN.
 */
import fs from "node:fs/promises";
import path from "node:path";

export type CloudFirewallAttestation = {
  provider?: string;
  verifiedAt: string;
  publicPorts: number[];
  restrictedPorts: number[];
  source: "API" | "CONFIG" | "MANUAL_ATTESTATION" | "UNKNOWN";
  status: "VERIFIED" | "PARTIAL" | "UNKNOWN";
  note: string;
  externalOpsRequired: boolean;
};

const STORE = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-cloud-firewall-attestation.json",
);

export async function loadCloudFirewallAttestation(): Promise<CloudFirewallAttestation | null> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    return JSON.parse(raw) as CloudFirewallAttestation;
  } catch {
    return null;
  }
}

export async function saveCloudFirewallAttestation(
  att: CloudFirewallAttestation,
): Promise<void> {
  await fs.mkdir(path.dirname(STORE), { recursive: true, mode: 0o700 });
  await fs.writeFile(STORE, `${JSON.stringify(att, null, 2)}\n`, { mode: 0o600 });
  try {
    await fs.chmod(STORE, 0o600);
  } catch {
    /* ignore */
  }
}

/**
 * Probe metadata endpoints — never treat failure as verified perimeter.
 * Does not attack external systems.
 */
export async function probeCloudFirewallAttestation(): Promise<CloudFirewallAttestation> {
  const existing = await loadCloudFirewallAttestation();
  if (existing?.source === "MANUAL_ATTESTATION" && existing.status === "VERIFIED") {
    return existing;
  }

  // Local-only: we cannot call cloud provider APIs without credentials.
  // Record UNKNOWN + EXTERNAL_OPS.
  const att: CloudFirewallAttestation = {
    provider: undefined,
    verifiedAt: new Date().toISOString(),
    publicPorts: [],
    restrictedPorts: [3847, 11434],
    source: "UNKNOWN",
    status: "UNKNOWN",
    note:
      "EXTERNAL_OPS_VERIFICATION_REQUIRED — cloud SG/NSG/VPC firewall not inspectable from this agent. Target: deny public 3847/11434; HTTPS entry only if remote UI required.",
    externalOpsRequired: true,
  };
  await saveCloudFirewallAttestation(att);
  return att;
}

/** Michael can later record a manual attestation after verifying cloud console. */
export async function recordManualCloudAttestation(opts: {
  provider: string;
  publicPorts: number[];
  restrictedPorts: number[];
  note?: string;
}): Promise<CloudFirewallAttestation> {
  const att: CloudFirewallAttestation = {
    provider: opts.provider,
    verifiedAt: new Date().toISOString(),
    publicPorts: opts.publicPorts,
    restrictedPorts: opts.restrictedPorts,
    source: "MANUAL_ATTESTATION",
    status:
      opts.publicPorts.includes(3847) || opts.publicPorts.includes(11434)
        ? "PARTIAL"
        : "VERIFIED",
    note: opts.note ?? "Manual attestation by operator",
    externalOpsRequired: false,
  };
  await saveCloudFirewallAttestation(att);
  return att;
}
