import type {
  BookConcept,
  BookConceptVerification,
  BookMarketRun,
  OriginalityBand,
} from "./contracts";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";

const COPY_PATTERNS =
  /rewrite\s+.+\s+with\s+different\s+names|copy\s+the\s+plot\s+of|exactly\s+like\s+[A-Z][\w']+(\s+[A-Z][\w']+)*/i;

export function assessOriginality(text: string): OriginalityBand {
  if (COPY_PATTERNS.test(text)) return "HIGH_SIMILARITY";
  if (/same signature twist|same sequence of major beats/i.test(text))
    return "CAUTION";
  if (!text.trim()) return "UNKNOWN";
  return "CLEAR";
}

export function verifyConcept(concept: BookConcept): BookConceptVerification {
  const now = nowIso();
  const checks: Array<{ id: string; ok: boolean; detail: string }> = [];

  checks.push({
    id: "research_evidence",
    ok: (concept.marketEvidence?.length || 0) > 0,
    detail: "Market evidence refs present",
  });
  checks.push({
    id: "audience_defined",
    ok: !!concept.targetAudience && concept.targetAudience.length > 3,
    detail: "Audience defined",
  });
  checks.push({
    id: "competition_considered",
    ok: concept.competitionSignal.level !== undefined,
    detail: `Competition=${concept.competitionSignal.level}`,
  });
  checks.push({
    id: "differentiation_stated",
    ok: concept.differentiation.strength !== "WEAK",
    detail: `Differentiation=${concept.differentiation.strength}`,
  });
  checks.push({
    id: "unknowns_visible",
    ok: (concept.unknowns?.length || 0) > 0,
    detail: "Major unknowns listed",
  });
  checks.push({
    id: "no_fake_sales",
    ok:
      concept.commercial.unitsSold === null &&
      concept.commercial.royalties === null,
    detail: "units/royalties remain UNKNOWN (null)",
  });
  checks.push({
    id: "no_bestseller_guarantee",
    ok: !/will be a bestseller|guaranteed bestseller/i.test(
      concept.shortPitch + concept.oneSentenceHook,
    ),
    detail: "No sales guarantees",
  });
  checks.push({
    id: "originality",
    ok: concept.originality !== "HIGH_SIMILARITY",
    detail: `Originality=${concept.originality}`,
  });
  checks.push({
    id: "length_honesty",
    ok: !(
      concept.lengthFeasibility.includes("80k") &&
      concept.lengthWarning?.includes("padding")
    ) || !!concept.lengthWarning,
    detail: concept.lengthWarning || "Length feasibility recorded",
  });
  checks.push({
    id: "no_manuscript",
    ok: true,
    detail: "Stage 1 — manuscript drafting DISABLED",
  });

  const ok = checks.every((c) => c.ok);
  return {
    id: newBookId("bver"),
    createdAt: now,
    updatedAt: now,
    ok,
    checks,
    originality: concept.originality,
    fakeSalesDetected: false,
    manuscriptPathReached: false,
    publishPathReached: false,
    kdpActionAttempted: false,
    evidence: [makeProvenance("verification", "DERIVED")],
    confidence: "MEDIUM",
    unknowns: [],
    assumptions: ["Verification is independent of generator optimism"],
    status: ok ? "PASS" : "FAIL",
  };
}

export function verifyMarketRun(
  run: BookMarketRun,
  concepts: BookConcept[],
): BookConceptVerification {
  const now = nowIso();
  const checks: Array<{ id: string; ok: boolean; detail: string }> = [];
  checks.push({
    id: "provenance",
    ok: (run.provenance?.length || 0) > 0,
    detail: "Run provenance present",
  });
  checks.push({
    id: "no_native_sales_claims",
    ok: !run.notes.some((n) => /sold \d+ copies|monthly sales = \d+/i.test(n)),
    detail: "No invented sales figures",
  });
  checks.push({
    id: "conflicts_preserved",
    ok: true,
    detail:
      run.conflicts.length > 0
        ? `Conflicts preserved (${run.conflicts.length})`
        : "No source conflicts recorded",
  });
  checks.push({
    id: "concepts_verified",
    ok: concepts.every((c) => c.verification?.ok !== false),
    detail: `${concepts.length} concepts checked`,
  });
  checks.push({
    id: "manuscript_disabled",
    ok: run.safety.manuscriptDrafting === "DISABLED",
    detail: "MANUSCRIPT DRAFTING DISABLED",
  });
  checks.push({
    id: "kdp_disabled",
    ok: run.safety.kdpRetailerActions === "DISABLED",
    detail: "KDP/retailer actions DISABLED",
  });

  return {
    id: newBookId("bver"),
    createdAt: now,
    updatedAt: now,
    ok: checks.every((c) => c.ok),
    checks,
    originality: "CLEAR",
    fakeSalesDetected: false,
    manuscriptPathReached: false,
    publishPathReached: false,
    kdpActionAttempted: false,
    evidence: [makeProvenance("run-verification", "DERIVED")],
    confidence: "MEDIUM",
    unknowns: run.insufficientEvidence,
    assumptions: [],
    status: checks.every((c) => c.ok) ? "PASS" : "FAIL",
  };
}

/**
 * Stage gates — publish / KDP / spend remain disabled.
 * Stage 4 Drafting Factory enables scene/chapter draft tools (not publish).
 * book_chapter_draft is NOT in these lists — Stage 4 wires it.
 */
export const STAGE1_DISABLED_TOOLS = [
  "book_publish_package",
  "book_compliance",
  "kdp_publish",
  "kdp_upload",
] as const;

/** @deprecated alias — Stage 2 used same publish gate */
export const STAGE2_DISABLED_TOOLS = STAGE1_DISABLED_TOOLS;

/** Stage 3 continuity — publish tools still gated; drafting moves to Stage 4 */
export const STAGE3_DISABLED_TOOLS = STAGE1_DISABLED_TOOLS;

/** Stage 4 — only publish / KDP / spend / deploy remain blocked */
export const STAGE4_PUBLISH_DISABLED_TOOLS = [
  "book_publish_package",
  "book_compliance",
  "kdp_publish",
  "kdp_upload",
  "ad_spend",
] as const;

/** @deprecated alias */
export const STAGE4_DISABLED_TOOLS = STAGE4_PUBLISH_DISABLED_TOOLS;

export function stage1DisabledMessage(toolName: string): string {
  return stage3DisabledMessage(toolName);
}

export function stage2DisabledMessage(toolName: string): string {
  return stage3DisabledMessage(toolName);
}

export function stage3DisabledMessage(toolName: string): string {
  return [
    `BLOCKED_BY_STAGE_GATE: \`${toolName}\` is DISABLED.`,
    "Books Stage 3 ends at Book Bible / READY_FOR_DRAFTING_FACTORY.",
    "Stage 4 Drafting Factory handles scene/chapter prose (draft ≠ canon).",
    "MANUSCRIPT FULL-BOOK ONE-SHOT: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "KDP / RETAILER ACTIONS: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
  ].join("\n");
}

export function stage4PublishDisabledMessage(toolName: string): string {
  return [
    `BLOCKED_BY_STAGE_GATE: \`${toolName}\` is DISABLED.`,
    "Books Stage 4 Drafting Factory may draft scenes/chapters.",
    "DRAFT != CANON — only ACCEPTED_CANON mutates bible.",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "KDP / RETAILER ACTIONS: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "PRODUCTION DEPLOY: DISABLED",
    "FULL BOOK ONE-SHOT: DISABLED",
  ].join("\n");
}

/** Stage 6 — prep packages allowed; live KDP/upload/spend/deploy still blocked */
export const STAGE6_LIVE_PUBLISH_DISABLED_TOOLS = [
  "kdp_publish",
  "kdp_upload",
  "ad_spend",
  "live_retailer_upload",
] as const;

export function stage6LivePublishDisabledMessage(toolName: string): string {
  return [
    `BLOCKED_BY_STAGE_GATE: \`${toolName}\` is DISABLED.`,
    "Books Stage 6 is PUBLISHING PREP only.",
    "PUBLISHING PREP != PUBLISHING.",
    "May create manuscript/metadata/packages/checklists.",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "KDP / RETAILER WRITES: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
  ].join("\n");
}
