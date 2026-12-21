/**
 * Inspections run in the BACKGROUND. The scheduled doctor has 150 seconds per pass and a larger pull request takes the Inspector
 * longer than that, so the pass was killed mid-inspection every time and the pull request (723) never got a verdict, however many
 * passes tried. Now a pass only starts the inspection as a detached process and picks up the answer on a later pass:
 *   no answer yet, nothing running -> start it, report "RUNNING"
 *   running (live process, under 20 minutes) -> report "RUNNING", start nothing
 *   an answer for this exact patch -> use it (a FAIL answer is handed over once, so the send-back is counted once)
 * Nothing passes without inspection: until the answer exists the doctor does not gate.
 */
import fs from "node:fs";
import path from "node:path";
import { inspectBeforeGate, type GateDecision } from "./gate";
import { patchIdOf } from "./pass-cache";
import { noteOverrideUsed, overrideVerdict, pinnedOverridePublicKey, validOverride } from "./override";
import { inspectorDir } from "./store";
import type { InspectorRunner } from "./types";

/** Max for one background inspection (Reliability plan: 20 min). Over it, the whole process GROUP is killed (it was started detached, so its pid is its group id). */
export const JOB_MAX_MINUTES = 20;
export const OUTCOME_KEEP_HOURS = 48;

type GateArgs = Parameters<typeof inspectBeforeGate>[0];
export type JobArgs = Omit<GateArgs, "runner" | "now">;
type Lock = { pid: number; startedAt: string; patchId: string | null };
type Outcome = { patchId: string | null; at: string; decision: GateDecision; /** Set when a PASS was handed to the doctor the first time; later pickups are marked fromCache. */ reportedAt?: string };

const dir = (hermes: string) => path.join(inspectorDir(hermes), "jobs");
const f = (hermes: string, pr: number, kind: "job" | "lock" | "outcome") => path.join(dir(hermes), `pr-${pr}.${kind}.json`);
const readJson = <T,>(file: string): T | null => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
};
const write = (file: string, v: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(v, null, 1)}\n`, "utf8");
};

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Kill a detached job's whole process group (it is its own group leader). Never throws. */
export function killGroup(pid: number): void {
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGKILL");
    } catch {
      /* already gone */
    }
  }
}

/** Called by the doctor on every pass. `spawnJob` starts the detached process and returns its pid (null if it could not start). */
export async function inspectInBackground(opts: JobArgs & { now?: Date; spawnJob: (jobFile: string) => number | null; loginGate?: () => { ready: boolean; detail: string } }): Promise<GateDecision> {
  const now = opts.now ?? new Date();
  const { spawnJob, loginGate, now: _n, ...args } = opts;
  void _n;
  const patchId = patchIdOf(opts.repoDir, opts.headSha);

  // Michael's password override for THIS exact patch (override.ts): skips only the Inspector. The Supervisor and the human gate still run.
  // Checked first so a saved FAIL or a running job cannot shadow it; it is never written to the pass cache.
  // The record must carry a signature that checks out against the public key pinned on origin/main: a file anyone wrote by hand is ignored.
  const override = validOverride(opts.hermesHome, opts.pr, patchId, pinnedOverridePublicKey(opts.repoDir), now);
  if (override) {
    const first = noteOverrideUsed(opts.hermesHome, override, now);
    return { kind: "pass", verdict: overrideVerdict(override, { branch: opts.branch, roadmapItem: opts.roadmapItem, now }), ...(first ? {} : { fromCache: true }) };
  }

  const out = readJson<Outcome>(f(opts.hermesHome, opts.pr, "outcome"));
  if (out && out.patchId === patchId && now.getTime() - Date.parse(out.at) < OUTCOME_KEEP_HOURS * 3_600_000) {
    // A PASS stays (the pass cache also holds it); anything else is handed over exactly once.
    if (out.decision.kind !== "pass") {
      fs.rmSync(f(opts.hermesHome, opts.pr, "outcome"), { force: true });
      return out.decision;
    }
    // The first pickup of a PASS is the real news; every later pickup (the doctor retries the gate each pass while the Supervisor is down) is the SAVED result:
    // no new inspection ran, nothing was spent, and the caller must not report it again.
    if (out.reportedAt) return { ...out.decision, fromCache: true };
    write(f(opts.hermesHome, opts.pr, "outcome"), { ...out, reportedAt: now.toISOString() } satisfies Outcome);
    return out.decision;
  }

  const lock = readJson<Lock>(f(opts.hermesHome, opts.pr, "lock"));
  if (lock && lock.patchId === patchId && alive(lock.pid) && now.getTime() - Date.parse(lock.startedAt) < JOB_MAX_MINUTES * 60_000) {
    return { kind: "queued", reason: "RUNNING", detail: `started ${lock.startedAt}` };
  }
  // Over its limit, or its patch changed: stop the whole group (claude and anything it started), then start fresh below.
  if (lock && alive(lock.pid)) killGroup(lock.pid);

  // The Claude login is not working (checked for real, outside this job): do not start a job that can only fail and be started again
  // on the next pass. The pull request waits; nothing passes uninspected.
  const gate = loginGate?.();
  if (gate && !gate.ready) return { kind: "queued", reason: "NOT_SIGNED_IN", detail: gate.detail };

  write(f(opts.hermesHome, opts.pr, "job"), { ...args, patchId });
  fs.rmSync(f(opts.hermesHome, opts.pr, "outcome"), { force: true });
  const pid = spawnJob(f(opts.hermesHome, opts.pr, "job"));
  if (pid == null) return { kind: "queued", reason: "ERROR", detail: "the background inspection could not be started" };
  write(f(opts.hermesHome, opts.pr, "lock"), { pid, startedAt: now.toISOString(), patchId } satisfies Lock);
  return { kind: "queued", reason: "RUNNING", detail: "started now" };
}

/** What the detached process runs: the normal inspection, then the answer is written for the next pass to pick up. */
export async function runInspectionJob(hermesHome: string, pr: number, runnerOrChooser: InspectorRunner | ((job: JobArgs) => InspectorRunner)): Promise<GateDecision> {
  const job = readJson<JobArgs & { patchId: string | null }>(f(hermesHome, pr, "job"));
  if (!job) throw new Error(`no job file for pull request ${pr}`);
  const { patchId, ...args } = job;
  let decision: GateDecision;
  try {
    const runner = typeof runnerOrChooser === "function" ? runnerOrChooser(args as JobArgs) : runnerOrChooser;
    decision = await inspectBeforeGate({ ...args, runner });
  } catch (e) {
    decision = { kind: "queued", reason: "ERROR", detail: `the inspection crashed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200) };
  }
  // A queued answer (Claude limit, not signed in, error) is not an answer: the next pass starts a new job.
  if (decision.kind !== "queued") write(f(hermesHome, pr, "outcome"), { patchId, at: new Date().toISOString(), decision } satisfies Outcome);
  fs.rmSync(f(hermesHome, pr, "lock"), { force: true });
  return decision;
}
