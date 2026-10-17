import { PASS_GRADES, type Grade, type InspectionVerdict } from "./types";
import { missSentences, parseRubricAnswers, scoreAgainstRubric, type RubricLine } from "../rick-skill-packs/rubric-lines";

const GRADES: readonly string[] = ["A", "B", "C", "D", "F"];
const strs = (v: unknown, max = 12, len = 400): string[] => (Array.isArray(v) ? v.map((x) => String(x).replace(/\s+/g, " ").trim().slice(0, len)).filter(Boolean).slice(0, max) : typeof v === "string" && v.trim() ? [v.trim().slice(0, len)] : []);

/** The JSON object in the model's answer: the last {...} block, with or without a code fence. */
export function extractJson(text: string): unknown | null {
  const fenced = [...String(text).matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]);
  const candidates = [...fenced.reverse(), String(text)];
  for (const c of candidates) {
    const start = c.indexOf("{");
    const end = c.lastIndexOf("}");
    if (start < 0 || end <= start) continue;
    try {
      return JSON.parse(c.slice(start, end + 1));
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}

export type ParsedVerdict = Pick<InspectionVerdict, "verdict" | "grade" | "wrong" | "fix" | "check" | "lesson" | "pattern" | "ran"> & { rubric?: InspectionVerdict["rubric"] };

/**
 * Read the inspector's answer. FAILS CLOSED: anything unreadable, missing a grade, claiming PASS with no evidence of running
 * anything, or contradicting itself (a B-or-better grade that lists problems with no fix) is refused. The PASS/FAIL word is
 * computed from the grade, never taken from the model.
 */
export function parseVerdict(text: string, passGrade: "A" | "B" = "B", rubricLines?: readonly RubricLine[]): { ok: true; value: ParsedVerdict } | { ok: false; reason: string } {
  const raw = extractJson(text) as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object") return { ok: false, reason: "the answer had no JSON verdict" };
  const grade = String(raw.grade ?? "").trim().toUpperCase();
  if (!GRADES.includes(grade)) return { ok: false, reason: `the grade "${grade}" is not A to F` };
  const ran = strs(raw.ran, 30, 300);
  if (!ran.length) return { ok: false, reason: "the inspector listed nothing it ran or opened, so nothing was inspected" };
  let wrong = strs(raw.wrong);
  let fix = strs(raw.fix);
  const check = strs(raw.check);
  // The skill pack's rubric: EVERY line must be scored. The grade is the model's grade capped by missed or unscored lines.
  let finalGrade = grade as Grade;
  let rubric: InspectionVerdict["rubric"];
  if (rubricLines && rubricLines.length) {
    const answers = parseRubricAnswers(raw.rubric);
    const score = scoreAgainstRubric(grade as Grade, rubricLines, answers);
    rubric = answers.map((a) => ({ line: a.line, result: a.result, evidence: a.evidence }));
    if (score.misses.length) {
      finalGrade = score.grade;
      wrong = [...wrong, ...missSentences(score)].slice(0, 30);
      fix = [...fix, ...score.misses.map((m) => `Fix rubric ${m.id}: ${m.why === "this line was not scored" ? "make it demonstrably true and say how it was checked" : m.why}`)].slice(0, 30);
    }
  }
  const passing = passGrade === "A" ? finalGrade === "A" : PASS_GRADES.includes(finalGrade);
  if (!passing && (!wrong.length || !fix.length)) return { ok: false, reason: "a failing grade must say what is wrong and exactly how to fix it" };
  return {
    ok: true,
    value: {
      verdict: passing ? "PASS" : "FAIL",
      grade: finalGrade,
      ...(rubric ? { rubric } : {}),
      wrong,
      fix,
      check,
      lesson: String(raw.lesson ?? "new").trim().slice(0, 40) || "new",
      pattern: String(raw.pattern ?? "").trim().slice(0, 80),
      ran,
    },
  };
}

/** The plain-English fix note the worker gets (and the card shows). */
export function fixNote(v: Pick<InspectionVerdict, "grade" | "wrong" | "fix" | "check" | "lesson">): string {
  const lines = [`INSPECTOR FAIL (grade ${v.grade}, pass mark B).`];
  for (const w of v.wrong) lines.push(`WRONG: ${w}`);
  for (const f of v.fix) lines.push(`FIX: ${f}`);
  for (const c of v.check) lines.push(`CHECK: ${c}`);
  lines.push(`LESSON: ${v.lesson}`);
  return lines.join("\n");
}

/**
 * An inspection that could not do its job: Claude says it could not run or open things AND tool calls were refused. That is a
 * problem with the inspection, not a grade for the work, so the caller tries again instead of failing the work for it.
 */
export function looksIncomplete(wrong: readonly string[], denials: readonly string[]): boolean {
  if (!denials.length) return false;
  return wrong.some((w) => /\b(could not|couldn't|unable to|was not able to|cannot|can't|was denied|were denied|not allowed to)\b[^.]{0,60}\b(run|open|read|execute|generate|build|mutat)/i.test(w) || /\bbash (was|were) denied\b/i.test(w));
}
