/**
 * Stage 13 — human-readable verification summaries.
 * Prefer counts over fake confidence percentages.
 */
import type { ResearchVerificationGate } from "@/lib/rick-research/types";

export function formatResearchVerification(
  gate: ResearchVerificationGate,
): string {
  const c = gate.coverage;
  const lines = [
    "Research verification",
    "",
    `Status:`,
    gate.status,
    "",
    `Critical questions:`,
    `${c.criticalCovered} / ${c.criticalTotal} covered`,
    "",
    `Primary-source requirements:`,
    `${c.primarySourceRequirementsMet} / ${c.primarySourceRequirementsTotal} met`,
    "",
    `Evidence requirements:`,
    `${c.requirementsMet} / ${c.requirementsTotal} met`,
  ];

  if (gate.conflictSummary) {
    const s = gate.conflictSummary;
    lines.push(
      "",
      "Conflicts:",
      `${s.resolved} resolved`,
      s.likelyResolved ? `${s.likelyResolved} likely resolved` : "",
      s.unresolvedHigh ? `${s.unresolvedHigh} high-severity unresolved` : "",
      s.unresolvedNonBlocking
        ? `${s.unresolvedNonBlocking} non-blocking unresolved`
        : "",
    );
  }

  if (gate.mandatoryWarnings.length || gate.nonBlockingWarnings.length) {
    lines.push("", "Remaining limitations:");
    for (const w of gate.mandatoryWarnings) lines.push(w);
    for (const w of gate.nonBlockingWarnings.slice(0, 8)) {
      lines.push(w.message);
    }
  }

  if (gate.blockingIssues.length) {
    lines.push("", "Blocking issues:");
    for (const b of gate.blockingIssues.slice(0, 10)) {
      lines.push(`- [${b.type}] ${b.message}`);
    }
  }

  if (gate.evidenceNeeds.length) {
    lines.push("", "Evidence needs:");
    gate.evidenceNeeds.slice(0, 8).forEach((n, i) => {
      lines.push(`${i + 1}. ${n}`);
    });
  }

  if (gate.unresolvedCriticalUnknowns.length) {
    lines.push("", "Critical unknowns retained:");
    for (const u of gate.unresolvedCriticalUnknowns.slice(0, 6)) {
      lines.push(`- ${u}`);
    }
  }

  lines.push(
    "",
    `Verified at: ${gate.verifiedAt}`,
    `Basis: ${gate.basis}`,
    "",
    "Note: readiness status is not a truthProbability or answer-accuracy percentage.",
  );

  return lines.filter((l) => l != null).join("\n");
}

export function formatVerificationMarkdownSection(
  gate: ResearchVerificationGate,
): string {
  const c = gate.coverage;
  const lines = [
    "## Research Verification",
    "",
    `**Status:** ${gate.status}`,
    "",
    `- Critical questions covered: ${c.criticalCovered} / ${c.criticalTotal}`,
    `- Primary-source requirements: ${c.primarySourceRequirementsMet} / ${c.primarySourceRequirementsTotal}`,
    `- Evidence requirements: ${c.requirementsMet} / ${c.requirementsTotal}`,
    `- Verified at: ${gate.verifiedAt}`,
    `- Basis: ${gate.basis}`,
  ];

  if (gate.runUpdatedAtAtVerification) {
    lines.push(`- Run updatedAt at verification: ${gate.runUpdatedAtAtVerification}`);
  }

  if (gate.blockingIssues.length) {
    lines.push("", "### Blocking issues", "");
    for (const b of gate.blockingIssues) {
      lines.push(`- **${b.type}** (${b.severity}): ${b.message}`);
    }
  }

  if (gate.nonBlockingWarnings.length || gate.mandatoryWarnings.length) {
    lines.push("", "### Warnings", "");
    for (const w of gate.mandatoryWarnings) lines.push(`- ${w}`);
    for (const w of gate.nonBlockingWarnings) {
      lines.push(`- ${w.message}`);
    }
  }

  if (gate.unresolvedCriticalUnknowns.length) {
    lines.push("", "### Critical unknowns", "");
    for (const u of gate.unresolvedCriticalUnknowns) {
      lines.push(`- ${u}`);
    }
  }

  if (gate.evidenceNeeds.length) {
    lines.push("", "### Evidence needs", "");
    gate.evidenceNeeds.forEach((n, i) => lines.push(`${i + 1}. ${n}`));
  }

  lines.push(
    "",
    "> Verification measures requirement coverage — not objective truth probability.",
    "",
  );

  return lines.join("\n");
}
