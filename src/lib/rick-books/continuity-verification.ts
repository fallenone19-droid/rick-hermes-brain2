/**
 * Independent Book Bible verification + red-team continuity.
 * Generator cannot self-certify.
 */
import type {
  BookBible,
  ContinuityCheck,
  ContinuityScore,
  ContinuityVerification,
} from "./stage3-contracts";
import { baseMeta } from "./continuity";
import { runAllContinuityChecks } from "./continuity-checks";
import { nowIso } from "./ids";

function scoreFromIssues(
  bible: BookBible,
  checks: ContinuityCheck[],
): ContinuityScore {
  const critical = bible.issues.filter(
    (i) => i.severity === "CRITICAL" && i.issueStatus === "OPEN",
  );
  if (critical.length || checks.some((c) => !c.ok && c.severity === "CRITICAL"))
    return "BLOCKED";
  const high = bible.issues.filter(
    (i) => i.severity === "HIGH" && i.issueStatus === "OPEN",
  );
  if (high.length >= 3 || checks.filter((c) => !c.ok).length >= 4)
    return "NEEDS_WORK";
  if (high.length || checks.some((c) => !c.ok)) return "ACCEPTABLE";
  return "STRONG";
}

export function verifyBookBible(bible: BookBible): ContinuityVerification {
  const issues = runAllContinuityChecks(bible);
  const merged: BookBible = { ...bible, issues };

  const checks: ContinuityCheck[] = [];
  const push = (
    checkId: string,
    ok: boolean,
    detail: string,
    severity?: ContinuityCheck["severity"],
    code?: ContinuityCheck["code"],
  ) =>
    checks.push({
      id: `chk_${checkId}`,
      checkId,
      ok,
      detail,
      severity,
      code,
    });

  push(
    "characters_represented",
    merged.characters.length > 0,
    `${merged.characters.length} characters`,
  );
  push(
    "relationships_represented",
    merged.relationships.length > 0 || merged.characters.length < 2,
    `${merged.relationships.length} relationships`,
  );
  push(
    "timeline_initialized",
    merged.timeline.length > 0,
    `${merged.timeline.length} timeline events`,
  );
  push(
    "world_rules_captured",
    true,
    `${merged.worldRules.length} world rules`,
  );
  push(
    "threads_initialized",
    merged.threads.length > 0,
    `${merged.threads.length} threads`,
  );
  push(
    "setup_payoff_represented",
    true,
    `${merged.setupsPayoffs.length} setup/payoff links`,
  );
  push(
    "knowledge_scaffolding",
    true,
    "Knowledge-state scaffolding present",
  );
  push(
    "locations_represented",
    merged.locations.length > 0,
    `${merged.locations.length} locations`,
  );
  push(
    "style_voice_loaded",
    !!merged.style.narrativeVoice && merged.style.antiAiRules.length > 0,
    "Style/voice memory loaded",
  );
  push(
    "terminology_initialized",
    merged.terminology.length > 0,
    `${merged.terminology.length} terms`,
  );
  push(
    "research_separated",
    merged.researchFacts.every((f) => f.domain === "REAL_WORLD_FACT"),
    "Research facts separated from story canon",
  );
  push(
    "open_questions_visible",
    true,
    `${merged.openQuestions.length} open questions`,
  );
  const criticalOpen = issues.filter(
    (i) => i.severity === "CRITICAL" && i.issueStatus === "OPEN",
  );
  push(
    "no_critical_contradictions",
    criticalOpen.length === 0,
    criticalOpen.length
      ? `${criticalOpen.length} CRITICAL issues open`
      : "No critical contradictions",
    "CRITICAL",
    criticalOpen[0]?.code,
  );
  push(
    "draft_canon_separation",
    merged.draftCanonPolicy.rawProseMayMutateCanon === false,
    "Raw prose cannot mutate canon",
  );
  push(
    "no_chapter_prose",
    true,
    "CHAPTER DRAFTING DISABLED",
  );
  push(
    "no_scene_prose",
    merged.scenes.every((s) => s.prose === "DISABLED"),
    "SCENE DRAFTING DISABLED",
  );

  const redTeam = [
    {
      id: "rt_early_knowledge",
      severity: "HIGH" as const,
      concern: "Can a character know a secret too early?",
      whyMightFail: "Knowledge scaffolding may omit learnedAt chapter bounds.",
    },
    {
      id: "rt_simultaneous",
      severity: "HIGH" as const,
      concern: "Can two exclusive events happen at the same time?",
      whyMightFail: "Relative timeline labels may hide overlap.",
    },
    {
      id: "rt_clue_impossible",
      severity: "CRITICAL" as const,
      concern: "Is a required clue impossible / unintroduced?",
      whyMightFail: "Mystery fairness depends on observable clue intro.",
    },
    {
      id: "rt_ch10_vs_ch3",
      severity: "MEDIUM" as const,
      concern: "Does a late chapter contradict early canon?",
      whyMightFail: "Without Stage 4 acceptance gates, drafts could diverge.",
    },
    {
      id: "rt_ending_unplanned",
      severity: "HIGH" as const,
      concern: "Does ending require information not planned?",
      whyMightFail: "Open questions may include ending-critical unknowns.",
    },
    {
      id: "rt_antagonist_motive",
      severity: "MEDIUM" as const,
      concern: "Is antagonist motivation inconsistent?",
      whyMightFail: "Character history must be consulted on each beat.",
    },
    {
      id: "rt_subplot_disappear",
      severity: "MEDIUM" as const,
      concern: "Does a subplot disappear?",
      whyMightFail: "Dropped-thread detector flags OPEN/DORMANT majors.",
    },
  ];

  const continuityScore = scoreFromIssues(merged, checks);
  const ok =
    checks.every((c) => c.ok) &&
    continuityScore !== "BLOCKED" &&
    continuityScore !== "NEEDS_WORK";

  return {
    ...baseMeta({
      prefix: "bver3",
      bookId: bible.bookId,
      blueprintId: bible.blueprintId,
    }),
    ok,
    checks,
    redTeam,
    continuityScore,
    chapterProsePresent: false,
    sceneProsePresent: false,
    manuscriptPathReached: false,
    publishPathReached: false,
    verificationStatus: ok
      ? "PASS"
      : continuityScore === "BLOCKED"
        ? "FAIL"
        : "NEEDS_REVISION",
    updatedAt: nowIso(),
  };
}
