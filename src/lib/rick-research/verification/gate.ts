/**
 * Stage 13 — ResearchVerificationGate: plan vs actual → answer readiness.
 * Deterministic baseline. Not a truthProbability engine.
 */
import type {
  AnswerabilityAssessment,
  ConflictVerificationSummary,
  ResearchConflict,
  ResearchCoverageAssessment,
  ResearchGap,
  ResearchPlan,
  ResearchReadinessStatus,
  ResearchRun,
  ResearchVerificationGate,
  ResearchVerificationIssue,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import { countDistinctSources } from "@/lib/rick-research/synthesis/synthesize";
import {
  assessSubquestionCoverage,
  isSubquestionSufficientlyCovered,
  isSubquestionStronglyCovered,
} from "@/lib/rick-research/verification/coverage";
import { evaluateAllRequirements } from "@/lib/rick-research/verification/requirements";

export type VerifyResearchOpts = {
  /** Cap Stage 13 follow-up attempts (default/max 1). */
  followUpAttempts?: number;
  /** Force re-verify even if existing gate looks current. */
  force?: boolean;
};

function issue(
  type: ResearchVerificationIssue["type"],
  severity: ResearchVerificationIssue["severity"],
  message: string,
  extra: Partial<ResearchVerificationIssue> = {},
): ResearchVerificationIssue {
  return {
    id: newResearchId("vissue"),
    type,
    severity,
    message,
    ...extra,
  };
}

function normalizeConflictStatus(status: ResearchConflict["status"]): string {
  if (status === "resolved") return "RESOLVED";
  if (status === "unresolved") return "UNRESOLVED";
  return status;
}

function summarizeConflicts(
  conflicts: ResearchConflict[],
): ConflictVerificationSummary {
  let resolved = 0;
  let likelyResolved = 0;
  let unresolvedHigh = 0;
  let unresolvedNonBlocking = 0;
  let notActuallyConflicting = 0;

  for (const c of conflicts) {
    const st = normalizeConflictStatus(c.status);
    if (st === "RESOLVED") resolved++;
    else if (st === "LIKELY_RESOLVED") likelyResolved++;
    else if (st === "NOT_ACTUALLY_CONFLICTING") notActuallyConflicting++;
    else if (
      st === "UNRESOLVED" ||
      st === "DETECTED" ||
      st === "INSUFFICIENT_EVIDENCE"
    ) {
      const isForecast = c.conflictType === "FORECAST";
      const high = c.severity === "HIGH" || (!c.severity && !isForecast);
      if (isForecast || c.severity === "LOW") unresolvedNonBlocking++;
      else if (high) unresolvedHigh++;
      else unresolvedNonBlocking++;
    }
  }

  return {
    resolved,
    likelyResolved,
    unresolvedHigh,
    unresolvedNonBlocking,
    notActuallyConflicting,
  };
}

function capabilityLimitations(plan: ResearchPlan): string[] {
  const out: string[] = [];
  for (const b of plan.capabilityBindings ?? []) {
    if (b.status === "UNAVAILABLE" || b.status === "PARTIAL") {
      out.push(
        b.fallbackReason ??
          `Capability ${b.desired} ${b.status.toLowerCase()} — public-web fallback may apply`,
      );
    }
  }
  return out;
}

function buildGaps(
  blocking: ResearchVerificationIssue[],
  warnings: ResearchVerificationIssue[],
  unmetRequired: { id: string; purpose: string; description: string }[],
): ResearchGap[] {
  const gaps: ResearchGap[] = [];
  for (const u of unmetRequired) {
    gaps.push({
      id: newResearchId("gap"),
      description: u.description,
      purpose: u.purpose as ResearchGap["purpose"],
      relatedRequirementIds: [u.id],
      suggestedEvidenceNeeds: [
        u.purpose === "PRICING" || u.purpose === "POLICY"
          ? "Current official documentation for this purpose"
          : u.purpose === "CUSTOMER_PAIN"
            ? "At least 2 firsthand/community sources"
            : `Evidence satisfying: ${u.description}`,
      ],
      blocking: true,
    });
  }
  for (const b of blocking) {
    if (b.type === "UNRESOLVED_HIGH_SEVERITY_CONFLICT") {
      gaps.push({
        id: newResearchId("gap"),
        description: b.message,
        relatedConflictIds: b.relatedConflictIds,
        suggestedEvidenceNeeds: [
          "Additional authoritative evidence to reconcile the conflict",
        ],
        blocking: true,
      });
    }
  }
  for (const w of warnings) {
    if (w.type === "CAPABILITY_UNAVAILABLE") {
      gaps.push({
        id: newResearchId("gap"),
        description: w.message,
        suggestedEvidenceNeeds: [
          "Marketplace-native metrics (unavailable via public web)",
        ],
        blocking: false,
      });
    }
  }
  return gaps;
}

/**
 * Detect whether an existing gate is stale relative to run.updatedAt.
 */
export function isVerificationStale(
  gate: ResearchVerificationGate | undefined,
  run: ResearchRun,
): boolean {
  if (!gate) return true;
  if (!gate.runUpdatedAtAtVerification) return false;
  if (!run.updatedAt) return false;
  return gate.runUpdatedAtAtVerification !== run.updatedAt;
}

/**
 * Core Stage 13 verification — deterministic.
 * completed run status ≠ READY.
 */
export function verifyResearchRun(
  run: ResearchRun,
  opts: VerifyResearchOpts = {},
): ResearchVerificationGate {
  const plan = run.researchPlan;
  const blockingIssues: ResearchVerificationIssue[] = [];
  const nonBlockingWarnings: ResearchVerificationIssue[] = [];
  const mandatoryWarnings: string[] = [];
  const evidenceNeeds: string[] = [];
  const unresolvedCriticalUnknowns: string[] = [];
  const unresolvedHighSeverityConflicts: string[] = [];

  const subqCoverage = assessSubquestionCoverage(run, plan);
  const requirementResults = plan
    ? evaluateAllRequirements(run, plan)
    : [];

  // Critical vs optional subquestions
  const critical = subqCoverage.filter(
    (s) => s.priority === "CRITICAL" || s.priority === "HIGH",
  );
  const optional = subqCoverage.filter(
    (s) => s.priority === "MEDIUM" || s.priority === "LOW",
  );
  const criticalCovered = critical.filter((s) =>
    isSubquestionStronglyCovered(s.status) ||
    (s.status === "PARTIAL" && s.priority === "HIGH"),
  ).length;
  const optionalCovered = optional.filter((s) =>
    isSubquestionSufficientlyCovered(s.status),
  ).length;

  for (const s of critical) {
    if (s.status === "UNANSWERED" || s.status === "WEAK") {
      blockingIssues.push(
        issue(
          "MISSING_CRITICAL_SUBQUESTION",
          "BLOCKING",
          `Critical/high subquestion not sufficiently covered: ${s.question}`,
          { relatedSubquestionIds: [s.subquestionId] },
        ),
      );
      evidenceNeeds.push(`Evidence for: ${s.question}`);
    } else if (s.status === "PARTIAL" && s.priority === "CRITICAL") {
      nonBlockingWarnings.push(
        issue(
          "OTHER",
          "WARNING",
          `Critical subquestion only partially covered: ${s.question}`,
          { relatedSubquestionIds: [s.subquestionId] },
        ),
      );
    }
    if (s.coverageKind === "SEARCH_ONLY" && s.priority === "CRITICAL") {
      blockingIssues.push(
        issue(
          "SEARCH_ONLY_SUPPORT",
          "BLOCKING",
          `Critical finding relies on search snippets only: ${s.question}`,
          { relatedSubquestionIds: [s.subquestionId], relatedEvidenceIds: s.evidenceIds },
        ),
      );
    }
  }

  // Optional unanswered → warning only
  for (const s of optional) {
    if (s.status === "UNANSWERED") {
      nonBlockingWarnings.push(
        issue(
          "OTHER",
          "INFO",
          `Optional (${s.priority}) subquestion unanswered: ${s.question}`,
          { relatedSubquestionIds: [s.subquestionId] },
        ),
      );
    }
  }

  // Requirements
  let requirementsMet = 0;
  let requirementsTotal = 0;
  let primaryTotal = 0;
  let primaryMet = 0;
  const unmetRequired: { id: string; purpose: string; description: string }[] =
    [];

  for (const r of requirementResults) {
    if (r.status === "NOT_APPLICABLE") continue;
    requirementsTotal++;
    if (r.status === "MET") requirementsMet++;

    const wantsPrimary =
      plan?.stopCriteria.requirePrimarySourceFor?.includes(r.purpose) ||
      r.warnings.includes("MISSING_REQUIRED_PRIMARY_SOURCE");
    if (wantsPrimary || /primary|official/i.test(r.description)) {
      primaryTotal++;
      if (r.status === "MET") primaryMet++;
    }

    if (r.required && (r.status === "UNMET" || r.status === "PARTIAL")) {
      unmetRequired.push({
        id: r.requirementId,
        purpose: r.purpose,
        description: r.description,
      });
      const type = r.warnings.includes("MISSING_REQUIRED_PRIMARY_SOURCE")
        ? "MISSING_REQUIRED_PRIMARY_SOURCE"
        : r.warnings.includes("STALE_CRITICAL_EVIDENCE")
          ? "STALE_CRITICAL_EVIDENCE"
          : r.warnings.includes("SEARCH_ONLY_SUPPORT")
            ? "SEARCH_ONLY_SUPPORT"
            : r.warnings.includes("INSUFFICIENT_DISTINCT_SOURCES")
              ? "INSUFFICIENT_DISTINCT_SOURCES"
              : r.warnings.includes("LOW_SOURCE_CREDIBILITY")
                ? "LOW_SOURCE_CREDIBILITY"
                : r.warnings.includes("LOW_EVIDENCE_QUALITY")
                  ? "LOW_EVIDENCE_QUALITY"
                  : r.warnings.includes("FIXTURE") ||
                      r.warnings.some((w) => /fixture/i.test(w))
                    ? "FIXTURE_CONTAMINATION"
                    : "OTHER";
      blockingIssues.push(
        issue(
          type as ResearchVerificationIssue["type"],
          "BLOCKING",
          `Required evidence unmet (${r.purpose}): ${r.description}. ${r.rationale[0] ?? ""}`,
          {
            relatedRequirementIds: [r.requirementId],
            relatedEvidenceIds: r.evidenceIds,
          },
        ),
      );
      for (const need of r.rationale) {
        if (/need|required|missing|official/i.test(need)) evidenceNeeds.push(need);
      }
      evidenceNeeds.push(`Satisfy requirement: ${r.description}`);
    } else if (!r.required && r.status === "UNMET") {
      nonBlockingWarnings.push(
        issue(
          "OTHER",
          "WARNING",
          `Optional requirement unmet: ${r.description}`,
          { relatedRequirementIds: [r.requirementId] },
        ),
      );
    }
    for (const w of r.warnings) {
      if (w === "STALE_CRITICAL_EVIDENCE" && r.required) {
        /* already blocking */
      }
    }
  }

  // Stop criteria: minimum usable evidence / distinct sources
  if (plan?.stopCriteria) {
    const sc = plan.stopCriteria;
    const byId = new Map((run.evidence ?? []).map((e) => [e.id, e]));
    const usable = (run.evidence ?? []).filter((e) => {
      if (run.mode === "live" && e.dataKind === "FIXTURE") return false;
      return e.metadata?.evidenceKind !== "SEARCH_RESULT" || true;
    });
    if (
      sc.minimumUsableEvidence != null &&
      usable.length < sc.minimumUsableEvidence
    ) {
      blockingIssues.push(
        issue(
          "OTHER",
          "BLOCKING",
          `Stop criteria: usable evidence ${usable.length} < minimum ${sc.minimumUsableEvidence}`,
        ),
      );
    }
    if (sc.minimumDistinctSources != null) {
      const counts = countDistinctSources(
        usable.map((e) => e.id),
        byId,
      );
      if (counts.distinctSourceCount < sc.minimumDistinctSources) {
        blockingIssues.push(
          issue(
            "INSUFFICIENT_DISTINCT_SOURCES",
            "BLOCKING",
            `Stop criteria: distinct sources ${counts.distinctSourceCount} < minimum ${sc.minimumDistinctSources}`,
          ),
        );
      }
    }
  }

  // Conflicts
  const conflictSummary = summarizeConflicts(run.conflicts ?? []);
  for (const c of run.conflicts ?? []) {
    const st = normalizeConflictStatus(c.status);
    const isForecast = c.conflictType === "FORECAST";
    const unresolved =
      st === "UNRESOLVED" || st === "DETECTED" || st === "INSUFFICIENT_EVIDENCE";

    if (unresolved && isForecast) {
      nonBlockingWarnings.push(
        issue(
          "OTHER",
          "WARNING",
          `Non-blocking unresolved conflict (FORECAST): ${c.description}. Rick will not average competing values.`,
          { relatedConflictIds: [c.id] },
        ),
      );
      mandatoryWarnings.push(
        `Unresolved FORECAST retained as range/disagreement — not averaged.`,
      );
    } else if (
      unresolved &&
      (c.severity === "HIGH" || (!c.severity && !isForecast && c.severity !== "LOW"))
    ) {
      unresolvedHighSeverityConflicts.push(c.id);
      blockingIssues.push(
        issue(
          "UNRESOLVED_HIGH_SEVERITY_CONFLICT",
          "BLOCKING",
          `Unresolved high-severity conflict: ${c.description}`,
          { relatedConflictIds: [c.id] },
        ),
      );
    } else if (st === "LIKELY_RESOLVED") {
      nonBlockingWarnings.push(
        issue(
          "OTHER",
          "WARNING",
          `Conflict LIKELY_RESOLVED — residual uncertainty: ${c.description}`,
          { relatedConflictIds: [c.id] },
        ),
      );
      mandatoryWarnings.push(
        `Conflict likely resolved with residual uncertainty: ${c.description}`,
      );
    } else if (unresolved && (c.severity === "LOW" || isForecast)) {
      nonBlockingWarnings.push(
        issue(
          "OTHER",
          "WARNING",
          `Non-blocking unresolved conflict (${c.conflictType ?? "unknown"}): ${c.description}. Rick will not average competing values.`,
          { relatedConflictIds: [c.id] },
        ),
      );
      mandatoryWarnings.push(
        `Unresolved ${c.conflictType ?? "conflict"} retained as range/disagreement — not averaged.`,
      );
    }
  }

  // Freshness refresh failures
  for (const o of run.contentRefreshOutcomes ?? []) {
    if (
      o.status === "FETCH_FAILED" ||
      o.status === "SOURCE_NO_LONGER_AVAILABLE"
    ) {
      blockingIssues.push(
        issue(
          "REFRESH_FAILED",
          "BLOCKING",
          `Content refresh failed for ${o.sourceEvidenceId}: ${o.status}`,
          { relatedEvidenceIds: [o.sourceEvidenceId] },
        ),
      );
    }
  }

  // Critical unknowns from plan
  if (plan?.criticalUnknowns?.length) {
    for (const u of plan.criticalUnknowns) {
      const stillUnknown =
        (run.unknowns ?? []).some(
          (ru) =>
            ru.question === u.question ||
            ru.question.toLowerCase().includes(u.question.toLowerCase().slice(0, 40)),
        ) || true; // plan critical unknowns remain unless explicitly resolved — Stage 13 preserves them
      // Heuristic: if we have strong coverage for a matching subquestion, treat as non-blocking limitation
      const relatedCovered = subqCoverage.some(
        (s) =>
          isSubquestionSufficientlyCovered(s.status) &&
          s.question.toLowerCase().includes(u.question.toLowerCase().slice(0, 20)),
      );
      unresolvedCriticalUnknowns.push(u.question);
      if (/revenue|profit|conversion|private|native/i.test(u.question + u.reason)) {
        nonBlockingWarnings.push(
          issue(
            "CRITICAL_UNKNOWN",
            "WARNING",
            `Known limitation / critical unknown: ${u.question} — ${u.reason}`,
          ),
        );
        mandatoryWarnings.push(`Unknown retained: ${u.question} — ${u.reason}`);
      } else if (!relatedCovered && stillUnknown) {
        nonBlockingWarnings.push(
          issue(
            "CRITICAL_UNKNOWN",
            "WARNING",
            `Unresolved critical unknown: ${u.question}`,
          ),
        );
        mandatoryWarnings.push(`Critical unknown unresolved: ${u.question}`);
      }
    }
  }

  // Capability limitations
  if (plan) {
    for (const lim of capabilityLimitations(plan)) {
      nonBlockingWarnings.push(
        issue("CAPABILITY_UNAVAILABLE", "WARNING", lim),
      );
      mandatoryWarnings.push(lim);
    }
  }

  // Fixture contamination overall check for live mode
  if (run.mode === "live") {
    const fixtureEv = (run.evidence ?? []).filter((e) => e.dataKind === "FIXTURE");
    if (fixtureEv.length && requirementResults.some((r) => r.required && r.status === "MET")) {
      // Ensure MET requirements didn't rely solely on fixtures — evaluateAllRequirements already excludes
    }
    if (
      fixtureEv.length &&
      (run.evidence ?? []).every((e) => e.dataKind === "FIXTURE") &&
      (run.evidence ?? []).length > 0
    ) {
      blockingIssues.push(
        issue(
          "FIXTURE_CONTAMINATION",
          "BLOCKING",
          "Live run contains only FIXTURE evidence — cannot satisfy live requirements",
          { relatedEvidenceIds: fixtureEv.map((e) => e.id) },
        ),
      );
    }
  }

  const coverage: ResearchCoverageAssessment = {
    subquestions: subqCoverage,
    criticalTotal: critical.length,
    criticalCovered,
    optionalTotal: optional.length,
    optionalCovered,
    requirementsTotal,
    requirementsMet,
    primarySourceRequirementsTotal: primaryTotal,
    primarySourceRequirementsMet: primaryMet,
    requirementsSatisfiedRatio:
      requirementsTotal > 0 ? requirementsMet / requirementsTotal : undefined,
  };

  // Decide readiness — NEVER map completed → READY
  let status: ResearchReadinessStatus = "READY";

  const hasBlocking = blockingIssues.length > 0;
  const allowInsufficient = plan?.stopCriteria.allowInsufficientEvidence !== false;

  if (hasBlocking) {
    const onlyCapability =
      blockingIssues.length > 0 &&
      blockingIssues.every((b) => b.type === "CAPABILITY_UNAVAILABLE");
    const refreshBlocked = blockingIssues.some((b) => b.type === "REFRESH_FAILED");
    const noEvidenceAtAll =
      (run.evidence ?? []).length === 0 &&
      (run.extractedClaims ?? []).length === 0;

    if (refreshBlocked) {
      status = "BLOCKED";
    } else if (noEvidenceAtAll && allowInsufficient) {
      status = "INSUFFICIENT_EVIDENCE";
    } else if (
      blockingIssues.every(
        (b) =>
          b.type === "MISSING_CRITICAL_SUBQUESTION" ||
          b.type === "MISSING_REQUIRED_PRIMARY_SOURCE" ||
          b.type === "SEARCH_ONLY_SUPPORT" ||
          b.type === "STALE_CRITICAL_EVIDENCE" ||
          b.type === "UNRESOLVED_HIGH_SEVERITY_CONFLICT" ||
          b.type === "INSUFFICIENT_DISTINCT_SOURCES" ||
          b.type === "LOW_EVIDENCE_QUALITY" ||
          b.type === "LOW_SOURCE_CREDIBILITY" ||
          b.type === "FIXTURE_CONTAMINATION" ||
          b.type === "OTHER",
      )
    ) {
      // Primary path: need more research
      status = "NEEDS_MORE_RESEARCH";
      // Capability-only with otherwise good coverage → soften (shouldn't happen as capability is warning)
      if (onlyCapability) status = "READY_WITH_WARNINGS";
    } else {
      status = "NEEDS_MORE_RESEARCH";
    }

    // If ALL evidence is weak/low and quantity is high — still not READY (quantity ≠ quality)
    const allLow =
      (run.sourceCredibilityAssessments ?? []).length > 0 &&
      (run.sourceCredibilityAssessments ?? []).every(
        (a) => a.band === "LOW" || a.band === "UNKNOWN",
      );
    if (allLow && (run.evidence ?? []).length >= 5) {
      status = "NEEDS_MORE_RESEARCH";
      blockingIssues.push(
        issue(
          "LOW_SOURCE_CREDIBILITY",
          "BLOCKING",
          "Large volume of LOW-credibility / search-only evidence does not satisfy verification",
        ),
      );
    }
  } else if (nonBlockingWarnings.length > 0 || mandatoryWarnings.length > 0) {
    status = "READY_WITH_WARNINGS";
  } else if (
    critical.length > 0 &&
    criticalCovered < critical.length
  ) {
    // Partial critical without explicit blocking (edge)
    status = "NEEDS_MORE_RESEARCH";
  } else if (
    !plan &&
    (run.evidence ?? []).length === 0
  ) {
    status = "INSUFFICIENT_EVIDENCE";
  } else {
    status = "READY";
  }

  // completed ≠ ready reminder
  if (run.status === "completed" && status === "READY") {
    /* ok — explicitly verified */
  }

  const gaps = buildGaps(blockingIssues, nonBlockingWarnings, unmetRequired);

  const answerability: AnswerabilityAssessment = {
    answerable: status === "READY" || status === "READY_WITH_WARNINGS",
    answerableWithWarnings: status === "READY_WITH_WARNINGS",
    blockedBy: blockingIssues.map((b) => b.message),
    limitations: [
      ...mandatoryWarnings,
      ...nonBlockingWarnings.map((w) => w.message),
    ],
  };

  // Deduplicate evidence needs
  const uniqueNeeds = [...new Set(evidenceNeeds)].slice(0, 20);

  const followUpAttempts = Math.min(opts.followUpAttempts ?? 0, 1);

  return {
    id: newResearchId("verify"),
    runId: run.id,
    status,
    coverage,
    requirementResults,
    blockingIssues,
    nonBlockingWarnings,
    unresolvedCriticalUnknowns,
    unresolvedHighSeverityConflicts,
    researchGaps: gaps,
    answerability,
    conflictSummary,
    mandatoryWarnings: [...new Set(mandatoryWarnings)],
    evidenceNeeds: uniqueNeeds,
    verifiedAt: nowIso(),
    runUpdatedAtAtVerification: run.updatedAt,
    basis: "DETERMINISTIC",
    followUpAttempts,
    warnings: [
      ...(run.status === "completed" && status !== "READY" && status !== "READY_WITH_WARNINGS"
        ? [
            "Run execution status is completed, but research verification is not READY — completed ≠ research sufficiently supported",
          ]
        : []),
    ],
  };
}

/**
 * Attach verification to a run (immutable historical runs: only mutate current run copy).
 */
export function attachVerification(
  run: ResearchRun,
  opts?: VerifyResearchOpts,
): ResearchRun {
  if (
    !opts?.force &&
    run.verification &&
    !isVerificationStale(run.verification, run)
  ) {
    return run;
  }
  const verification = verifyResearchRun(run, opts);
  return {
    ...run,
    verification,
    updatedAt: nowIso(),
  };
}
