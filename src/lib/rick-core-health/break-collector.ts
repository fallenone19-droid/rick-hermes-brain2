/**
 * The break-test collector: for each guard, a control run first (tests PASS with the guard on), then the same tests with the guard's line
 * switched off (they must FAIL). Only a completed run counts: an error, a timeout, a signal, or output without the test summary is "broken",
 * never a pass and never a catch (a timeout used to look like a failing test, which is failure-as-success, L-001).
 * The file system and the process runner are passed in so the collector is tested without a repo.
 */
import { classifyMutation } from "./score";

export type RunOut = { status: number | null; signal?: string | null; stdout: string; error?: string };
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
    return hasLine ? { state: "broken", why: `non-zero exit but the success line "${marker}" was printed` } : { state: "fail", why: "" };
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
