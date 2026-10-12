/** What the PC-side loop doctor should do on one pass. No network, no secrets. */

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

/** Stale gates whose base is no longer main. Only a recent open pull request, one at a time. */
export function gatesNeedingRefresh(rows: GateRow[], originMain: string, now = new Date()): GateRow[] {
  const main = originMain.trim().toLowerCase();
  const landed = new Set(
    rows.filter((g) => g.status === "CONSUMED").map((g) => Number(g.pr_number)),
  );
  const covered = new Set(
    rows
      .filter((g) => (g.status === "PENDING" || g.status === "APPROVED") && String(g.bound_base_sha || "").toLowerCase() === main)
      .map((g) => Number(g.pr_number)),
  );
  const recent = now.getTime() - 48 * 60 * 60 * 1000;
  const candidates: GateRow[] = [];
  for (const gate of rows) {
    const pr = Number(gate.pr_number);
    if (!pr || !gate.branch || !gate.gate_id) continue;
    if (gate.status !== "STALE") continue;
    if (gate.stale_reason !== "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN") continue;
    if (landed.has(pr) || covered.has(pr)) continue;
    const created = Date.parse(String(gate.created_at || ""));
    if (!Number.isFinite(created) || created < recent) continue;
    candidates.push(gate);
  }
  candidates.sort((a, b) => Date.parse(String(b.stale_at || b.created_at || "")) - Date.parse(String(a.stale_at || a.created_at || "")));
  return candidates.slice(0, 1);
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
  if (age >= DOCTOR_STALL_MS) return { fail: true, reason: "JOB_OVER_120_MIN" };
  if (status === "FINISHED" && job.prNumber && !job.prAlreadyGated) return { publish: true };
  if (status === "FINISHED" && job.prNumber && job.prAlreadyGated) return { close: true };
  if (status === "FINISHED") return { fail: true, reason: "FINISHED_NO_PR" };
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
  const sameArea = Boolean(
    opts.nextRoadmapItem && launchBlockedByArea(opts.runningAreas || [], opts.nextRoadmapItem),
  );
  if (!busy && underCaps && !sameArea) {
    if (opts.runnableTaskCount > 0) actions.push({ kind: "launch_next" });
    else actions.push({ kind: "plan_tasks" });
  }

  const progressAge = ageMs(opts.lastProgressAt, opts.now);
  const progressing = gateWaiting;
  if (!progressing && progressAge >= DOCTOR_IDLE_MS && !opts.idleAlertOpen) {
    actions.push({ kind: "alert_idle" });
  }
  return actions;
}
