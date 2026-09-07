/**
 * Dependency vulnerability gate for provider activation.
 * Stage 3: classify findings; do not auto major-upgrade.
 */

export type DepSeverity = "CRITICAL" | "HIGH" | "MODERATE" | "LOW";

export type DepFinding = {
  name: string;
  severity: DepSeverity;
  title: string;
  remotelyExploitable?: boolean;
};

export type DepAuditSummary = {
  performed: boolean;
  findings: DepFinding[];
  criticalCount: number;
  highCount: number;
  note: string;
};

/** Parse `npm audit --json` style output (best-effort). */
export function classifyNpmAuditJson(raw: unknown): DepAuditSummary {
  const findings: DepFinding[] = [];
  try {
    const doc = raw as {
      vulnerabilities?: Record<
        string,
        { severity?: string; via?: unknown[]; title?: string }
      >;
      metadata?: { vulnerabilities?: Record<string, number> };
    };
    if (doc.vulnerabilities) {
      for (const [name, v] of Object.entries(doc.vulnerabilities)) {
        const sev = String(v.severity ?? "low").toUpperCase() as DepSeverity;
        const severity: DepSeverity =
          sev === "CRITICAL" || sev === "HIGH" || sev === "MODERATE" || sev === "LOW"
            ? sev
            : "LOW";
        findings.push({
          name,
          severity,
          title: v.title ?? name,
          remotelyExploitable: severity === "CRITICAL",
        });
      }
    }
  } catch {
    return {
      performed: false,
      findings: [],
      criticalCount: 0,
      highCount: 0,
      note: "Failed to parse npm audit JSON",
    };
  }
  return {
    performed: true,
    findings,
    criticalCount: findings.filter((f) => f.severity === "CRITICAL").length,
    highCount: findings.filter((f) => f.severity === "HIGH").length,
    note: "Lockfile required; no model-driven package installation",
  };
}

/**
 * Remotely exploitable CRITICAL deps block provider activation.
 */
export function criticalDependencyBlocksActivation(
  summary: DepAuditSummary,
): { blocked: boolean; reason?: string } {
  const crit = summary.findings.filter(
    (f) => f.severity === "CRITICAL" && f.remotelyExploitable !== false,
  );
  if (crit.length) {
    return {
      blocked: true,
      reason: `CRITICAL dependency findings block provider activation: ${crit.map((c) => c.name).join(", ")}`,
    };
  }
  return { blocked: false };
}
