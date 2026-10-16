import {
  RICK_EVALS_FIXTURE_SET_VERSION,
  RICK_EVALS_SCHEMA_VERSION,
  RICK_EVAL_AREAS,
  type RickEvalAreaResult,
  type RickEvalReport,
} from "./types";
import { RICK_EVAL_FIXTURES } from "./fixtures";
import { gradeAreaCases } from "./graders";

export function runRickEvals(now = new Date()): RickEvalReport {
  const startedAt = now.toISOString();
  const areas: RickEvalAreaResult[] = [];

  for (const area of RICK_EVAL_AREAS) {
    const cases = RICK_EVAL_FIXTURES.areas[area] ?? [];
    const caseResults = gradeAreaCases(area, cases);
    const score =
      caseResults.length === 0
        ? 0
        : Math.round(
            caseResults.reduce((sum, c) => sum + c.score, 0) / caseResults.length,
          );
    const passed = caseResults.length > 0 && caseResults.every((c) => c.passed);
    areas.push({ area, score, passed, cases: caseResults });
  }

  const overallScore =
    areas.length === 0
      ? 0
      : Math.round(areas.reduce((sum, a) => sum + a.score, 0) / areas.length);
  const ok = areas.every((a) => a.passed);
  const finishedAt = new Date().toISOString();

  return {
    schemaVersion: RICK_EVALS_SCHEMA_VERSION,
    fixtureSetVersion: RICK_EVALS_FIXTURE_SET_VERSION,
    startedAt,
    finishedAt,
    ok,
    overallScore,
    areas,
    note: ok
      ? "All fixed eval areas passed on the bundled golden candidates."
      : "One or more areas failed — fix the rubric or golden fixtures before switching models.",
  };
}
