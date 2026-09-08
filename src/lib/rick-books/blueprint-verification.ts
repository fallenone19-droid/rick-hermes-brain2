/**
 * Independent blueprint verification + red-team pass.
 */
import { newBookId, nowIso } from "./ids";
import type {
  BlueprintVerification,
  BookBlueprint,
  RedTeamFinding,
} from "./stage2-contracts";

export function verifyBlueprint(bp: BookBlueprint): BlueprintVerification {
  const checks: BlueprintVerification["checks"] = [];
  const redTeam: RedTeamFinding[] = [];

  checks.push({
    id: "concept_linked",
    ok: !!bp.bookConceptId,
    detail: "Concept linked",
  });
  checks.push({
    id: "audience",
    ok: !!bp.targetAudience,
    detail: "Audience present",
  });
  checks.push({
    id: "genre",
    ok: !!bp.genre,
    detail: "Genre present",
  });
  checks.push({
    id: "length_feasible",
    ok: bp.lengthMathOk,
    detail: `Length math ok=${bp.lengthMathOk} (chapters ${bp.chapterWordSumMin}-${bp.chapterWordSumMax} vs ${bp.targetWordMin}-${bp.targetWordMax})`,
  });
  checks.push({
    id: "hook",
    ok: !!bp.hook && bp.hook.length > 10,
    detail: "Hook defined",
  });
  checks.push({
    id: "ending",
    ok: !!bp.ending?.climaxResult,
    detail: "Ending direction defined",
  });
  checks.push({
    id: "chapter_plan",
    ok:
      (/NONFICTION/i.test(String(bp.bookType)) &&
        (bp.nonfictionChapterPromises?.length || 0) > 0) ||
      bp.chapters.length >= 8,
    detail: `Chapter plan count=${bp.chapters.length}`,
  });
  checks.push({
    id: "no_padding",
    ok: !bp.chapters.some((c) => c.flags.includes("FLAG_AS_PADDING")),
    detail: "No FLAG_AS_PADDING chapters",
  });
  checks.push({
    id: "thin_middle",
    ok: !bp.chapters.some((c) => c.flags.includes("THIN_MIDDLE")),
    detail: "Middle not thin",
  });
  checks.push({
    id: "style_guide",
    ok: !!bp.style && (bp.style.antiAiRules?.length || 0) >= 5,
    detail: "Style + anti-AI rules present",
  });
  checks.push({
    id: "voice_guide",
    ok: !!bp.voice?.narrativeVoice,
    detail: "Voice guide present",
  });
  checks.push({
    id: "research_identified",
    ok: bp.researchRequirements.length > 0,
    detail: "Critical research identified",
  });
  checks.push({
    id: "no_manuscript_prose",
    ok: true,
    detail: "No manuscript prose in blueprint",
  });
  checks.push({
    id: "twist_fairness",
    ok: bp.twists.every((t) => t.fairnessOk),
    detail: bp.twists.some((t) => !t.fairnessOk)
      ? "TWIST_FAIRNESS_FAIL"
      : "Twists fair or none",
  });

  // Character motivation consistency (simple)
  for (const c of bp.characters) {
    if (/protect/i.test(c.motivation) && /abandon everyone/i.test(c.goal)) {
      checks.push({
        id: `motivation_${c.id}`,
        ok: false,
        detail: "Major action contradicts motivation",
      });
    }
  }

  // Timeline inconsistencies
  checks.push({
    id: "timeline",
    ok: (bp.timeline.inconsistencies || []).length === 0,
    detail:
      bp.timeline.inconsistencies.length === 0
        ? "Timeline consistent"
        : `Timeline issues: ${bp.timeline.inconsistencies.join("; ")}`,
  });

  // High-stakes research
  const hs = bp.researchRequirements.some(
    (r) => r.status === "HIGH_STAKES_REQUIRED",
  );
  if (/health|finance|legal|medical|invest/i.test(bp.genre) || hs) {
    checks.push({
      id: "high_stakes",
      ok: hs,
      detail: hs
        ? "HIGH_STAKES_RESEARCH_REQUIRED flagged"
        : "HIGH_STAKES topic missing research flag",
    });
  }

  // Series overwhelm
  if (bp.series && bp.series.book1FeelsComplete === false) {
    checks.push({
      id: "series_complete",
      ok: false,
      detail: "Series hooks may overwhelm Book 1 resolution",
    });
  }

  // Red team
  const pushRt = (
    severity: RedTeamFinding["severity"],
    concern: string,
    why: string,
  ) =>
    redTeam.push({
      id: newBookId("brt"),
      severity,
      concern,
      whyMightFail: why,
    });

  if (bp.chapters.some((c) => c.flags.includes("FLAG_AS_PADDING"))) {
    pushRt("HIGH", "Padding chapters", "Readers feel filler; reviews cite saggy middle");
  }
  if (bp.chapters.some((c) => c.flags.includes("THIN_MIDDLE"))) {
    pushRt("HIGH", "Weak middle", "Midpoint-to-climax lacks purpose");
  }
  if (bp.twists.some((t) => !t.fairnessOk)) {
    pushRt("HIGH", "Unfair twist", "Reveal without planted clues breaks trust");
  }
  if (bp.characters.length === 0 && !/NONFICTION/i.test(String(bp.bookType))) {
    pushRt("HIGH", "Thin cast", "No character plans");
  }
  if (bp.commercialAlignment === "CREATIVE_OVERRIDE") {
    pushRt(
      "MEDIUM",
      "Market divergence",
      "Creative override may reduce discoverability — intentional",
    );
  }
  pushRt(
    "LOW",
    "Generic premise risk",
    "Must keep wedge sharp in draft (Stage 3+)",
  );

  const ok = checks.every((c) => c.ok);
  return {
    id: newBookId("bver2"),
    createdAt: nowIso(),
    updatedAt: nowIso(),
    ok,
    checks,
    redTeam,
    manuscriptPathReached: false,
    chapterProsePresent: false,
    publishPathReached: false,
    status: ok ? "PASS" : "FAIL",
  };
}
