/**
 * The break-test collector: for each guard, a control run first (tests PASS with the guard on), then the same tests with the guard's line
 * switched off (they must FAIL). Only a completed run counts: an error, a timeout, a signal, or output without the test summary is "broken",
 * never a pass and never a catch (a timeout used to look like a failing test, which is failure-as-success, L-001).
 * The file system and the process runner are passed in so the collector is tested without a repo.
 */
import { classifyMutation } from "./score";

export type RunOut = { status: number | null; signal?: string | null; stdout: string; stderr?: string; error?: string };
export type Mutation = { guard: string; file: string; find: string; replace: string; run: readonly string[]; /** A smoke script (no TAP): its success line. Pass = exit 0 with the line; fail = a non-zero exit that ended on its own (an assertion threw) without the line. */ marker?: string };
export type MutationIo = { read: (file: string) => string; write: (file: string, text: string) => void; run: (cmd: readonly string[]) => RunOut };

export type RunState = { state: "pass" | "fail" | "broken"; why: string };

/** pass: exit 0 and "# fail 0" with passes. fail: a real failing test (non-zero exit AND "# fail N" with N above 0). broken: anything else. */
export function judgeRun(r: RunOut, marker?: string): RunState {
  if (r.error) return { state: "broken", why: `the test command could not run (${r.error})` };
  if (r.signal) return { state: "broken", why: `the test command was killed (${r.signal}), probably a timeout` };
  if (r.status === null) return { state: "broken", why: "the test command did not finish" };
  if (marker) {
    const hasLine = r.stdout.split("\n").some((l) => l.trim() === marker);
    if (r.status === 0) return hasLine ? { state: "pass", why: "" } : { state: "broken", why: `exit 0 but no "${marker}" line` };
    if (hasLine) return { state: "broken", why: `non-zero exit but the success line "${marker}" was printed` };
    // A real failure is an assertion that threw. A syntax error, a missing import or a crash before the checks ran is NOT a catch (failure-as-success, L-001).
    const out = `${r.stdout}\n${r.stderr ?? ""}`;
    if (!/AssertionError|ERR_ASSERTION/.test(out)) return { state: "broken", why: `exit ${r.status} without an assertion failure (a crash, syntax or import error does not prove the guard)` };
    if (/SyntaxError|Cannot find module|ERR_MODULE_NOT_FOUND|ReferenceError|TypeError/.test(out) && !/ERR_ASSERTION/.test(out)) return { state: "broken", why: "the script crashed before its checks ran" };
    return { state: "fail", why: "" };
  }
  const pass = Number(/^# pass (\d+)/m.exec(r.stdout)?.[1] ?? NaN);
  const fail = Number(/^# fail (\d+)/m.exec(r.stdout)?.[1] ?? NaN);
  if (!Number.isFinite(pass) || !Number.isFinite(fail)) return { state: "broken", why: "the test output has no summary (it did not complete)" };
  if (r.status === 0) return fail === 0 && pass > 0 ? { state: "pass", why: "" } : { state: "broken", why: `exit 0 but ${pass} passed and ${fail} failed` };
  return fail > 0 ? { state: "fail", why: "" } : { state: "broken", why: `exit ${r.status} with no failing test` };
}

export function evaluateMutation(m: Mutation, io: MutationIo): { caught: boolean; why: string } {
  const original = io.read(m.file);
  const found = original.includes(m.find);
  if (!found) return classifyMutation({ found: false, controlPassed: false, mutatedPassed: true });
  const control = judgeRun(io.run(m.run), m.marker);
  if (control.state !== "pass") return { caught: false, why: control.state === "broken" ? `control run is broken: ${control.why}` : "the tests fail even with the guard on, so nothing is proven" };
  let mutated: RunState;
  try {
    io.write(m.file, original.replace(m.find, m.replace));
    mutated = judgeRun(io.run(m.run), m.marker);
  } finally {
    io.write(m.file, original);
  }
  if (mutated.state === "broken") return { caught: false, why: `the run with the guard off is broken, not a catch: ${mutated.why}` };
  return classifyMutation({ found: true, controlPassed: true, mutatedPassed: mutated.state === "pass" });
}

/**
 * A full-suite refresh counts as COMPLETED only when it was not killed or failed to start (no error, no signal, a real exit code) and the exit code agrees
 * with the TAP summary: exit 0 with "# fail 0", or a non-zero exit with failing (or cancelled) tests. A red suite that finished normally is accepted
 * (it is the thing being measured); a timeout, a kill or output that contradicts the exit code is not.
 */
export function suiteRunCompleted(r: { status: number | null; signal?: string | null; error?: string; stdout: string }): { ok: boolean; why: string } {
  if (r.error) return { ok: false, why: `the suite could not run (${r.error})` };
  if (r.signal) return { ok: false, why: `the suite run was killed (${r.signal}), probably a timeout` };
  if (r.status === null) return { ok: false, why: "the suite run did not finish" };
  const n = (re: RegExp) => { const m = re.exec(r.stdout); return m ? Number(m[1]) : null; };
  const fail = n(/^# fail (\d+)/m);
  const cancelled = n(/^# cancelled (\d+)/m) ?? 0;
  const tests = n(/^# tests (\d+)/m);
  if (fail == null || tests == null) return { ok: false, why: "the suite output has no summary" };
  if (r.status === 0 && (fail > 0 || cancelled > 0)) return { ok: false, why: `exit 0 but ${fail} failing and ${cancelled} cancelled` };
  if (r.status !== 0 && fail === 0 && cancelled === 0) return { ok: false, why: `exit ${r.status} with no failing test` };
  return { ok: true, why: "" };
}

/** The break-test area from the evaluation of every guard: exact fraction caught, one line per guard with its reason. The script calls exactly this. */
export function collectBreaks(mutations: readonly Mutation[], io: MutationIo): { caught: number; total: number; score: number; details: string[] } {
  let caught = 0;
  const details: string[] = [];
  for (const m of mutations) {
    const c = evaluateMutation(m, io);
    if (c.caught) caught += 1;
    details.push(`${c.caught ? "CAUGHT " : "MISSED "} ${m.guard}${c.caught ? "" : `: ${c.why}`}`);
  }
  return { caught, total: mutations.length, score: mutations.length ? caught / mutations.length : 0, details };
}
