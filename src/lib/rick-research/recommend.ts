import type { OpportunityCard } from "@/lib/rick-research/types";

/** Human recommendation from a scored card — never starts a factory. */
export function makeRecommendation(
  partial: Omit<OpportunityCard, "recommendation" | "createdAt">,
): OpportunityCard {
  const get = (dim: string) =>
    partial.dimensions.find((d) => d.dimension === dim);
  const demand = get("demand");
  const competition = get("competition");
  const spinoff = get("book_spinoff");
  const rpm = get("rpm_potential");

  const lines: string[] = [];
  lines.push(
    `Long-term score ${partial.longTermScore}/10 [${partial.longTermScoreBasis.basis}] (${partial.confidence} confidence).`,
  );

  if ((demand?.score ?? 0) >= 6 && (spinoff?.score ?? 0) >= 6) {
    lines.push(
      "Worth deeper research and a Phase-gated plan — strong series/book-spinoff shape.",
    );
  } else if ((demand?.score ?? 0) < 5) {
    lines.push(
      "Demand evidence is weak; gather more sources before any factory ask.",
    );
  } else {
    lines.push(
      "Mixed signals — refine the niche question and re-run research.",
    );
  }

  if ((competition?.score ?? 0) >= 7) {
    lines.push(
      "Competition looks high; differentiate on character IP or format before scaling.",
    );
  }
  if ((rpm?.score ?? 0) <= 4) {
    lines.push(
      "Direct RPM may be constrained (esp. kids policies) — plan merch/book lanes separately.",
    );
  }

  lines.push(
    "STRAY guard: this recommendation does NOT start Book/Video/Etsy factories. Phase 2 ends at scored advice.",
  );

  if (partial.warnings.length) {
    lines.push(`Warnings: ${partial.warnings.join(" ")}`);
  }

  return {
    ...partial,
    recommendation: lines.join(" "),
    createdAt: new Date().toISOString(),
  };
}

/** Format card into the locked SPEC text shape. */
export function formatOpportunityCard(card: OpportunityCard): string {
  const dim = (id: string) =>
    card.dimensions.find((d) => d.dimension === id)?.label ?? "Unknown";
  return [
    `NICHE: ${card.niche}`,
    card.lane ? `LANE: ${card.lane}` : null,
    `DEMAND: ${dim("demand")}`,
    `COMPETITION: ${dim("competition")}`,
    `PRODUCTION COST: ${dim("production_cost")}`,
    `RPM POTENTIAL: ${dim("rpm_potential")}`,
    `REPEATABILITY: ${dim("repeatability")}`,
    `IP POTENTIAL: ${dim("ip_potential")}`,
    `MERCHANDISING: ${dim("merchandising")}`,
    `BOOK SPINOFF: ${dim("book_spinoff")}`,
    `LONG TERM SCORE: ${card.longTermScore}/10 [${card.longTermScoreBasis.basis}]`,
    `LONG TERM (0-1): ${card.longTermScoreBasis.value.toFixed(2)} basis=${card.longTermScoreBasis.basis}`,
    `CONFIDENCE: ${card.confidence}`,
    "",
    `RECOMMENDATION: ${card.recommendation}`,
    card.warnings.length ? `WARNINGS: ${card.warnings.join(" | ")}` : null,
    "",
    "SOURCES:",
    ...card.sources.map(
      (s) =>
        `- [${s.credibility}] ${s.name}${s.url ? ` <${s.url}>` : ""}${s.notes ? ` — ${s.notes}` : ""}`,
    ),
  ]
    .filter((line) => line != null)
    .join("\n");
}

/** Compare two cards without starting factories. */
export function compareOpportunities(
  a: OpportunityCard,
  b: OpportunityCard,
): string {
  const winner =
    a.longTermScore === b.longTermScore
      ? "TIE"
      : a.longTermScore > b.longTermScore
        ? a.niche
        : b.niche;
  return [
    `COMPARE: "${a.niche}" (${a.longTermScore}/10) vs "${b.niche}" (${b.longTermScore}/10)`,
    `WINNER (score only): ${winner}`,
    `A confidence=${a.confidence}; B confidence=${b.confidence}`,
    "No factory started. Use research_run for deeper evidence on the winner.",
  ].join("\n");
}
