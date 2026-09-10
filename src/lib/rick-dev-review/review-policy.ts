/**
 * Review policy — version + human-gate rules.
 * AI cannot override forceHumanReview gates.
 */
import type { RoadmapStage, StageSpec } from "@/lib/rick-dev-orchestrator/contracts";
import { REVIEW_POLICY_VERSION } from "./contracts";

export { REVIEW_POLICY_VERSION };

const FORCE_HUMAN_PATTERN =
  /\bmoney\b|\bpublish\b|\bdeploy\b|\bexternal\b|\bsecurity\b|\bhardware\b|\bmeta\b|\betsy\b|\bcredential\b|\btraining\b|\boauth\b|\bspend\b|\bkdp\b|\b200b\b|\bself-mod\b/i;

/**
 * Stages that may be decided by automated review (when explicitly allowed).
 * Default false — fail closed.
 */
export function automatedReviewAllowed(
  stage: Pick<
    RoadmapStage,
    "id" | "name" | "lane" | "moneyGate" | "hardwareGate" | "externalSetupGate" | "notes"
  > & {
    automatedReviewAllowed?: boolean;
    requiresHumanReview?: boolean;
  },
  stageSpec?: StageSpec | null,
): boolean {
  if (forceHumanReview(stage, stageSpec)) return false;
  if (stageSpec?.automatedReviewAllowed === false) return false;
  if (stage.automatedReviewAllowed === false) return false;
  if (stageSpec?.automatedReviewAllowed === true) return true;
  if (stage.automatedReviewAllowed === true) return true;
  return false;
}

/**
 * Mandatory human review — cannot be overridden by provider APPROVE.
 */
export function forceHumanReview(
  stage: Pick<
    RoadmapStage,
    "id" | "name" | "lane" | "moneyGate" | "hardwareGate" | "externalSetupGate" | "notes"
  > & {
    requiresHumanReview?: boolean;
    reviewAfter?: boolean;
    automatedReviewAllowed?: boolean;
  },
  stageSpec?: StageSpec | null,
): boolean {
  if (stage.requiresHumanReview === true) return true;
  if (stageSpec?.requiresHumanReview === true) return true;
  if (stage.moneyGate) return true;
  if (stage.hardwareGate) return true;
  if (stage.externalSetupGate) return true;
  const lane = String(stage.lane || "");
  if (["etsy", "meta", "security"].includes(lane)) return true;

  // Explicit automatedReviewAllowed wins over name/id heuristics
  // (e.g. "Publishing Prep" must not false-positive on /publish/).
  // Hard gates above (money/hardware/external/requiresHuman) still force human.
  if (
    stageSpec?.automatedReviewAllowed === true ||
    stage.automatedReviewAllowed === true
  ) {
    return false;
  }

  // Do NOT scan notes — notes often say "money/publish/deploy remain gated"
  // and would false-positive force human on safe internal stages.
  // Also ignore goal/forbidden wording that only documents DISABLED gates.
  const goal = String(stageSpec?.goal || "");
  const goalClean = goal
    .replace(/remain\s+(DISABLED|off|gated)[^.]*\.?/gi, "")
    // Include \bno\b so out-of-scope lists ("no ... spending/publishing") do not false-positive.
    .replace(/\b(DISABLED|forbidden|never|not|no)\b[^.]*\b(publish|kdp|spend|spending|deploy|money|oauth|credential|ads?)[^.]*\.?/gi, "")
    // Aspirational "future monetization" wording is not a live money/meta action.
    .replace(/\bfuture\s+monetization\b/gi, "future-revenue-experiments");
  const blob = `${stage.id} ${stage.name} ${lane} ${goalClean}`
    .replace(/publishing\s*prep/gi, "package-prep")
    .replace(/publish(ing)?[- ]?ready/gi, "package-ready");
  return FORCE_HUMAN_PATTERN.test(blob);
}
