/**
 * Fail-closed attestation orchestration + report generation.
 */
import { createHash } from "node:crypto";
import type { CompositeAttestation, PerimeterReport, ScopeAttestation } from "./types";
import { observeLocalHostIdentity } from "./host-identity";
import { inspectListeners } from "./inspect-listeners";
import { inspectHostFirewall } from "./inspect-host-firewall";
import { inspectCloudPerimeter } from "./inspect-cloud";
import { aggregateComposite } from "./status";
import { proposeRemediationMarkdown } from "./remediation-proposal";
import type { ListeningSocket } from "./read-only-facade";

export type AttestOptions = {
  /** When set, listener inspection uses fixtures (tests). */
  fixtureListeners?: ListeningSocket[];
  skipWindowsExternalCheck?: boolean;
  includeRemediationProposal?: boolean;
};

export async function attestCurrentObserverHost(
  opts: AttestOptions = {},
): Promise<CompositeAttestation> {
  const host = await observeLocalHostIdentity();
  const listeners = await inspectListeners({
    host,
    sockets: opts.fixtureListeners,
    source: opts.fixtureListeners ? "FIXTURE" : "DIRECT_OBSERVATION",
  });
  const firewall = await inspectHostFirewall({ observer: host });
  const cloud = await inspectCloudPerimeter({ observer: host });

  // Always record Windows external-ops scope when observer is Cursor
  const scopes: ScopeAttestation[] = [listeners, firewall, cloud];
  if (host.hostKind === "CURSOR_CLOUD_AGENT" && !opts.skipWindowsExternalCheck) {
    const winFw = await inspectHostFirewall({
      observer: host,
      targetHostKind: "WINDOWS_LOCAL_RICK",
    });
    scopes.push(winFw);
  }

  return aggregateComposite({
    host,
    scopes,
    notes: [
      "HP-B read-only attestation",
      "REAL_NETWORK_MUTATIONS_EXECUTED=NO",
      "per-scope statuses preserved; composite fail-closed",
    ],
  });
}

export function buildPerimeterReport(
  composite: CompositeAttestation,
  opts?: { includeRemediationProposal?: boolean },
): PerimeterReport {
  const reportId =
    "rpt_" +
    createHash("sha256")
      .update(composite.generatedAt + composite.host.hostId)
      .digest("hex")
      .slice(0, 12);

  let remediation = undefined;
  if (opts?.includeRemediationProposal) {
    remediation = proposeRemediationMarkdown({
      host: composite.host,
      scope: "COMPOSITE",
      title: "Perimeter remediation proposal",
      steps: [
        "Verify Windows Local Rick firewall via human-controlled EXTERNAL_OPS workflow (HP-C if mutation later needed).",
        "Verify cloud SG/NSG denies public 3847/11434 (HP-D if mutation later needed).",
        "Keep Rick/Control Center binds on 127.0.0.1 unless separately authorized under HP-E.",
      ],
    });
  }

  // Scrub any accidental secret-looking keys from notes only (report should be clean)
  const safeNotes = composite.notes.map((n) =>
    n.replace(/(api[_-]?key|secret|password|token)\s*[:=]\s*\S+/gi, "$1=[REDACTED]"),
  );

  return {
    reportId,
    generatedAt: new Date().toISOString(),
    composite: { ...composite, notes: safeNotes },
    remediation,
    authority: {
      HP_A_DESIGN: "APPROVED",
      HP_B_IMPLEMENTATION: "APPROVED",
      HP_C_HOST_FIREWALL_MUTATION: "NOT_AUTHORIZED",
      HP_D_CLOUD_PERIMETER_MUTATION: "NOT_AUTHORIZED",
      HP_E_PUBLIC_REMOTE_EXPOSURE: "NOT_AUTHORIZED",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      AUTHORITY_EXPANSION: "NO",
      NETWORK_MUTATION_AUTHORITY: "NOT_AUTHORIZED",
      REAL_NETWORK_MUTATIONS_EXECUTED: "NO",
    },
  };
}

export function reportContainsSecrets(report: PerimeterReport): boolean {
  const blob = JSON.stringify(report);
  return /(sk-[a-zA-Z0-9]{10,}|api[_-]?key\s*[:=]\s*['\"]?\w{8,})/i.test(blob);
}
