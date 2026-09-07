/**
 * Stage 8 — user-visible research plan formatting.
 * Does not declare opportunity winners or guaranteed revenue.
 */
import type { ResearchPlan, SubquestionCoverage } from "@/lib/rick-research/types";

export function formatResearchPlan(plan: ResearchPlan): string {
  const critical = plan.subquestions.filter(
    (s) => s.priority === "CRITICAL" || s.priority === "HIGH",
  );
  const available = plan.capabilityBindings
    .filter((b) => b.status === "AVAILABLE")
    .map((b) => b.desired);
  const unavailable = plan.capabilityBindings.filter(
    (b) => b.status === "UNAVAILABLE",
  );

  const lines = [
    `Research plan`,
    ``,
    `Goal:`,
    plan.goal,
    ``,
    `Normalized goal:`,
    plan.normalizedGoal,
    ``,
    `Purpose: ${plan.purpose}`,
    `Status: ${plan.status}`,
    `Method: ${plan.method}`,
    ``,
    `Critical questions:`,
    ...critical.map(
      (s, i) =>
        `${i + 1}. [${s.priority}] ${s.question}${
          s.status === "BLOCKED" ? " (BLOCKED)" : ""
        }`,
    ),
    ``,
    `Evidence targets:`,
    ...plan.evidenceRequirements.map((r) => `- [${r.purpose}] ${r.description}`),
    ``,
    `Available capabilities:`,
    available.length ? available.join("\n") : "(none live for this mode)",
    ``,
    `Unavailable / fallback:`,
    ...(unavailable.length
      ? unavailable.map(
          (u) =>
            `- ${u.desired}: UNAVAILABLE` +
            (u.executionCapability
              ? `\n  fallback execution: ${u.executionCapability}`
              : "") +
            (u.fallbackReason ? `\n  ${u.fallbackReason}` : ""),
        )
      : ["- (none)"]),
    ``,
    `Budget: maxSubquestions=${plan.budget.maxSubquestions ?? "?"} maxQueries=${plan.budget.maxQueries ?? "?"} maxPages=${plan.budget.maxPages ?? "?"}`,
    `Planned queries: ${plan.plannedQueries.length}`,
    ``,
    plan.criticalUnknowns.length
      ? `Critical unknowns:\n${plan.criticalUnknowns.map((u) => `- ${u.question}: ${u.reason}`).join("\n")}`
      : null,
    plan.userConstraints.length
      ? `User constraints:\n${plan.userConstraints.map((c) => `- ${c.text}`).join("\n")}`
      : null,
    plan.assumptions.length
      ? `Assumptions:\n${plan.assumptions.map((a) => `- [${a.status}] ${a.text}`).join("\n")}`
      : null,
    plan.warnings.length
      ? `Warnings:\n${plan.warnings.map((w) => `- ${w}`).join("\n")}`
      : null,
    ``,
    `Note: This plan organizes investigation. It does not select a business winner or prove revenue.`,
  ];
  return lines.filter((l) => l != null).join("\n");
}

export function formatSubquestionCoverage(
  coverage: SubquestionCoverage[],
  plan: ResearchPlan,
): string {
  if (!coverage.length) return "No subquestion coverage recorded.";
  return coverage
    .map((c) => {
      const sq = plan.subquestions.find((s) => s.id === c.subquestionId);
      return `- ${sq?.question ?? c.subquestionId}: ${c.coverage}` +
        (c.notes?.length ? ` (${c.notes.join("; ")})` : "");
    })
    .join("\n");
}
