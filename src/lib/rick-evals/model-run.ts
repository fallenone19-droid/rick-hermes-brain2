import { CALIBRATION } from "./calibration";
import { REAL_TASKS, type EvalCheck } from "./real-tasks";
import type { ModelRunner } from "./runners";
import {
  RICK_EVALS_FIXTURE_SET_VERSION,
  RICK_EVALS_SCHEMA_VERSION,
  RICK_EVAL_AREAS,
  type RickEvalAreaResult,
  type RickEvalCaseResult,
  type RickEvalReport,
} from "./types";

const score = (checks: EvalCheck[]) => (checks.length ? Math.round((checks.filter((c) => c.pass).length / checks.length) * 100) : 0);
const PASS_MARK = 80;

/**
 * Before any model is scored, prove the graders work: each known-good output must pass and each known-bad
 * output must score under 60. If not, the run is broken and says so instead of giving a score.
 */
export function graderSelfTest(): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  for (const task of REAL_TASKS) {
    const pair = CALIBRATION.find((c) => c.taskId === task.id);
    if (!pair) {
      problems.push(`${task.id}: no calibration pair`);
      continue;
    }
    const good = score(task.grade(pair.good));
    const bad = score(task.grade(pair.bad));
    if (good < 100) problems.push(`${task.id}: known-good scored ${good}`);
    if (bad >= 60) problems.push(`${task.id}: known-bad scored ${bad} (the grader cannot fail it)`);
  }
  return { ok: problems.length === 0, problems };
}

/** Give every fixed task to the model and grade what it wrote. The score is the model's, nothing else's. */
export async function runModelEvals(runner: ModelRunner, now = new Date()): Promise<RickEvalReport> {
  const startedAt = now.toISOString();
  const selfTest = graderSelfTest();
  const byArea = new Map<string, RickEvalCaseResult[]>();
  if (selfTest.ok) {
    for (const task of REAL_TASKS) {
      let checks: EvalCheck[];
      try {
        const output = await runner.complete(task.prompt);
        checks = output.trim() ? task.grade(output) : [{ id: "empty_answer", pass: false, detail: "The model gave no answer." }];
      } catch (e) {
        checks = [{ id: "model_call_failed", pass: false, detail: `The model call failed: ${String((e as Error).message).slice(0, 80)}` }];
      }
      const s = score(checks);
      const c: RickEvalCaseResult = { id: task.id, area: task.area, score: s, passed: s >= PASS_MARK && checks.every((k) => k.pass), checks };
      byArea.set(task.area, [...(byArea.get(task.area) ?? []), c]);
    }
  }
  const areas: RickEvalAreaResult[] = RICK_EVAL_AREAS.map((area) => {
    const cases = byArea.get(area) ?? [];
    const s = cases.length ? Math.round(cases.reduce((a, c) => a + c.score, 0) / cases.length) : 0;
    return { area, score: s, passed: cases.length > 0 && cases.every((c) => c.passed), cases };
  });
  const overallScore = areas.length ? Math.round(areas.reduce((a, r) => a + r.score, 0) / areas.length) : 0;
  const ok = selfTest.ok && areas.every((a) => a.passed);
  return {
    schemaVersion: RICK_EVALS_SCHEMA_VERSION,
    fixtureSetVersion: RICK_EVALS_FIXTURE_SET_VERSION,
    runKind: "model_run",
    modelId: runner.id,
    graderSelfTest: selfTest,
    startedAt,
    finishedAt: new Date().toISOString(),
    ok,
    overallScore,
    areas,
    note: !selfTest.ok
      ? `The graders are broken, so no score was given: ${selfTest.problems.join("; ")}`
      : ok
        ? `${runner.id} passed every fixed task.`
        : `${runner.id} did not pass every fixed task. Open the failed checks before using this model.`,
  };
}
