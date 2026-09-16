/**
 * Read-only facade over cyber utilities.
 * MUST NOT re-export firewall-manager apply/rollback or mutation APIs.
 */
import {
  APPROVED_PORTS,
  analyzeSockets,
  parseSsListen,
  scanLocalServiceExposure,
  type ListeningSocket,
  type ExposureScanReport,
  type PortFinding,
} from "@/lib/rick-cyber/ports";
import {
  detectHostEnvironment,
  type HostEnvironmentReport,
} from "@/lib/rick-cyber/host-env";
import {
  loadCloudFirewallAttestation,
  type CloudFirewallAttestation,
} from "@/lib/rick-cyber/cloud-attestation";

export type {
  ListeningSocket,
  ExposureScanReport,
  PortFinding,
  HostEnvironmentReport,
  CloudFirewallAttestation,
};

export {
  APPROVED_PORTS,
  parseSsListen,
  analyzeSockets,
};

/** Read-only listener scan — local sockets only. */
export async function scanListenersReadOnly(): Promise<ExposureScanReport> {
  return scanLocalServiceExposure();
}

export async function detectHostEnvironmentReadOnly(): Promise<HostEnvironmentReport> {
  return detectHostEnvironment();
}

/** Load durable cloud attestation only — does not probe/write. */
export async function loadCloudAttestationReadOnly(): Promise<CloudFirewallAttestation | null> {
  return loadCloudFirewallAttestation();
}

/**
 * Static denylist — mutation symbols that must never be imported by this package.
 * Used by smoke/audit tests (string scan of module sources).
 */
export const MUTATION_SYMBOL_DENYLIST = [
  "applyFirewallPlan",
  "rollbackFirewallPlan",
  "firewall-manager",
  "cyber_firewall_apply",
  "recordManualCloudAttestation", // writes durable attestation; not HP-B read path
  "saveCloudFirewallAttestation",
] as const;
