/**
 * Stage 12 — user-visible conflict formatting.
 */
import type { ResearchClaim, ResearchConflict } from "@/lib/rick-research/types";

export function formatResearchConflict(
  conflict: ResearchConflict,
  claimsById?: Map<string, ResearchClaim>,
): string {
  const a = claimsById?.get(conflict.claimAId);
  const b = claimsById?.get(conflict.claimBId);
  const res = conflict.resolutionObject;
  const lines = [
    "Conflict detected",
    "",
    `Topic: ${conflict.subject ?? conflict.category ?? conflict.conflictType ?? "unknown"}`,
    `Type: ${conflict.conflictType ?? "UNKNOWN"}`,
    `Severity: ${conflict.severity ?? "MEDIUM"}`,
    "",
    "Claims:",
    `- ${a?.text ?? conflict.claimAId}`,
    `- ${b?.text ?? conflict.claimBId}`,
    "",
    `Status: ${conflict.status}`,
  ];
  if (res) {
    lines.push("", "Resolution:", res.status, "");
    if (res.preferredClaimIds?.length) {
      const pref = res.preferredClaimIds
        .map((id) => claimsById?.get(id)?.text ?? id)
        .join("; ");
      lines.push(`Preferred / current: ${pref}`);
    }
    if (res.supersededClaimIds?.length) {
      const sup = res.supersededClaimIds
        .map((id) => claimsById?.get(id)?.text ?? id)
        .join("; ");
      lines.push(`Historical / superseded (retained): ${sup}`);
    }
    lines.push("", "Reason:");
    for (const r of res.rationale) lines.push(`- ${r}`);
    if (res.warnings.length) {
      lines.push("", "Warnings:");
      for (const w of res.warnings) lines.push(`- ${w}`);
    }
    if (res.refreshNeeded) lines.push("", "Follow-up: REFRESH_NEEDED");
    if (res.evidenceNeeds?.length) {
      lines.push("Evidence needs:");
      for (const n of res.evidenceNeeds) lines.push(`- ${n}`);
    }
  } else if (conflict.resolution) {
    lines.push("", "Resolution notes:", conflict.resolution);
  }
  lines.push(
    "",
    "Note: Resolution is evidence reconciliation — not a truthProbability or TRUE/FALSE verdict.",
  );
  return lines.join("\n");
}

export function formatConflictsSection(
  conflicts: ResearchConflict[],
  claims: ResearchClaim[] = [],
): string {
  if (!conflicts.length) return "## Conflicts & Resolutions\n\n(none)\n";
  const byId = new Map(claims.map((c) => [c.id, c]));
  return [
    "## Conflicts & Resolutions",
    "",
    ...conflicts.map((c) => formatResearchConflict(c, byId)),
  ].join("\n\n");
}
