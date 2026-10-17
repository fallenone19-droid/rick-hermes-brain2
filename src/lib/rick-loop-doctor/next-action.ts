/**
 * "Always knows what to do next."
 *  1. Every task, worker job and gate state has an owner, a next action and a time limit (STATE_RULES). The types
 *     force a rule for every state, so a new state cannot be added without one.
 *  2. assessLoop() turns the live state into one line for Health: "Rick is doing X" or
 *     "Rick is waiting on Y because Z", and lists anything past its time limit.
 *  3. checkIdle(): READY work, nothing running, no progress for 30+ minutes. Names the cause when it is known
 *     (daily limit, quiet hours, workers off, same-area clash, a failed launch) and flags it as UNEXPLAINED when
 *     it is not, which is the case to alert on.
 * Nothing here changes state. It reads, explains and reports.
 */
import type { RoadmapTaskState, WorkerJobState } from "../rick-worker-orchestrator/types";

export const IDLE_SELF_CHECK_MS = 30 * 60 * 1000;

export type Owner = "rick" | "worker" | "michael" | "claude" | "none";
export type StateRule = { owner: Owner; next: string; limitMinutes: number | null };
export type GateState = "PENDING" | "APPROVED" | "DENIED" | "STALE" | "CONSUMED" | "CANCELLED";

export const TASK_RULES: Record<RoadmapTaskState, StateRule> = {
  READY: { owner: "rick", next: "start a worker on it", limitMinutes: 30 },
  RUNNING: { owner: "worker", next: "wait for the worker, then publish its pull request", limitMinutes: 120 },
  WAITING_HUMAN_FOREGROUND: { owner: "michael", next: "wait for Michael to finish the step only he can do", limitMinutes: 24 * 60 },
  PARKED_AWAITING_HUMAN: { owner: "claude", next: "Claude Code builds it by hand (it changes loop files)", limitMinutes: 24 * 60 },
  APPROVED_PENDING_RESUME: { owner: "rick", next: "resume the task after the approval", limitMinutes: 30 },
  BLOCKED_DEPENDENCY: { owner: "none", next: "wait for the task it depends on", limitMinutes: 7 * 24 * 60 },
  AWAITING_INSPECTION: { owner: "rick", next: "wait for the Inspector, then publish the approval gate", limitMinutes: 24 * 60 },
  DONE: { owner: "none", next: "nothing, it is finished", limitMinutes: null },
  FAILED_RETRYABLE: { owner: "rick", next: "try it once more", limitMinutes: 30 },
  ESCALATED: { owner: "claude", next: "a person looks at why it failed twice", limitMinutes: 12 * 60 },
};

export const JOB_RULES: Record<WorkerJobState, StateRule> = {
  QUEUED: { owner: "rick", next: "launch the worker", limitMinutes: 15 },
  LAUNCHING: { owner: "rick", next: "confirm the worker started", limitMinutes: 15 },
  RUNNING: { owner: "worker", next: "wait for the worker to finish", limitMinutes: 120 },
  SUCCEEDED: { owner: "rick", next: "publish the approval gate for its pull request", limitMinutes: 30 },
  FAILED_RETRYABLE: { owner: "rick", next: "relaunch or skip it", limitMinutes: 30 },
  FAILED_TERMINAL: { owner: "none", next: "nothing, the failure is recorded", limitMinutes: null },
  CANCELLED: { owner: "none", next: "nothing, it was cancelled", limitMinutes: null },
  UNKNOWN_RECONCILE_REQUIRED: { owner: "rick", next: "ask the provider what happened to it", limitMinutes: 15 },
};

export const GATE_RULES: Record<GateState, StateRule> = {
  PENDING: { owner: "michael", next: "wait for Michael to approve or deny", limitMinutes: 24 * 60 },
  APPROVED: { owner: "rick", next: "land the pull request and install it", limitMinutes: 15 },
  STALE: { owner: "rick", next: "refresh the gate on top of main", limitMinutes: 30 },
  DENIED: { owner: "none", next: "nothing, Michael said no", limitMinutes: null },
  CONSUMED: { owner: "none", next: "nothing, it landed", limitMinutes: null },
  CANCELLED: { owner: "none", next: "nothing, it was cancelled", limitMinutes: null },
};

export type TaskRow = { task_id: string; roadmap_item: string; state: string; updated_at?: string | null; blocked_reason?: string | null; depends_on?: string[]; priority?: number };
export type JobRow = { id: string; roadmap_item: string; state: string; updated_at?: string | null; started_at?: string | null };
export type GateInfo = { gate_id?: string; status?: string; roadmap_item?: string | null; pr_number?: number | null; created_at?: string | null; stale_at?: string | null };

export type LoopContext = {
  /** Michael's pause switch is on: the reason, or null/undefined when not paused. */
  pausedReason?: string | null;
  /** Night shift is ON and the quiet hours are running: only work that cannot clash with what is open may start. */
  nightShiftNow: boolean;
  /** Cursor refused the last launch because the account is out of credits. */
  cursorOutOfCredits: boolean;
  /** When the credits renew, as a calendar date (YYYY-MM-DD), if Michael has said. */
  cursorRenewsOn: string | null;
  launchesToday: number;
  dailyLaunchCap: number;
  waitingGates: number;
  waitingGateCap: number;
  areaClash: boolean;
  launchProblem: string | null;
};

export type Overdue = { kind: "task" | "job" | "gate"; id: string; item: string; state: string; minutes: number; limitMinutes: number; owner: Owner; next: string };

export type IdleCheck =
  | { idle: false }
  | { idle: true; minutes: number; readyCount: number; explained: boolean; reason: string };

export type LoopAssessment = {
  headline: string;
  doing: string | null;
  waitingOn: string | null;
  because: string | null;
  overdue: Overdue[];
  idle: IdleCheck;
  at: string;
};

const minutesSince = (iso: string | null | undefined, now: Date): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.round((now.getTime() - t) / 60000)) : null;
};

const READY_STATES = ["READY", "FAILED_RETRYABLE", "APPROVED_PENDING_RESUME"];

/**
 * A STALE gate whose pull request was re-gated later (a newer gate is waiting, approved or already landed) is
 * history, not a task: refreshing it would re-gate work that is already handled (loop-ramp-safety, PR 566,
 * 2026-10-15: the old gate stayed STALE for 24 hours and was reported as overdue every pass after it had landed).
 */
export function staleGateIsReplaced(gate: GateInfo, gates: GateInfo[]): boolean {
  if (gate.status !== "STALE") return false;
  // A redone item gets a numeric suffix (loop-roadmap-number-clarity redone as loop-roadmap-number-clarity-2).
  const base = (name: unknown) => String(name || "").replace(/-\d+$/, "");
  const item = base(gate.roadmap_item);
  if (gate.pr_number == null && !item) return false;
  const made = Date.parse(String(gate.created_at || ""));
  return gates.some((other) => {
    if (other === gate || other.gate_id === gate.gate_id) return false;
    // Same pull request, or the same roadmap item redone on a new pull request (580 was redone as 581).
    const samePr = gate.pr_number != null && Number(other.pr_number) === Number(gate.pr_number);
    const sameItem = item !== "" && base(other.roadmap_item) === item;
    if (!samePr && !sameItem) return false;
    if (!["PENDING", "APPROVED", "CONSUMED"].includes(String(other.status))) return false;
    const when = Date.parse(String(other.created_at || ""));
    return !Number.isFinite(made) || !Number.isFinite(when) || when >= made;
  });
}

/** Past-the-limit items, worst first. A state with no rule is itself reported, so nothing is ownerless. */
export function findOverdue(opts: { tasks: TaskRow[]; jobs: JobRow[]; gates: GateInfo[]; now: Date; knownWaitReason?: string }): Overdue[] {
  const out: Overdue[] = [];
  const check = (kind: Overdue["kind"], id: string, item: string, state: string, since: string | null | undefined, rules: Record<string, StateRule>) => {
    const rule = rules[state];
    if (!rule) {
      out.push({ kind, id, item, state, minutes: 0, limitMinutes: 0, owner: "claude", next: `no rule exists for the state ${state}; add one` });
      return;
    }
    if (rule.limitMinutes == null) return;
    const age = minutesSince(since, opts.now);
    if (age != null && age > rule.limitMinutes) out.push({ kind, id, item, state, minutes: age, limitMinutes: rule.limitMinutes, owner: rule.owner, next: rule.next });
  };
  for (const t of opts.tasks) {
    // Ready work that waits for a known, calm reason (credits, daily limit, night shift) is not "overdue".
    if (opts.knownWaitReason && READY_STATES.includes(t.state)) continue;
    check("task", t.task_id, t.roadmap_item, t.state, t.updated_at, TASK_RULES);
  }
  const doneItems = new Set(opts.tasks.filter((t) => t.state === "DONE").map((t) => t.roadmap_item));
  const gatedItems = new Set(opts.gates.filter((g) => ["PENDING", "APPROVED", "CONSUMED", "DENIED"].includes(String(g.status))).map((g) => String(g.roadmap_item || "")));
  for (const j of opts.jobs) {
    // A finished job whose task is DONE, or whose pull request already has a gate, was handled. Its "publish the
    // gate" step is over; it must not be reported as past its time limit (app-update-check-proof, 10-14).
    if (j.state === "SUCCEEDED" && (doneItems.has(j.roadmap_item) || gatedItems.has(j.roadmap_item))) continue;
    // A finished or failed job older than a day was handled or replaced long ago. Only live jobs can be overdue.
    if (!["QUEUED", "LAUNCHING", "RUNNING", "UNKNOWN_RECONCILE_REQUIRED"].includes(j.state) && (minutesSince(j.updated_at || j.started_at, opts.now) ?? 0) > 24 * 60) continue;
    check("job", j.id, j.roadmap_item, j.state, j.updated_at || j.started_at, JOB_RULES);
  }
  for (const g of opts.gates) {
    // A gate that went stale more than a day ago belongs to work that was replaced long ago. It is history, not a task.
    if (g.status === "STALE" && (minutesSince(g.stale_at || g.created_at, opts.now) ?? 0) > 24 * 60) continue;
    if (staleGateIsReplaced(g, opts.gates)) continue;
    check("gate", String(g.gate_id || ""), String(g.roadmap_item || `pr-${g.pr_number}`), String(g.status || ""), g.stale_at && g.status === "STALE" ? g.stale_at : g.created_at, GATE_RULES);
  }
  return out.sort((a, b) => b.minutes / (b.limitMinutes || 1) - a.minutes / (a.limitMinutes || 1));
}

const OUT_OF_CREDITS = /hard limit|out of credits|spend limit|usage limit|quota|insufficient (funds|credits)/i;

/**
 * Cursor is out of credits when the most recent Cursor launch failed with a credit or spending-limit refusal
 * (the failure records PR 541 keeps). A later launch that started clears it.
 */
export function cursorOutOfCredits(jobs: Array<{ worker_adapter?: string | null; state?: string | null; created_at?: string | null; failure_metadata?: unknown }>): boolean {
  const cursor = jobs.filter((j) => j.worker_adapter === "cursor-cloud" && j.created_at).sort((a, b) => Date.parse(String(b.created_at)) - Date.parse(String(a.created_at)));
  const last = cursor[0];
  if (!last || !["FAILED_RETRYABLE", "FAILED_TERMINAL"].includes(String(last.state))) return false;
  const meta = (last.failure_metadata || {}) as { error_message?: unknown; error_type?: unknown; reason?: unknown };
  return OUT_OF_CREDITS.test(`${meta.error_message ?? ""} ${meta.error_type ?? ""} ${meta.reason ?? ""}`);
}

/** The renewal date, if one was written down: a YYYY-MM-DD string, otherwise null. */
export function parseRenewalDate(raw: unknown): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw ?? "").trim());
  return m && Number.isFinite(Date.parse(m[1])) ? m[1] : null;
}

/** Why READY work is not starting, in the order the doctor's own checks apply. Empty string when nothing explains it. */
export function whyNotStarting(ctx: LoopContext): string {
  if (ctx.pausedReason) return `Rick is paused (${ctx.pausedReason})`;
  if (ctx.cursorOutOfCredits) return `Cursor is out of credits ${ctx.cursorRenewsOn ? `until ${ctx.cursorRenewsOn}` : "until the credits renew"}`;
  if (ctx.launchProblem) return `the last worker launch failed: ${ctx.launchProblem}`;
  if (ctx.launchesToday >= ctx.dailyLaunchCap) return `today's launch limit (${ctx.dailyLaunchCap}) is used up`;
  if (ctx.waitingGates >= ctx.waitingGateCap) return `${ctx.waitingGates} approvals are already waiting on Michael (limit ${ctx.waitingGateCap})`;
  if (ctx.areaClash) return "the next task touches the same area as one that is running";
  if (ctx.nightShiftNow) return "night shift is on and every ready task clashes with work that is already open";
  return "";
}

export function checkIdle(opts: { tasks: TaskRow[]; jobs: JobRow[]; lastProgressAt: string | null; now: Date; ctx: LoopContext }): IdleCheck {
  const ready = opts.tasks.filter((t) => READY_STATES.includes(t.state));
  const running = opts.jobs.some((j) => ["QUEUED", "LAUNCHING", "RUNNING", "UNKNOWN_RECONCILE_REQUIRED"].includes(j.state));
  const minutes = minutesSince(opts.lastProgressAt, opts.now);
  if (!ready.length || running || minutes == null || minutes * 60000 < IDLE_SELF_CHECK_MS) return { idle: false };
  const reason = whyNotStarting(opts.ctx);
  return reason
    ? { idle: true, minutes, readyCount: ready.length, explained: true, reason }
    : { idle: true, minutes, readyCount: ready.length, explained: false, reason: "nothing known explains it: no limit is reached, workers are on and no launch failed" };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function assessLoop(opts: { tasks: TaskRow[]; jobs: JobRow[]; gates: GateInfo[]; now: Date; lastProgressAt: string | null; ctx: LoopContext }): LoopAssessment {
  const { tasks, jobs, gates, now, ctx } = opts;
  const overdue = findOverdue({ tasks, jobs, gates, now, knownWaitReason: whyNotStarting(ctx) });
  const idle = checkIdle({ tasks, jobs, lastProgressAt: opts.lastProgressAt, now, ctx });
  const base = { overdue, idle, at: now.toISOString() };
  const running = jobs.filter((j) => j.state === "RUNNING" || j.state === "LAUNCHING" || j.state === "QUEUED");
  const pending = gates.filter((g) => g.status === "PENDING");
  const approved = gates.filter((g) => g.status === "APPROVED");
  const stale = gates.filter((g) => g.status === "STALE" && g.stale_at && minutesSince(g.stale_at, now)! < 24 * 60 && !staleGateIsReplaced(g, gates));
  const ready = tasks.filter((t) => READY_STATES.includes(t.state));

  if (running.length) {
    const j = running[0];
    const age = minutesSince(j.started_at || j.updated_at, now);
    const doing = `${j.roadmap_item} (a worker has been on it ${age == null ? "a while" : `${age} min`})`;
    return { ...base, headline: `Rick is doing ${doing}.`, doing, waitingOn: null, because: null };
  }
  if (approved.length) {
    const doing = `landing ${approved.map((g) => g.roadmap_item || `pull request ${g.pr_number}`).join(", ")}`;
    return { ...base, headline: `Rick is ${doing}.`, doing, waitingOn: null, because: null };
  }
  if (pending.length) {
    const items = pending.map((g) => g.roadmap_item || `pull request ${g.pr_number}`).join(", ");
    const waitingOn = "Michael";
    const because = `${plural(pending.length, "approval is", "approvals are")} waiting: ${items}`;
    return { ...base, headline: `Rick is waiting on ${waitingOn} because ${because}.`, doing: null, waitingOn, because };
  }
  if (ready.length) {
    const why = whyNotStarting(ctx);
    if (why) return { ...base, headline: `Rick is waiting to start ${plural(ready.length, "task", "tasks")} because ${why}.`, doing: null, waitingOn: "a limit", because: why };
    if (idle.idle) return { ...base, headline: `Rick has ${plural(ready.length, "task", "tasks")} ready and has not started for ${idle.minutes} min, and the cause is unknown.`, doing: null, waitingOn: "unknown", because: idle.reason };
    return { ...base, headline: `Rick is about to start ${plural(ready.length, "task", "tasks")} on the next pass.`, doing: "starting the next task", waitingOn: null, because: null };
  }
  if (stale.length) {
    return { ...base, headline: `Rick is refreshing ${plural(stale.length, "gate", "gates")} on top of main.`, doing: "refreshing gates", waitingOn: null, because: null };
  }
  const blocked = tasks.filter((t) => t.state === "BLOCKED_DEPENDENCY");
  const parked = tasks.filter((t) => ["PARKED_AWAITING_HUMAN", "WAITING_HUMAN_FOREGROUND", "ESCALATED"].includes(t.state));
  if (parked.length) {
    const because = `${plural(parked.length, "task needs", "tasks need")} a person: ${parked.slice(0, 3).map((t) => t.roadmap_item).join(", ")}`;
    return { ...base, headline: `Rick is waiting on a person because ${because}.`, doing: null, waitingOn: "a person", because };
  }
  if (blocked.length) {
    const because = `${plural(blocked.length, "task is", "tasks are")} blocked by unfinished work`;
    return { ...base, headline: `Rick is waiting on earlier tasks because ${because}.`, doing: null, waitingOn: "earlier tasks", because };
  }
  return { ...base, headline: "Rick has nothing queued.", doing: null, waitingOn: null, because: null };
}
