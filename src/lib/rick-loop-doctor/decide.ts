/** What the PC-side loop doctor should do on one pass. No network, no secrets. */

export const DOCTOR_STALL_MS = 90 * 60 * 1000;
export const DOCTOR_IDLE_MS = 60 * 60 * 1000;
export const DOCTOR_WAITING_GATE_CAP = 3;
export const DOCTOR_DAILY_LAUNCH_CAP = 8;

export type DoctorJob = {
  id: string;
  taskId: string;
  roadmapItem: string;
  startedAt: string | null;
  /** How many times the doctor has already failed this task. */
  doctorRetries: number;
  runStatus: string;
  prNumber: number | null;
  prAlreadyGated: boolean;
};

export type DoctorAction =
  | { kind: "publish_gate"; jobId: string; taskId: string; roadmapItem: string; prNumber: number }
  | { kind: "close_done"; jobId: string; taskId: string; roadmapItem: string; prNumber: number }
  | { kind: "fail_job"; jobId: string; taskId: string; roadmapItem: string; reason: string; retry: boolean }
  | { kind: "launch_next" }
  | { kind: "plan_tasks" }
  | { kind: "alert_idle" }
  | { kind: "alert_skipped"; taskId: string; roadmapItem: string; reason: string }
  | { kind: "refresh_gate"; gateId: string; prNumber: number; branch: string; roadmapItem: string }
  | { kind: "heal"; key: string; line: string };

const REFRESH_REASONS = new Set([
  "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN",
  "GATE_SUPERSEDED_STALE_BIND",
  "STALE_BASE_ADVANCED",
  "MERGED_REQUIRES_RECONCILIATION",
]);

export type GateRow = {
  gate_id?: string;
  status?: string;
  stale_reason?: string | null;
  pr_number?: number | null;
  branch?: string | null;
  roadmap_item?: string | null;
  bound_base_sha?: string | null;
  stale_at?: string | null;
  created_at?: string | null;
};

/** Stale or base-drifted gates that need a new freeze. One per pull request. */
export function gatesNeedingRefresh(rows: GateRow[], originMain: string): GateRow[] {
  const main = originMain.trim().toLowerCase();
  const covered = new Set(
    rows
      .filter((g) => (g.status === "PENDING" || g.status === "APPROVED") && String(g.bound_base_sha || "").toLowerCase() === main)
      .map((g) => Number(g.pr_number)),
  );
  const byPr = new Map<number, GateRow>();
  for (const gate of rows) {
    const pr = Number(gate.pr_number);
    if (!pr || !gate.branch || !gate.gate_id) continue;
    if (covered.has(pr)) continue;
    const base = String(gate.bound_base_sha || "").toLowerCase();
    const stale = gate.status === "STALE" && (REFRESH_REASONS.has(String(gate.stale_reason || "")) || (base !== "" && base !== main));
    const drifted = (gate.status === "PENDING" || gate.status === "APPROVED") && base !== "" && base !== main;
    if (!stale && !drifted) continue;
    const prev = byPr.get(pr);
    const when = Date.parse(String(gate.stale_at || gate.created_at || ""));
    const prevWhen = Date.parse(String(prev?.stale_at || prev?.created_at || ""));
    if (!prev || when >= prevWhen) byPr.set(pr, gate);
  }
  return [...byPr.values()];
}

export function prNumberFromUrl(url: string | null | undefined): number | null {
  const match = String(url || "").match(/\/pull\/(\d+)\b/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

export function runDisposition(job: DoctorJob, now: Date): { fail: boolean; reason: string } | { publish: true } | { close: true } | { wait: true } {
  const status = job.runStatus.toUpperCase();
  const age = ageMs(job.startedAt, now);
  if (status === "FINISHED" && job.prNumber && !job.prAlreadyGated) return { publish: true };
  if (status === "FINISHED" && job.prNumber && job.prAlreadyGated) return { close: true };
  if (status === "FINISHED") return { fail: true, reason: "FINISHED_NO_PR" };
  if (["ERROR", "FAILED", "CANCELLED", "CANCELED", "EXPIRED"].includes(status)) {
    return { fail: true, reason: status };
  }
  if (age >= DOCTOR_STALL_MS) return { fail: true, reason: "RUNNING_OVER_90_MIN" };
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
}): DoctorAction[] {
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

  let stillRunning = false;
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
      const retry = job.doctorRetries < 1;
      actions.push({
        kind: "fail_job",
        jobId: job.id,
        taskId: job.taskId,
        roadmapItem: job.roadmapItem,
        reason: what.reason,
        retry,
      });
      if (!retry) {
        actions.push({
          kind: "alert_skipped",
          taskId: job.taskId,
          roadmapItem: job.roadmapItem,
          reason: what.reason,
        });
      }
      continue;
    }
    stillRunning = true;
  }

  const gateWaiting = opts.waitingGateCount > 0;
  const busy = stillRunning || actions.some((a) => a.kind === "publish_gate");
  const underCaps =
    opts.launchesToday < DOCTOR_DAILY_LAUNCH_CAP &&
    opts.waitingGateCount < DOCTOR_WAITING_GATE_CAP;
  if (!busy && underCaps) {
    if (opts.runnableTaskCount > 0) actions.push({ kind: "launch_next" });
    else actions.push({ kind: "plan_tasks" });
  }

  const progressAge = ageMs(opts.lastProgressAt, opts.now);
  const progressing = stillRunning || gateWaiting;
  if (!progressing && progressAge >= DOCTOR_IDLE_MS && !opts.idleAlertOpen) {
    actions.push({ kind: "alert_idle" });
  }
  return actions;
}
