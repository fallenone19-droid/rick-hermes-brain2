/**
 * Old FAILED_RETRYABLE worker jobs: relaunch or close, never just log.
 * A failed job record older than the limit is closed when its work is already done or someone else owns it, a newer
 * attempt exists, or it keeps failing (the task is then escalated); otherwise the task is put back to READY so the
 * scheduler starts it again from current main.
 */
export const STALE_FAILED_JOB_MS = 2 * 60 * 60 * 1000;
export const MAX_ATTEMPTS_PER_TASK = 3;
export const MAX_ACTIONS_PER_PASS = 5;

export type StaleJob = { worker_job_id: string; task_id: string; roadmap_item: string; state: string; created_at?: string | null; updated_at?: string | null };
/** `localPractice`: a local-lane task; it is relaunched however often it failed, never escalated to a person. */
export type StaleTask = { task_id: string; roadmap_item: string; state: string; localPractice?: boolean };

export type StaleJobAction =
  | { kind: "close_job"; jobId: string; roadmapItem: string; closeAs: "CANCELLED" | "FAILED_TERMINAL"; reason: string }
  | { kind: "mark_task_landed"; taskId: string; roadmapItem: string }
  | { kind: "relaunch_task"; taskId: string; roadmapItem: string; reason: string }
  | { kind: "escalate_task"; taskId: string; roadmapItem: string; reason: string };

const ms = (value?: string | null) => {
  const t = Date.parse(String(value ?? ""));
  return Number.isFinite(t) ? t : 0;
};

export function planStaleFailedJobs(opts: {
  jobs: StaleJob[];
  tasks: StaleTask[];
  landedItems: Set<string>;
  now: Date;
  staleMs?: number;
  maxAttempts?: number;
  maxActions?: number;
}): StaleJobAction[] {
  const staleMs = opts.staleMs ?? STALE_FAILED_JOB_MS;
  const maxAttempts = opts.maxAttempts ?? MAX_ATTEMPTS_PER_TASK;
  const byTask = new Map(opts.tasks.map((t) => [t.task_id, t]));
  const actions: StaleJobAction[] = [];
  const taskDone = new Set<string>();
  const stale = opts.jobs
    .filter((j) => j.state === "FAILED_RETRYABLE" && opts.now.getTime() - ms(j.updated_at || j.created_at) >= staleMs)
    .sort((a, b) => ms(a.updated_at) - ms(b.updated_at));
  for (const job of stale) {
    const task = byTask.get(job.task_id);
    const close = (reason: string, closeAs: "CANCELLED" | "FAILED_TERMINAL" = "CANCELLED") =>
      actions.push({ kind: "close_job", jobId: job.worker_job_id, roadmapItem: job.roadmap_item, closeAs, reason });
    if (!task) {
      close("its task no longer exists");
      continue;
    }
    if (task.state === "DONE") {
      close("its task is already done");
      continue;
    }
    if (opts.landedItems.has(task.roadmap_item)) {
      if (!taskDone.has(task.task_id)) {
        taskDone.add(task.task_id);
        actions.push({ kind: "mark_task_landed", taskId: task.task_id, roadmapItem: task.roadmap_item });
      }
      close("its work already landed on main");
      continue;
    }
    const attempts = opts.jobs.filter((j) => j.task_id === task.task_id);
    const newer = attempts.some((j) => j.worker_job_id !== job.worker_job_id && ms(j.created_at) > ms(job.created_at));
    if (newer) {
      close("a newer attempt exists for the same task");
      continue;
    }
    if (task.state === "FAILED_RETRYABLE") {
      if (attempts.length >= maxAttempts && !task.localPractice) {
        actions.push({ kind: "escalate_task", taskId: task.task_id, roadmapItem: task.roadmap_item, reason: `failed ${attempts.length} times; a person looks at why` });
        close(`gave up after ${attempts.length} attempts`, "FAILED_TERMINAL");
      } else {
        actions.push({ kind: "relaunch_task", taskId: task.task_id, roadmapItem: task.roadmap_item, reason: "old failed attempt; restart from current main" });
        close("relaunched from current main");
      }
      continue;
    }
    // READY (about to launch), RUNNING, or a state a person owns: the old failed record has no use.
    close(`the task is ${task.state} and owned elsewhere`);
  }
  return actions.slice(0, opts.maxActions ?? MAX_ACTIONS_PER_PASS);
}
