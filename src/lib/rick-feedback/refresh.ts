/**
 * Bounded research/trend refresh — no runaway loops.
 */
import { createWorkTask, listWorkTasks } from "@/lib/rick-scout/work-tasks";

const COOLDOWN_MS = 6 * 60 * 60 * 1000;
const MAX_REFRESH_PER_OPP_PER_DAY = 2;

export async function queueBoundedResearchRefresh(opts: {
  opportunityId: string;
  reason: string;
  kind: "RESEARCH" | "TREND";
}): Promise<{ queued: boolean; message: string; kind: "RESEARCH" | "TREND" }> {
  const day = new Date().toISOString().slice(0, 10);
  const existing = await listWorkTasks({
    type: opts.kind === "TREND" ? "TREND_REFRESH" : "OPPORTUNITY_REVIEW",
  });
  const forOpp = existing.filter(
    (t) =>
      t.opportunityId === opts.opportunityId &&
      t.createdAt.startsWith(day),
  );
  if (forOpp.length >= MAX_REFRESH_PER_OPP_PER_DAY) {
    return {
      queued: false,
      kind: opts.kind,
      message: `Refresh suppressed — daily limit (${MAX_REFRESH_PER_OPP_PER_DAY}) for ${opts.opportunityId}`,
    };
  }
  const recent = existing
    .filter((t) => t.opportunityId === opts.opportunityId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (
    recent &&
    Date.now() - Date.parse(recent.createdAt) < COOLDOWN_MS &&
    recent.status !== "FAILED"
  ) {
    return {
      queued: false,
      kind: opts.kind,
      message: `Refresh suppressed — cooldown active for ${opts.opportunityId}`,
    };
  }

  await createWorkTask({
    title: `${opts.kind} refresh: ${opts.opportunityId}`,
    description: opts.reason,
    type: opts.kind === "TREND" ? "TREND_REFRESH" : "OPPORTUNITY_REVIEW",
    opportunityId: opts.opportunityId,
    priority: "NORMAL",
    origin: "system",
    status: "QUEUED",
  });
  return {
    queued: true,
    kind: opts.kind,
    message: `${opts.kind} refresh queued (bounded) for ${opts.opportunityId}`,
  };
}
