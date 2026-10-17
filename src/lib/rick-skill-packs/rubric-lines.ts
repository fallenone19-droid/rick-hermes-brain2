/**
 * The Inspector scores EVERY rubric line of the item type's pack: pass, or the exact miss. The model's own grade is never trusted alone:
 * a MUST line that is missed or not scored caps the grade at C (below the B pass mark), an A line that is missed or not scored caps it at B.
 * Grades from the rubric (Skill Packs Plan): B = every MUST line passes with evidence; A = every line passes AND it matches the gold example.
 */
export type RubricLine = { id: string; level: "MUST" | "A"; text: string };
export type RubricAnswer = { line: string; result: "pass" | "miss"; evidence: string };
export type Grade = "A" | "B" | "C" | "D" | "F";

/** Pure. Rubric lines from RUBRIC.md: "- MUST 4. text", "- A      10. text", "- MUST S3. text" (also "- MUST  4."). */
export function parseRubricLines(markdown: string): RubricLine[] {
  const out: RubricLine[] = [];
  for (const raw of String(markdown).split("\n")) {
    const m = /^\s*-\s*(MUST|A)\s+([A-Za-z]?\d+)\.\s*(.*)$/.exec(raw);
    if (m) out.push({ id: `${m[1]} ${m[2]}`, level: m[1] as "MUST" | "A", text: m[3].trim().slice(0, 300) });
  }
  return out;
}

const norm = (s: string) => String(s).toUpperCase().replace(/\s+/g, " ").replace(/^LINE /, "").trim();

/** Pure. Read the model's `rubric` array. Unknown ids are ignored; a result other than "pass" counts as a miss. */
export function parseRubricAnswers(raw: unknown): RubricAnswer[] {
  if (!Array.isArray(raw)) return [];
  const out: RubricAnswer[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const line = norm(String(o.line ?? o.id ?? ""));
    if (!line) continue;
    out.push({ line, result: String(o.result ?? "").toLowerCase() === "pass" ? "pass" : "miss", evidence: String(o.evidence ?? o.why ?? "").replace(/\s+/g, " ").trim().slice(0, 300) });
  }
  return out;
}

const ORDER: Grade[] = ["A", "B", "C", "D", "F"];
const worse = (a: Grade, b: Grade): Grade => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);

export type RubricScore = { grade: Grade; capped: boolean; misses: Array<{ id: string; level: "MUST" | "A"; why: string }>; unscored: string[] };

/** Pure. The grade after the rubric: the model's grade, capped by missed or unscored lines. */
export function scoreAgainstRubric(modelGrade: Grade, lines: readonly RubricLine[], answers: readonly RubricAnswer[]): RubricScore {
  const byId = new Map(answers.map((a) => [a.line, a] as const));
  const misses: RubricScore["misses"] = [];
  const unscored: string[] = [];
  let grade = modelGrade;
  for (const l of lines) {
    const a = byId.get(norm(l.id));
    if (!a) {
      unscored.push(l.id);
      misses.push({ id: l.id, level: l.level, why: "this line was not scored" });
    } else if (a.result !== "pass") {
      misses.push({ id: l.id, level: l.level, why: a.evidence || "missed" });
    } else if (!a.evidence.trim()) {
      // "pass" must say what was opened or ran; a bare pass is not evidence.
      misses.push({ id: l.id, level: l.level, why: "passed with no evidence (say what you opened or ran)" });
    } else continue;
    grade = worse(grade, l.level === "MUST" ? "C" : "B");
  }
  return { grade, capped: grade !== modelGrade, misses, unscored };
}

/** Pure. Plain sentences for the fix note: one per missed line. */
export function missSentences(score: RubricScore): string[] {
  return score.misses.map((m) => `Rubric ${m.id}: ${m.why}`);
}
