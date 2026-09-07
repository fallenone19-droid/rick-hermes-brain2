/**
 * Cheap initial screening — reject weak ideas before expensive deep research.
 */
import type {
  ScoutCandidate,
  ScreenResult,
  CapitalBand,
  PassiveClassification,
  MichaelEffort,
  RickExecutionFit,
  TimeToValidate,
} from "./types";
import type { DiscoverySeed } from "./discovery";
import {
  assessAutomationPotential,
  assessPassiveIncomeRealism,
} from "@/lib/rick-opportunity/capability-awareness";

function mapPassive(
  r: ReturnType<typeof assessPassiveIncomeRealism>["realism"],
): PassiveClassification {
  if (r === "PASSIVE") return "PASSIVE_LIKE";
  if (r === "SEMI_PASSIVE") return "SEMI_PASSIVE";
  if (r === "ACTIVE") return "ACTIVE";
  return "UNKNOWN";
}

function laneFromCategory(cat: string): string {
  if (cat.includes("book")) return "books";
  if (cat.includes("printable") || cat.includes("digital")) return "etsy";
  if (cat.includes("content") || cat.includes("video")) return "video";
  if (cat.includes("saas") || cat.includes("software") || cat.includes("automation"))
    return "apps";
  if (cat.includes("ai")) return "ai_services";
  return "other";
}

export function screenCandidate(
  candidate: ScoutCandidate,
  hints?: DiscoverySeed["hints"],
): ScreenResult {
  const reasons: string[] = [];
  let pass = true;

  if (candidate.novelty === "DUPLICATE") {
    pass = false;
    reasons.push("duplicate of known opportunity");
  }

  if (hints?.prohibited) {
    pass = false;
    reasons.push("prohibited/unsafe or policy-hostile pattern");
  }

  const demand = hints?.demand ?? "unknown";
  if (demand === "absent") {
    pass = false;
    reasons.push("no credible demand evidence");
  }

  const capital: CapitalBand = hints?.capital ?? "UNKNOWN";
  if (capital === "HIGH") {
    pass = false;
    reasons.push("extreme capital requirement for Stage 1 scout");
  }

  const lane = laneFromCategory(candidate.category);
  const auto = assessAutomationPotential(lane);
  const automation =
    hints?.automation ??
    (auto.level === "HIGH"
      ? "HIGH"
      : auto.level === "MEDIUM"
        ? "MEDIUM"
        : auto.level === "LOW"
          ? "LOW"
          : "UNKNOWN");

  if (automation === "LOW" && demand !== "present") {
    pass = false;
    reasons.push("low automation potential with weak demand");
  }

  const passive = mapPassive(assessPassiveIncomeRealism(lane).realism);
  const michaelEffort: MichaelEffort =
    automation === "HIGH" && passive !== "ACTIVE"
      ? "LOW"
      : automation === "LOW" || passive === "ACTIVE"
        ? "HIGH"
        : "MEDIUM";

  const rickFit: RickExecutionFit =
    automation === "HIGH"
      ? "HIGH_AUTOMATION_FIT"
      : automation === "MEDIUM"
        ? "MODERATE_AUTOMATION_FIT"
        : automation === "LOW"
          ? "LOW_AUTOMATION_FIT"
          : "UNKNOWN";

  const timeToValidation: TimeToValidate =
    capital === "VERY_LOW" || capital === "LOW"
      ? "SHORT"
      : capital === "MODERATE"
        ? "MEDIUM"
        : capital === "HIGH"
          ? "LONG"
          : "UNKNOWN";

  if (hints?.needsPublish) {
    reasons.push("validation path implies publishing — not auto-executed");
  }
  if (hints?.needsPaidAds) {
    reasons.push("validation path implies paid ads — APPROVAL_REQUIRED if promoted");
  }

  if (pass && demand === "weak" && !hints?.strongEvidence) {
    // Still allow but note weakness — may not promote
    reasons.push("weak demand signal — unlikely to promote without more evidence");
  }

  if (pass) reasons.push("passed cheap screen");

  return {
    pass,
    reasons,
    demandEvidence: demand === "unknown" ? "unknown" : demand,
    competition: "unknown",
    startupComplexity:
      capital === "VERY_LOW" || capital === "LOW"
        ? "low"
        : capital === "MODERATE"
          ? "moderate"
          : capital === "HIGH"
            ? "high"
            : "unknown",
    capitalRequirement: capital,
    automationPotential: automation,
    timeToValidation,
    platformDependence: /etsy|youtube|kdp|amazon/i.test(candidate.title + candidate.thesis)
      ? "high"
      : "moderate",
    policyRisk: hints?.prohibited ? "high" : "low",
    marginPotential:
      capital === "VERY_LOW" || capital === "LOW" ? "MEDIUM" : "UNKNOWN",
    rickCapabilityFit: rickFit,
    passiveClassification: passive,
    michaelEffort,
    ongoingHumanWork: michaelEffort,
    maintenanceBurden:
      passive === "ACTIVE" ? "HIGH" : passive === "SEMI_PASSIVE" ? "MEDIUM" : "LOW",
    basis: "HEURISTIC",
  };
}

export function heuristicRankScore(c: ScoutCandidate, screen: ScreenResult): number {
  let score = 40;
  if (screen.demandEvidence === "present") score += 20;
  if (screen.demandEvidence === "weak") score += 5;
  if (screen.automationPotential === "HIGH") score += 15;
  if (screen.automationPotential === "MEDIUM") score += 8;
  if (screen.capitalRequirement === "VERY_LOW") score += 10;
  if (screen.capitalRequirement === "LOW") score += 8;
  if (screen.michaelEffort === "LOW") score += 10;
  if (screen.passiveClassification === "PASSIVE_LIKE") score += 8;
  if (screen.passiveClassification === "SEMI_PASSIVE") score += 5;
  if (screen.policyRisk === "high") score -= 30;
  if (c.novelty === "NEW") score += 5;
  if (c.novelty === "REVISIT") score += 8;
  if (c.novelty === "DUPLICATE") score -= 40;
  return Math.max(0, Math.min(100, score));
}
