/**
 * A task whose worker FINISHED with a pull request the Supervisor did not approve is parked as ESCALATED ("waiting for
 * Michael") so it is not retried. When that pull request is later fixed, approved and landed, the task is done: this
 * finds those tasks so the doctor can close them and anything that waited on them can start. (Done by hand for the
 * demos task; PRs 591, 592, 593, 597 would each have needed the same step.)
 */

export type HeldTask = { task_id: string; roadmap_item?: string; state?: string; last_error?: string | null };
export type GateLite = { pr_number?: number | null; status?: string | null };

/** The pull request number in the parked task's reason ("Pull request 591 finished but the Supervisor did not approve it..."). */
export function heldPrNumber(lastError: string | null | undefined): number | null {
  const m = /^Pull request (\d+) (?:finished|is gated)/i.exec(String(lastError || ""));
  return m ? Number(m[1]) : null;
}

export function tasksToCloseAfterLanding(tasks: HeldTask[], gates: GateLite[]): Array<{ task_id: string; roadmap_item: string; pr: number }> {
  const landed = new Set(gates.filter((g) => String(g.status) === "CONSUMED" && g.pr_number != null).map((g) => Number(g.pr_number)));
  const out: Array<{ task_id: string; roadmap_item: string; pr: number }> = [];
  for (const t of tasks) {
    if (t.state !== "ESCALATED") continue;
    const pr = heldPrNumber(t.last_error);
    if (pr != null && landed.has(pr)) out.push({ task_id: t.task_id, roadmap_item: t.roadmap_item || t.task_id, pr });
  }
  return out;
}
