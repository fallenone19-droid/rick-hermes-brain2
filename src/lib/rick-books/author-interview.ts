/**
 * Adaptive author interview — conversational, minimal, resume-safe.
 */
import { newBookId, nowIso } from "./ids";
import { requireSelectedConcept } from "./interview-state";
import {
  getInterview,
  getInterviewByConcept,
  saveAuthorDecision,
  saveInterview,
} from "./blueprint-persistence";
import type {
  AuthorDecision,
  AuthorInterview,
  AuthorInterviewAnswer,
  AuthorInterviewQuestion,
  DecisionAuthority,
} from "./stage2-contracts";

const AREA_QUESTIONS: Array<{
  area: string;
  question: string;
  priority: number;
  detectKnown: (i: AuthorInterview) => boolean;
}> = [
  {
    area: "tone",
    question: "What tone should dominate (dark, warm, clinical, comic, intimate)?",
    priority: 10,
    detectKnown: (i) =>
      i.answers.some((a) => a.area === "tone") ||
      /dark|warm|tone/i.test(i.selected.hook + i.selected.positioning),
  },
  {
    area: "pov",
    question: "POV preference — first, close third, multi, or you decide?",
    priority: 20,
    detectKnown: (i) => i.answers.some((a) => a.area === "pov"),
  },
  {
    area: "ending",
    question: "Ending direction — hopeful, bittersweet, tragic, open, or you decide?",
    priority: 15,
    detectKnown: (i) => i.answers.some((a) => a.area === "ending"),
  },
  {
    area: "length",
    question: "Confirm target length band (short / 50k / 80k / 100k+)?",
    priority: 25,
    detectKnown: (i) =>
      (i.selected.targetLengthRange?.length || 0) > 0 &&
      !i.remainingUnknowns.includes("length"),
  },
  {
    area: "series",
    question: "Standalone finish for Book 1, or open series engine?",
    priority: 30,
    detectKnown: (i) =>
      i.selected.seriesIntent === "NONE" ||
      i.selected.seriesIntent === "STRONG" ||
      i.answers.some((a) => a.area === "series"),
  },
  {
    area: "boundaries",
    question: "Content boundaries — romance, violence, language, topics to avoid?",
    priority: 18,
    detectKnown: (i) =>
      i.answers.some((a) => a.area === "boundaries") ||
      i.decisions.some((d) => /NO_ROMANCE|BOUNDARY/i.test(d.decision)),
  },
  {
    area: "protagonist",
    question: "Who is the protagonist in one line (need/fear/goal)?",
    priority: 12,
    detectKnown: (i) =>
      i.answers.some((a) => a.area === "protagonist") ||
      /professor|protagonist/i.test(i.selected.hook),
  },
  {
    area: "stakes",
    question: "What does the protagonist lose if they fail?",
    priority: 14,
    detectKnown: (i) => i.answers.some((a) => a.area === "stakes"),
  },
];

function knownAreas(interview: AuthorInterview): Set<string> {
  const s = new Set<string>();
  for (const a of interview.answers) s.add(a.area);
  for (const d of interview.decisions) {
    if (/NO_ROMANCE/i.test(d.decision)) s.add("boundaries");
    if (/POV_/i.test(d.decision)) s.add("pov");
    if (/ENDING_/i.test(d.decision)) s.add("ending");
    if (/TRILOGY|SERIES/i.test(d.decision)) s.add("series");
    if (/DARKER|TONE_/i.test(d.decision)) s.add("tone");
  }
  return s;
}

export function nextInterviewQuestions(
  interview: AuthorInterview,
  limit = 2,
): AuthorInterviewQuestion[] {
  const known = knownAreas(interview);
  const out: AuthorInterviewQuestion[] = [];
  for (const q of AREA_QUESTIONS) {
    if (known.has(q.area)) continue;
    if (q.detectKnown(interview)) continue;
    out.push({
      id: newBookId("biq"),
      area: q.area,
      question: q.question,
      priority: q.priority,
      why: `Unresolved: ${q.area}`,
      alreadyKnown: false,
    });
  }
  out.sort((a, b) => a.priority - b.priority);
  return out.slice(0, limit);
}

export function translateNaturalLanguage(
  text: string,
  conceptId: string,
): AuthorDecision[] {
  const now = nowIso();
  const decisions: AuthorDecision[] = [];
  const push = (
    decision: string,
    reason: string,
    areas: string[],
    authority: DecisionAuthority = "MICHAEL_CONFIRMED",
  ) => {
    decisions.push({
      id: newBookId("bdec2"),
      bookConceptId: conceptId,
      version: 1,
      createdAt: now,
      updatedAt: now,
      decision,
      reason,
      authority,
      affectedAreas: areas,
      userFeedback: text,
      source: "DERIVED",
      status: "RECORDED",
      unknowns: [],
      assumptions: [],
    });
  };

  if (/make it darker|darker/i.test(text))
    push("TONE_DARKER", "Michael preference", ["tone", "style"]);
  if (/don't want romance|no romance|without romance/i.test(text))
    push("NO_ROMANCE_SUBPLOT", "Michael preference", ["boundaries", "subplots"]);
  if (/more sympathetic/i.test(text))
    push("PROTAGONIST_MORE_SYMPATHETIC", "Michael preference", ["protagonist"]);
  if (/big twist/i.test(text))
    push("WANT_BIG_TWIST", "Michael preference", ["twist", "mystery"]);
  if (/trilogy|three books/i.test(text))
    push("SERIES_TRILOGY", "Michael preference", ["series"]);
  if (/don't care about pov|you pick.*pov|you decide.*pov/i.test(text))
    push("POV_YOU_DECIDE", "Michael deferred to Rick", ["pov"], "RECOMMENDED");
  if (/you decide|you pick/i.test(text) && !/pov/i.test(text))
    push("YOU_DECIDE_GENERAL", "Michael deferred low-risk choices", ["general"], "RECOMMENDED");
  if (/feel fast|make it fast|fast paced/i.test(text))
    push("PACING_FAST", "Michael preference", ["pacing"]);
  if (/crying at the end|readers crying/i.test(text))
    push("ENDING_EMOTIONAL_CRY", "Michael preference", ["ending"]);
  if (/first[- ]person/i.test(text))
    push("POV_FIRST", "Michael preference", ["pov"]);
  if (/third[- ]person only|third person only/i.test(text))
    push("POV_THIRD_ONLY", "Michael preference", ["pov"]);

  return decisions;
}

function detectConflicts(decisions: AuthorDecision[]): string[] {
  const keys = decisions.map((d) => d.decision);
  const conflicts: string[] = [];
  if (keys.includes("POV_FIRST") && keys.includes("POV_THIRD_ONLY")) {
    conflicts.push("CONFLICT: POV_FIRST vs POV_THIRD_ONLY — needs Michael resolution");
  }
  return conflicts;
}

export async function startAuthorInterview(opts?: {
  conceptId?: string;
}): Promise<{ ok: boolean; text: string; interview?: AuthorInterview }> {
  const gate = await requireSelectedConcept(opts?.conceptId);
  if (!gate.ok || !gate.selected) {
    return { ok: false, text: gate.blockedReason || "BLOCKED" };
  }
  const selected = gate.selected;
  const existing = await getInterviewByConcept(selected.conceptId);
  if (existing && existing.status !== "COMPLETE") {
    const next = nextInterviewQuestions(existing);
    existing.status =
      next.length === 0 ? "SUFFICIENT_FOR_BLUEPRINT" : "WAITING_FOR_MICHAEL";
    existing.updatedAt = nowIso();
    await saveInterview(existing);
    return {
      ok: true,
      interview: existing,
      text: [
        `Resuming interview ${existing.id} (v${existing.version}) — not restarting.`,
        `Status: ${existing.status}`,
        next.length
          ? ["Next questions:", ...next.map((q) => `- [${q.area}] ${q.question}`)].join(
              "\n",
            )
          : "Sufficient for blueprint — few/no remaining high-value questions.",
        `Remaining unknowns: ${existing.remainingUnknowns.join("; ") || "none"}`,
      ].join("\n"),
    };
  }

  const now = nowIso();
  const interview: AuthorInterview = {
    id: newBookId("bint"),
    bookConceptId: selected.conceptId,
    selectedVersion: selected.selectedVersion,
    version: 1,
    createdAt: now,
    updatedAt: now,
    status: "IN_PROGRESS",
    selected,
    questionsAsked: [],
    answers: [],
    remainingUnknowns: [...selected.unknowns],
    decisions: [],
    preferences: [],
    conflicts: [],
    brainstormNotes: [],
    source: "DERIVED",
    unknowns: [...selected.unknowns],
    assumptions: ["Interview is adaptive — not a fixed questionnaire"],
    michaelDecisions: [],
  };
  const next = nextInterviewQuestions(interview);
  // Minimal interview when concept highly specified
  const highlySpecified =
    selected.hook.length > 40 &&
    selected.audience.length > 10 &&
    selected.genre.length > 2 &&
    selected.unknowns.length <= 3;
  const ask = highlySpecified ? next.slice(0, 1) : next;
  interview.questionsAsked.push(...ask);
  interview.status =
    ask.length === 0 ? "SUFFICIENT_FOR_BLUEPRINT" : "WAITING_FOR_MICHAEL";
  await saveInterview(interview);
  return {
    ok: true,
    interview,
    text: [
      `Author interview started for ${selected.conceptId}`,
      `Hook: ${selected.hook}`,
      `Genre: ${selected.bookType}/${selected.genre}`,
      highlySpecified
        ? "Concept already highly specified — asking few questions."
        : "Progressive high-value questions:",
      ...ask.map((q) => `- [${q.area}] ${q.question}`),
      ask.length === 0
        ? "Status: SUFFICIENT_FOR_BLUEPRINT"
        : "Status: WAITING_FOR_MICHAEL",
      "MANUSCRIPT DRAFTING: DISABLED · CHAPTER DRAFTING: DISABLED",
    ].join("\n"),
  };
}

export async function answerAuthorInterview(opts: {
  interviewId?: string;
  conceptId?: string;
  text: string;
}): Promise<{ ok: boolean; text: string; interview?: AuthorInterview }> {
  let interview =
    (opts.interviewId ? await getInterview(opts.interviewId) : null) ||
    (opts.conceptId ? await getInterviewByConcept(opts.conceptId) : null);
  if (!interview) {
    const started = await startAuthorInterview({ conceptId: opts.conceptId });
    if (!started.ok || !started.interview) return started;
    interview = started.interview;
  }

  const nlDecisions = translateNaturalLanguage(
    opts.text,
    interview.bookConceptId,
  );
  for (const d of nlDecisions) {
    await saveAuthorDecision(d);
    interview.decisions.push(d);
    interview.michaelDecisions.push(d);
  }

  const pending = interview.questionsAsked.filter(
    (q) => !interview!.answers.some((a) => a.questionId === q.id),
  );
  if (pending[0] && !nlDecisions.length) {
    const answer: AuthorInterviewAnswer = {
      id: newBookId("bia"),
      questionId: pending[0].id,
      area: pending[0].area,
      answer: opts.text.trim(),
      createdAt: nowIso(),
      authority: "MICHAEL_CONFIRMED",
    };
    interview.answers.push(answer);
    interview.remainingUnknowns = interview.remainingUnknowns.filter(
      (u) => !u.toLowerCase().includes(pending[0].area),
    );
  } else if (pending[0] && nlDecisions.length) {
    // NL answered related areas
    for (const d of nlDecisions) {
      for (const area of d.affectedAreas) {
        const q = pending.find((p) => p.area === area);
        if (q && !interview.answers.some((a) => a.questionId === q.id)) {
          interview.answers.push({
            id: newBookId("bia"),
            questionId: q.id,
            area: q.area,
            answer: opts.text.trim(),
            createdAt: nowIso(),
            authority: d.authority,
          });
        }
      }
    }
  }

  interview.conflicts = detectConflicts(interview.decisions);
  const next = nextInterviewQuestions(interview);
  interview.questionsAsked.push(
    ...next.filter((n) => !interview!.questionsAsked.some((q) => q.area === n.area)),
  );
  if (interview.conflicts.length) interview.status = "BLOCKED";
  else if (next.length === 0) interview.status = "SUFFICIENT_FOR_BLUEPRINT";
  else interview.status = "WAITING_FOR_MICHAEL";
  interview.updatedAt = nowIso();
  await saveInterview(interview);

  return {
    ok: true,
    interview,
    text: [
      `Interview ${interview.id} updated.`,
      `Status: ${interview.status}`,
      nlDecisions.length
        ? `Decisions: ${nlDecisions.map((d) => d.decision).join(", ")}`
        : "Answer recorded.",
      interview.conflicts.length
        ? `Conflicts → NEEDS_INPUT:\n${interview.conflicts.map((c) => `- ${c}`).join("\n")}`
        : "",
      next.length
        ? ["Next:", ...next.map((q) => `- [${q.area}] ${q.question}`)].join("\n")
        : "Sufficient for blueprint generation.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
