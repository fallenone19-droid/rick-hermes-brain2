/**
 * Stage 13 — answer gate enforcement.
 * READY_WITH_WARNINGS must preserve warnings; BLOCKED/NEEDS_MORE_RESEARCH cannot produce confident finals.
 */
import type {
  ResearchReadinessStatus,
  ResearchRun,
  ResearchVerificationGate,
} from "@/lib/rick-research/types";
import { formatResearchVerification } from "@/lib/rick-research/verification/format";

export type AnswerGateDecision = {
  allowed: boolean;
  mode:
    | "FULL"
    | "FULL_WITH_WARNINGS"
    | "INSUFFICIENT_EVIDENCE_ONLY"
    | "GAP_ORIENTED"
    | "BLOCKED";
  status: ResearchReadinessStatus;
  mandatoryWarnings: string[];
  reason: string;
};

/**
 * Whether a research-backed answer may be produced from this gate.
 */
export function canProduceResearchAnswer(
  gate: ResearchVerificationGate,
): boolean {
  return (
    gate.status === "READY" ||
    gate.status === "READY_WITH_WARNINGS" ||
    gate.status === "INSUFFICIENT_EVIDENCE"
  );
}

export function decideAnswerGate(
  gate: ResearchVerificationGate,
): AnswerGateDecision {
  switch (gate.status) {
    case "READY":
      return {
        allowed: true,
        mode: "FULL",
        status: gate.status,
        mandatoryWarnings: [],
        reason: "All blocking requirements satisfied",
      };
    case "READY_WITH_WARNINGS":
      return {
        allowed: true,
        mode: "FULL_WITH_WARNINGS",
        status: gate.status,
        mandatoryWarnings: [...gate.mandatoryWarnings],
        reason: "Answerable with mandatory limitations disclosed",
      };
    case "INSUFFICIENT_EVIDENCE":
      return {
        allowed: true,
        mode: "INSUFFICIENT_EVIDENCE_ONLY",
        status: gate.status,
        mandatoryWarnings: [
          "The available evidence does not establish a reliable conclusion.",
          ...gate.mandatoryWarnings,
        ],
        reason: "Only an insufficient-evidence answer is permitted",
      };
    case "NEEDS_MORE_RESEARCH":
      return {
        allowed: false,
        mode: "GAP_ORIENTED",
        status: gate.status,
        mandatoryWarnings: gate.mandatoryWarnings,
        reason:
          "Research is not ready for a confident final answer — report gaps / evidence needs",
      };
    case "BLOCKED":
      return {
        allowed: false,
        mode: "BLOCKED",
        status: gate.status,
        mandatoryWarnings: gate.mandatoryWarnings,
        reason:
          "Research is blocked (e.g. refresh failed / required evidence unavailable)",
      };
    default:
      return {
        allowed: false,
        mode: "BLOCKED",
        status: gate.status,
        mandatoryWarnings: [],
        reason: "Unknown readiness status",
      };
  }
}

const CONFIDENT_PATTERNS =
  /\b(proves?|proven|definitely|guaranteed|the (best|correct) (option|answer|value)|truthProbability|research confidence:\s*\d)/i;

/**
 * Enforce gate against a proposed answer string.
 * Rejects confident finals when not READY; injects mandatory warnings.
 */
export function enforceAnswerGate(
  gate: ResearchVerificationGate,
  proposedAnswer: string,
): {
  ok: boolean;
  output: string;
  decision: AnswerGateDecision;
  rejectedReason?: string;
} {
  const decision = decideAnswerGate(gate);

  if (decision.mode === "BLOCKED") {
    return {
      ok: false,
      decision,
      rejectedReason: decision.reason,
      output: [
        "I can't establish this reliably because required evidence was unavailable or refresh failed.",
        "",
        formatResearchVerification(gate),
        "",
        "Blocking issues:",
        ...gate.blockingIssues.map((b) => `- ${b.message}`),
      ].join("\n"),
    };
  }

  if (decision.mode === "GAP_ORIENTED") {
    if (CONFIDENT_PATTERNS.test(proposedAnswer)) {
      return {
        ok: false,
        decision,
        rejectedReason:
          "Confident final answer rejected — verification status is NEEDS_MORE_RESEARCH",
        output: [
          "Research verification: NEEDS_MORE_RESEARCH",
          "",
          "Rick will not present an established current fact until requirements are met.",
          "",
          "Evidence needs:",
          ...(gate.evidenceNeeds.length
            ? gate.evidenceNeeds.map((n, i) => `${i + 1}. ${n}`)
            : ["- (see blocking issues)"]),
          "",
          formatResearchVerification(gate),
        ].join("\n"),
      };
    }
    return {
      ok: false,
      decision,
      rejectedReason: decision.reason,
      output: [
        "Research is not ready for a confident answer.",
        "",
        formatResearchVerification(gate),
        "",
        "Next evidence needs:",
        ...gate.evidenceNeeds.map((n, i) => `${i + 1}. ${n}`),
      ].join("\n"),
    };
  }

  if (decision.mode === "INSUFFICIENT_EVIDENCE_ONLY") {
    return {
      ok: true,
      decision,
      output: [
        "Research result: INSUFFICIENT_EVIDENCE",
        "",
        "The available public evidence does not establish a reliable conclusion for this question.",
        "",
        ...decision.mandatoryWarnings.map((w) => `Limitation: ${w}`),
        "",
        formatResearchVerification(gate),
      ].join("\n"),
    };
  }

  // FULL or FULL_WITH_WARNINGS
  if (CONFIDENT_PATTERNS.test(proposedAnswer) && decision.mode === "FULL_WITH_WARNINGS") {
    // Allow answer but force warnings
  }

  const warningsBlock =
    decision.mode === "FULL_WITH_WARNINGS"
      ? [
          "",
          "### Mandatory warnings (must not be dropped)",
          ...decision.mandatoryWarnings.map((w) => `- ${w}`),
          ...(gate.nonBlockingWarnings.map((w) => `- ${w.message}`)),
        ]
      : [];

  return {
    ok: true,
    decision,
    output: [proposedAnswer, ...warningsBlock, "", formatResearchVerification(gate)].join(
      "\n",
    ),
  };
}

/**
 * Format a run-level research answer respecting the verification gate.
 */
export function formatGatedResearchAnswer(
  run: ResearchRun,
  proposedBody: string,
): string {
  const gate = run.verification;
  if (!gate) {
    return [
      proposedBody,
      "",
      "(No Stage 13 verification gate attached — treat as unverified completeness.)",
    ].join("\n");
  }
  return enforceAnswerGate(gate, proposedBody).output;
}
