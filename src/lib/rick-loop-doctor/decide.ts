/** What the PC-side loop doctor should do on one pass. No network, no secrets. */
import { isWorkerBranch } from "../rick-worker-orchestrator/shared-files-rule";

export const DOCTOR_STALL_MS = 120 * 60 * 1000;
export const PROTECTED_WORKER_PATHS = [
  "scripts/rick-loop-doctor.mts",
  "scripts/rick-loop-doctor.ps1",
  "scripts/rick-permanent-watchdog.ps1",
  "scripts/rick-watchdog-pass.sh",
  "scripts/rick-sentinel.ps1",
  "scripts/sync-hermes.ps1",
  "src/lib/rick-loop-doctor/",
  "src/lib/rick-discord-human-gate/",
  "src/lib/rick-development-supervisor/",
];

export function workerProtectedPrompt(): string {
  return `Protected paths: ${PROTECTED_WORKER_PATHS.join(", ")}. Do not edit these; if your task needs them, stop and report. Branch from the latest origin/main.`;
}

export function taskArea(roadmapItem: string): string {
  const item = roadmapItem.toLowerCase();
  if (item.startsWith("app-") || item.includes("android")) return "app";
  if (item.startsWith("cc-") || item.includes("health") || item.includes("control-center")) return "command-center";
  if (item.startsWith("loop-") || item.includes("watchdog") || item.includes("sentinel") || item.includes("sync")) return "loop";
  const head = item.split("-")[0];
  return head || item;
}

export function launchBlockedByArea(runningItems: string[], nextItem: string): boolean {
  const area = taskArea(nextItem);
  return runningItems.some((item) => taskArea(item) === area);
}

export function publishGiveUp(failures: number): boolean {
  return failures >= 2;
}

/** Real content failures count toward the 2-try close. Everything else is on our side. */
const CONTENT_FAILURE =
  /REBASE_CONFLICT|PATCH_ID_CHANGED|LOOP_FREEZE|SUPERVISOR_REJECT|HANDOFF_DUPLICATE_ACTIVE_KEY|ALREADY_ON_MAIN|ALREADY_MERGED|REFUSE_PUSH_MAIN|REFUSE_FORCE_PUSH_MERGED|WORKER_SHARED_(HANDOFF|LESSONS|PACKAGE)_EDIT|SUPPLY_CHAIN_REFUSED|ABUSE_TESTS_FAILED/;

/**
 * CONTENT: the change itself cannot be gated (conflict, protected files, Supervisor reject).
 * INFRA: permissions (EACCES), git identity, a missing tool, the network, Supervisor unavailable.
 * The doctor never closes a pull request for an INFRA failure.
 */
export function publishFailureKind(message: string): "CONTENT" | "INFRA" {
  return CONTENT_FAILURE.test(message) ? "CONTENT" : "INFRA";
}

export function roadmapItemAlreadyLanded(item: string, rows: GateRow[]): boolean {
  return rows.some((gate) => gate.status === "CONSUMED" && gate.roadmap_item === item);
}

/** A missing heartbeat is stale 15 minutes after the sentinel was installed. */
export function missingHeartbeatIsStale(installedAt: string | null, now: Date, graceMs = 15 * 60 * 1000): boolean {
  const installed = Date.parse(installedAt || "");
  if (!Number.isFinite(installed)) return false;
  return now.getTime() - installed >= graceMs;
}
export const DOCTOR_IDLE_MS = 60 * 60 * 1000;
export const DOCTOR_BLOCKED_STUCK_MS = 15 * 60 * 1000;

export const LOOP_FILE_PREFIXES = [
  "scripts/rick-loop-doctor.mts",
  "scripts/rick-gates-ref-poll.ps1",
  "scripts/rick-post-approve-auto-sync.ps1",
  "scripts/rick-permanent-watchdog.ps1",
  // Install and sync scripts: a worker added its own script to rick-canonical-sync.ps1 (PR 633). The canonical sync already
  // picks up everything named in scripts/RICK_INSTRUCTION_SCRIPTS.txt, which workers may still edit, so they never need these.
  "scripts/rick-canonical-sync.ps1",
  "scripts/sync-hermes.ps1",
  "scripts/pull-sync.ps1",
  "scripts/bootstrap-windows.ps1",
  "scripts/install-rick.sh",
  "scripts/rick-canonical-repo-runtime-ps51-native.ps1",
  // The global worker prompt: every worker reads it, so a worker PR must never change it (PR 637 and PR 645 both did).
  "src/lib/rick-worker-orchestrator/worker-launch-prompt.ts",
  "src/lib/rick-loop-doctor/",
  "src/lib/rick-discord-human-gate/",
];

/** Who is asking to change loop files: the pull request's branch, whether a person hand-ran the gate, and the trust-ladder level (RICK_TRUST_LADDER.json; Michael is the only one who raises it). */
export type LoopEditor = { branch: string; manual: boolean; level: number };

/**
 * Loop files are changed by Claude Code (any branch that is not a worker's) at every level, and by Rick's own workers only from Level 2 on, which Michael has to approve.
 * The `loop-` item name is still required, but it is never enough: a worker that renames its task to loop-* is still a worker, so at Level 0 or 1 its pull request is refused.
 */
export function loopEditAllowed(roadmapItem: string, files: string[], editor: LoopEditor): boolean {
  const touches = files.some((file) => LOOP_FILE_PREFIXES.some((prefix) => file.replace(/\\/g, "/").includes(prefix)));
  if (!touches) return true;
  if (!roadmapItem.startsWith("loop-")) return false;
  return !isWorkerBranch(editor.branch, editor.manual) || editor.level >= 2;
}

/** A pass is healthy when a worker is running, Michael has a gate, or the queue is empty. */
export function invariantHolds(opts: { workerRunning: boolean; gateWaiting: boolean; queueEmpty: boolean }): boolean {
  return opts.workerRunning || opts.gateWaiting || opts.queueEmpty;
}
/**
 * Worker approvals waiting on Michael before Rick stops starting more (a flood guard, not a clash rule). 3 was too low:
 * three waiting approvals, two of them Claude Code's own PRs, left Rick idle with 20 ready tasks for 40 minutes
 * (2026-10-16). Clashes are decided by files (launch filter), and only worker approvals count here.
 */
export const DOCTOR_WAITING_GATE_CAP = 8;

/** Approvals that count toward the cap: worker pull requests. Claude Code's own (branch claude/...) never hold the queue. */
export function countWorkerGatesWaiting(rows: Array<{ status?: string | null; branch?: string | null }>): number {
  return rows.filter((g) => String(g.status || "") === "PENDING" && !String(g.branch || "").startsWith("claude/")).length;
}
export const DOCTOR_DAILY_LAUNCH_CAP = 10;
/** At this fill level of /tmp no new worker starts. */
export const TMP_STOP_PERCENT = 90;
/** A launch with no worker agent after this long never started. */
export const DOCTOR_LAUNCH_STUCK_MS = 15 * 60 * 1000;
/** No branch and no pull request this long after the start: nothing is being produced (the idle clock; only real progress resets it). */
export const DOCTOR_NO_PROGRESS_MS = 60 * 60 * 1000;
/** A finished job waiting for the Inspector is NOT running: it holds no worker slot. At most this many may wait before launches pause. */
export const AWAITING_INSPECTION_CAP = 5;
/** How long a pull request may wait for inspection before Michael is told (it is never failed or retried for waiting). */
export const AWAITING_INSPECTION_MAX_MS = 24 * 60 * 60 * 1000;

export type DoctorJob = {
  id: string;
  taskId: string;
  roadmapItem: string;
  startedAt: string | null;
  /** How many times the doctor has already failed this task. */
  doctorRetries: number;
  /** A local practice job (the local lane's tagged tasks): a failure puts the task back to try again, never an escalation or an alert. */
  localPractice?: boolean;
  runStatus: string;
  prNumber: number | null;
  prAlreadyGated: boolean;
  /** The Supervisor already gave a verdict on this pull request that needs Michael (not approved, do not retry). */
  prBlocked?: boolean;
  /** A launch that never got a worker agent (no agent id, no start). It is not running, whatever its state says. */
  neverBound?: boolean;
  createdAt?: string | null;
  /** The hard deadline written on the job record when it was created. */
  deadlineAt?: string | null;
  /** Last real progress event (branch or pull request first seen). */
  lastProgressAt?: string | null;
};

export type DoctorAction =
  | { kind: "publish_gate"; jobId: string; taskId: string; roadmapItem: string; prNumber: number }
  | { kind: "close_done"; jobId: string; taskId: string; roadmapItem: string; prNumber: number }
  | { kind: "hold_for_michael"; jobId: string; taskId: string; roadmapItem: string; prNumber: number }
  | { kind: "fail_job"; jobId: string; taskId: string; roadmapItem: string; reason: string; retry: boolean; runEnded: boolean }
  /** Michael pressed STOP: this running job is ended (its agent confirmed stopped), its task goes back to READY, nothing is counted as a failure. */
  | { kind: "stop_job"; jobId: string; taskId: string; roadmapItem: string; runEnded: boolean }
  /** `only`: the Pause is on but names these lanes; the launch may use no other. */
  | { kind: "launch_next"; only?: string[] }
  | { kind: "plan_tasks" }
  | { kind: "alert_idle" }
  | { kind: "no_launch"; reason: string }
  | { kind: "alert_skipped"; taskId: string; roadmapItem: string; reason: string }
  | { kind: "refresh_gate"; gateId: string; prNumber: number; branch: string; roadmapItem: string }
  | { kind: "heal"; key: string; line: string };

export type GateRow = {
  gate_id?: string;
  status?: string;
  stale_reason?: string | null;
  pr_number?: number | null;
  branch?: string | null;
  roadmap_item?: string | null;
  requested_action?: string | null;
  bound_base_sha?: string | null;
  stale_at?: string | null;
  created_at?: string | null;
};

/** Phone and Discord approvals both sit here until the reconciler lands them. */
/**
 * Count consecutive passes an approved gate failed to land. Alert once, on the
 * second failed pass in a row. A pass without a failure resets that gate.
 */
export function trackLandFailures(
  previous: Record<string, number>,
  failed: Array<{ key: string; reason: string }>,
): { counts: Record<string, number>; alerts: Array<{ key: string; reason: string }> } {
  const counts: Record<string, number> = {};
  const alerts: Array<{ key: string; reason: string }> = [];
  for (const failure of failed) {
    if (counts[failure.key]) continue;
    counts[failure.key] = (previous[failure.key] || 0) + 1;
    if (counts[failure.key] === 2) alerts.push(failure);
  }
  return { counts, alerts };
}

/** Approved gates the land step reported as not landed this pass. */
export function unlandedFromLandLines(lines: string[]): Array<{ key: string; reason: string }> {
  const out: Array<{ key: string; reason: string }> = [];
  for (const line of lines) {
    const stayed = line.match(/^Pull request (\S+) stayed unmerged \((.*)\)\.$/);
    if (stayed) out.push({ key: stayed[1], reason: stayed[2] });
    const wake = line.match(/^Could not queue the merge wake for (\S+)\.$/);
    if (wake) out.push({ key: wake[1], reason: "MERGE_WAKE_NOT_QUEUED" });
  }
  return out;
}

export function approvedGatesAwaitingLand(rows: GateRow[]): GateRow[] {
  return rows
    .filter((gate) => {
      if (!gate.gate_id || !/^dhg_[a-f0-9]+$/.test(gate.gate_id)) return false;
      if (String(gate.status) !== "APPROVED") return false;
      if (gate.requested_action && gate.requested_action !== "MERGE_APPROVED_PR") return false;
      return true;
    })
    // Oldest first: a morning bulk approval lands in the order the work was built. Each land moves main, and
    // the next one is rebased or re-gated by the usual rules if it now clashes.
    .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.gate_id).localeCompare(String(b.gate_id)));
}

/** Stale gate refresh: open pull request, newest gate, created within the last day. Older gates stay archived. */
export function gatesNeedingRefresh(rows: GateRow[], openPrs: ReadonlySet<number>, now = new Date()): GateRow[] {
  const newest = new Map<number, GateRow>();
  for (const gate of rows) {
    const pr = Number(gate.pr_number);
    if (!pr) continue;
    const prev = newest.get(pr);
    const when = Date.parse(String(gate.created_at || ""));
    const prevWhen = Date.parse(String(prev?.created_at || ""));
    if (!prev || when >= prevWhen) newest.set(pr, gate);
  }
  const dayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  const candidates: GateRow[] = [];
  for (const gate of rows) {
    const pr = Number(gate.pr_number);
    if (!pr || !gate.branch || !gate.gate_id) continue;
    if (gate.status !== "STALE") continue;
    if (gate.stale_reason !== "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN") continue;
    if (!openPrs.has(pr)) continue;
    if (newest.get(pr)?.gate_id !== gate.gate_id) continue;
    const created = Date.parse(String(gate.created_at || ""));
    if (!Number.isFinite(created) || created < dayAgo) continue;
    candidates.push(gate);
  }
  candidates.sort((a, b) => Date.parse(String(b.created_at || "")) - Date.parse(String(a.created_at || "")));
  return candidates.slice(0, 1);
}

/** Hard guard. Main is never pushed. A merged or closed pull request branch is never force-pushed. */
export function pushGuard(branch: string, prStatusLine: string): "allow" | "REFUSE_PUSH_MAIN" | "REFUSE_FORCE_PUSH_MERGED" {
  const name = branch.replace(/^refs\/heads\//, "");
  if (name === "main" || name === "master") return "REFUSE_PUSH_MAIN";
  if (/\b(merged|closed)\b/i.test(prStatusLine)) return "REFUSE_FORCE_PUSH_MERGED";
  return "allow";
}

export type BlockedTaskRow = {
  task_id: string;
  roadmap_item: string;
  state: string;
  depends_on: string[];
  priority: number;
};

/** Why the next queued tasks are not ready. Names the unmet dependency. */
export function explainBlockedTasks(tasks: BlockedTaskRow[]): string[] {
  const byId = new Map(tasks.map((task) => [task.task_id, task]));
  const open = tasks.filter(
    (task) =>
      task.state !== "DONE" &&
      task.state !== "RUNNING" &&
      task.state !== "READY" &&
      task.state !== "FAILED_RETRYABLE" &&
      task.state !== "APPROVED_PENDING_RESUME",
  );
  const heads = open.filter((task) => task.priority < 40);
  const later = open.filter((task) => task.priority >= 40).sort((a, b) => a.priority - b.priority)[0];
  const show = (later ? [...heads, later] : heads).sort((a, b) => a.priority - b.priority);
  return show.map((task) => {
    const unmet = task.depends_on
      .map((id) => byId.get(id))
      .filter((dep): dep is BlockedTaskRow => Boolean(dep && dep.state !== "DONE"));
    if (!unmet.length && task.state === "BLOCKED_DEPENDENCY") {
      return `${task.roadmap_item} is blocked even though its dependencies are done.`;
    }
    if (unmet.length) return `${task.roadmap_item} is blocked by ${unmet.map((dep) => dep.roadmap_item).join(", ")}.`;
    return `${task.roadmap_item} is ${task.state}.`;
  });
}

/** Files a later worker should leave alone because a landed pull request already changed them. */
export function filesAlreadyLanded(landedFiles: string[], workerFiles: string[]): string[] {
  const landed = new Set(landedFiles.map((file) => file.replace(/\\/g, "/")));
  return workerFiles.filter((file) => landed.has(file.replace(/\\/g, "/")));
}

export function dropLandedWorkNote(pr: number, files: string[]): string {
  const list = files.length ? files.join(", ") : "the files that pull request already changed";
  return `Pull request ${pr} is on main. Drop these, they are already done: ${list}. Rebase onto origin/main and continue only the page work that pull request did not already do.`;
}

export function prNumberFromUrl(url: string | null | undefined): number | null {
  const match = String(url || "").match(/\/pull\/(\d+)\b/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

/** The provider run is over (finished or failed), so there is no agent left to stop. */
export function runAlreadyEnded(runStatus: string): boolean {
  return ["FINISHED", "ERROR", "FAILED", "CANCELLED", "CANCELED", "EXPIRED"].includes(runStatus.toUpperCase());
}

/** The job-record patch for a branch or pull request seen: the FIRST sighting is the progress event; later sightings of the same branch never move it (write once). */
export function firstProgressPatch(existing: string | null | undefined, nowIso: string): { last_progress_at?: string } {
  return existing ? {} : { last_progress_at: nowIso };
}

/** When the job's idle clock last started: the newest valid progress time (not in the future), else the start, else the creation time. */
export function idleSince(job: Pick<DoctorJob, "lastProgressAt" | "startedAt" | "createdAt">, now: Date): string | null {
  const valid = (iso: string | null | undefined): number | null => {
    const t = Date.parse(iso || "");
    return Number.isFinite(t) && t <= now.getTime() ? t : null;
  };
  const times = [valid(job.lastProgressAt), valid(job.startedAt ?? job.createdAt ?? null)].filter((t): t is number => t !== null);
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

export function runDisposition(job: DoctorJob, now: Date): { fail: boolean; reason: string } | { publish: true } | { close: true } | { hold: true } | { wait: true } {
  const status = job.runStatus.toUpperCase();
  // A job with no start time used to have age 0 forever (ageMs of null), so no age rule could ever fire on it: use the creation time.
  const age = ageMs(job.startedAt ?? job.createdAt ?? null, now);
  // A run that FINISHED with a pull request has produced its result. Collect it however old the job is; never
  // fail and retry finished work (that burns a daily launch). Only a run still going, or one that produced no
  // pull request, can fail for age or for nothing to show.
  if (status === "FINISHED" && job.prNumber) {
    if (job.prAlreadyGated) return { close: true };
    if (job.prBlocked) return { hold: true };
    return { publish: true };
  }
  if (status === "FINISHED") return { fail: true, reason: "FINISHED_NO_PR" };
  if (job.neverBound && ageMs(job.createdAt ?? null, now) >= DOCTOR_LAUNCH_STUCK_MS) return { fail: true, reason: "LAUNCH_NEVER_BOUND" };
  // The deadline on the job record (Fix 1) is checked first; the 120 min age stays as the backstop for records without one.
  if (job.deadlineAt && now.getTime() >= Date.parse(job.deadlineAt)) return { fail: true, reason: "JOB_OVER_DEADLINE" };
  if (age >= DOCTOR_STALL_MS) return { fail: true, reason: "JOB_OVER_120_MIN" };
  // Idle clock (L-022): no pull request for 60 minutes since the last REAL progress event (a branch first seen), or since the start when there is none. An event that
  // is not a valid past time grants no time (it falls back to the start), and one old event never exempts a job for ever.
  if (!job.prNumber && ageMs(idleSince(job, now), now) >= DOCTOR_NO_PROGRESS_MS) return { fail: true, reason: "JOB_NO_PROGRESS" };
  if (["ERROR", "FAILED", "CANCELLED", "CANCELED", "EXPIRED"].includes(status)) {
    return { fail: true, reason: status };
  }
  return { wait: true };
}

function ageMs(iso: string | null, now: Date): number {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return 0;
  return now.getTime() - t;
}

export function planDoctorPass(opts: {
  now: Date;
  jobs: DoctorJob[];
  runnableTaskCount: number;
  waitingGateCount: number;
  launchesToday: number;
  lastProgressAt: string | null;
  idleAlertOpen: boolean;
  heals: Array<{ key: string; line: string }>;
  refresh?: GateRow[];
  runningAreas?: string[];
  nextRoadmapItem?: string | null;
  /** Night shift raises these overnight. Left out, the plain constants apply. */
  caps?: { dailyLaunch?: number; waitingGate?: number };
  /** How full the temporary space is. At or above TMP_STOP_PERCENT no worker starts (tools die at 100%). */
  tmpUsedPercent?: number;
  /** Finished pull requests waiting for the Inspector (they hold no worker slot, but too many pause launches). */
  awaitingInspectionCount?: number;
  /** The estimated spend of this credit period has reached the monthly cap: launch nothing. */
  /** Michael's pause switch (RICK_PAUSE.json): no new worker starts, whatever else is true. Reason in plain words. */
  pausedReason?: string | null;
  /** Lanes the Pause still lets START (RICK_PAUSE.json "allow"). Only meaningful with pausedReason; never with the STOP button. */
  pauseAllows?: string[];
  /** Michael's STOP button (RICK_KILL_SWITCH.json): every running job is ended and NOTHING new happens: no launch, no gate, no inspection, no plan. Stronger than the pause switch. */
  stopped?: boolean;
  spendCapReached?: boolean;
  /** Why Michael's Cursor dashboard readings stop launches (a Pro+ bucket at 90%, on-demand in use, a reading too old once the credit is gone), or null. */
  spendBucketsBlocked?: string | null;
  /** How many workers may run at once (the launcher limit). Left out: 1. */
  maxWorkers?: number;
}): DoctorAction[] {
  if (opts.stopped) {
    // STOP: end what runs, start and gate nothing. A job whose run is already over is left alone (it is gated after Start).
    const stopActions: DoctorAction[] = [];
    for (const job of opts.jobs) {
      if (job.neverBound || !runAlreadyEnded(job.runStatus)) stopActions.push({ kind: "stop_job", jobId: job.id, taskId: job.taskId, roadmapItem: job.roadmapItem, runEnded: Boolean(job.neverBound) || runAlreadyEnded(job.runStatus) });
    }
    if (opts.runnableTaskCount > 0) stopActions.push({ kind: "no_launch", reason: "Rick is stopped (Michael pressed Stop)" });
    return stopActions;
  }
  const actions: DoctorAction[] = [];
  for (const heal of opts.heals) actions.push({ kind: "heal", key: heal.key, line: heal.line });
  for (const gate of opts.refresh || []) {
    actions.push({
      kind: "refresh_gate",
      gateId: String(gate.gate_id),
      prNumber: Number(gate.pr_number),
      branch: String(gate.branch),
      roadmapItem: String(gate.roadmap_item || `pr-${gate.pr_number}`),
    });
  }

  // The reaper comes FIRST: stuck jobs are failed (and their slots freed) before anything slow such as an inspection runs, so a pass that
  // runs out of time can never skip the reaping.
  const reaped: DoctorAction[] = [];
  let runningCount = 0;
  for (const job of opts.jobs) {
    const what = runDisposition(job, opts.now);
    if ("publish" in what) {
      actions.push({
        kind: "publish_gate",
        jobId: job.id,
        taskId: job.taskId,
        roadmapItem: job.roadmapItem,
        prNumber: job.prNumber!,
      });
      continue;
    }
    if ("hold" in what) {
      actions.push({
        kind: "hold_for_michael",
        jobId: job.id,
        taskId: job.taskId,
        roadmapItem: job.roadmapItem,
        prNumber: job.prNumber!,
      });
      continue;
    }
    if ("close" in what) {
      actions.push({
        kind: "close_done",
        jobId: job.id,
        taskId: job.taskId,
        roadmapItem: job.roadmapItem,
        prNumber: job.prNumber!,
      });
      continue;
    }
    if ("fail" in what) {
      const retry = job.doctorRetries < 1 || job.localPractice === true;
      reaped.push({
        kind: "fail_job",
        jobId: job.id,
        taskId: job.taskId,
        roadmapItem: job.roadmapItem,
        reason: what.reason,
        retry,
        runEnded: runAlreadyEnded(job.runStatus),
      });
      if (!retry) {
        reaped.push({
          kind: "alert_skipped",
          taskId: job.taskId,
          roadmapItem: job.roadmapItem,
          reason: what.reason,
        });
      }
      continue;
    }
    runningCount += 1;
  }
  actions.unshift(...reaped);

  const gateWaiting = opts.waitingGateCount > 0;
  const dailyCap = opts.caps?.dailyLaunch ?? DOCTOR_DAILY_LAUNCH_CAP;
  const gateCap = opts.caps?.waitingGate ?? DOCTOR_WAITING_GATE_CAP;
  const maxWorkers = Math.max(1, opts.maxWorkers ?? 1);
  const sameArea = Boolean(
    opts.nextRoadmapItem && launchBlockedByArea(opts.runningAreas || [], opts.nextRoadmapItem),
  );
  // Why nothing starts, in the order the rules apply. Empty: a worker may start.
  const pausedOnly = Boolean(opts.pausedReason) && !opts.stopped && (opts.pauseAllows?.length ?? 0) > 0;
  const blockedBecause = opts.pausedReason && !pausedOnly
    ? `Rick is paused (${opts.pausedReason})`
    : opts.spendCapReached
    ? "the monthly Cursor spend cap is reached"
    : opts.spendBucketsBlocked
    ? opts.spendBucketsBlocked
    : opts.launchesToday >= dailyCap
      ? `today's launch limit (${dailyCap}) is used up`
      : (opts.tmpUsedPercent ?? 0) >= TMP_STOP_PERCENT
      ? `the PC's temporary space is ${opts.tmpUsedPercent}% full (new workers stop at ${TMP_STOP_PERCENT}%)`
      : (opts.awaitingInspectionCount ?? 0) >= AWAITING_INSPECTION_CAP
        ? `paused for inspection capacity (${opts.awaitingInspectionCount} pull requests are waiting for the Inspector, limit ${AWAITING_INSPECTION_CAP})`
        : opts.waitingGateCount >= gateCap
        ? `${opts.waitingGateCount} worker approvals are waiting on Michael (limit ${gateCap})`
        : runningCount >= maxWorkers
          ? `${runningCount} of ${maxWorkers} worker slots are in use`
          : actions.some((a) => a.kind === "publish_gate")
            ? "a pull request is being gated this pass"
            : sameArea
              ? "the next task is in the same area as a running one"
              : "";
  if (!blockedBecause) {
    if (opts.runnableTaskCount > 0) actions.push(pausedOnly ? { kind: "launch_next", only: [...(opts.pauseAllows ?? [])] } : { kind: "launch_next" });
    else if (!pausedOnly) actions.push({ kind: "plan_tasks" });
  } else if (opts.runnableTaskCount > 0) {
    actions.push({ kind: "no_launch", reason: blockedBecause });
  }

  const progressAge = ageMs(opts.lastProgressAt, opts.now);
  const progressing = gateWaiting;
  if (!progressing && progressAge >= DOCTOR_IDLE_MS && !opts.idleAlertOpen) {
    actions.push({ kind: "alert_idle" });
  }
  return actions;
}
