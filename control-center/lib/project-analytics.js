/**
 * Stage D project analytics — time ranges, real aggregation only.
 */
import { listProjectOverviews, getProjectOverview, CANONICAL_PROJECT_VIEWS } from "./projects-view.js";
import { listManualIncomeEntries } from "./income-providers.js";
import { listManagedTasks } from "./task-mgmt.js";
import { listActivity } from "./activity.js";
import { buildDeepGoalStrategy } from "./goal-pace.js";

export const PROJECT_ANALYTICS_RANGES = ["TODAY", "7D", "30D", "THIS_MONTH", "CUSTOM", "ALL"];

function rangeBounds(range, custom) {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  let start = "1970-01-01";
  if (range === "TODAY") {
    start = end;
  } else if (range === "7D") {
    start = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  } else if (range === "30D") {
    start = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  } else if (range === "THIS_MONTH") {
    start = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
  } else if (range === "CUSTOM" && custom?.start) {
    start = String(custom.start).slice(0, 10);
  }
  const endDate = range === "CUSTOM" && custom?.end ? String(custom.end).slice(0, 10) : end;
  return { start, end: endDate };
}

function sumManualInRange(entries, { start, end }, matchFn) {
  let settled = null;
  let pending = null;
  let estimated = null;
  let expenses = null;
  let any = false;
  for (const e of entries) {
    const d = String(e.entry_date || "").slice(0, 10);
    if (d < start || d > end) continue;
    if (matchFn && !matchFn(e)) continue;
    any = true;
    const amt = Number(e.amount);
    if (!Number.isFinite(amt)) continue;
    const kind = String(e.revenue_kind || "settled").toLowerCase();
    if (kind === "settled") settled = (settled || 0) + amt;
    else if (kind === "pending") pending = (pending || 0) + amt;
    else if (kind === "estimated") estimated = (estimated || 0) + amt;
    else if (kind === "expense") expenses = (expenses || 0) + Math.abs(amt);
  }
  return { settled, pending, estimated, expenses, hasData: any };
}

/**
 * @param {string} projectKey
 * @param {{ range?: string, start?: string, end?: string }} [opts]
 */
export function getProjectAnalytics(projectKey, opts = {}) {
  const overview = getProjectOverview(projectKey);
  if (!overview) {
    return { projectKey, status: "NO_DATA", range: opts.range || "ALL", metrics: null };
  }
  const range = PROJECT_ANALYTICS_RANGES.includes(opts.range) ? opts.range : "ALL";
  const bounds = range === "ALL" ? { start: "1970-01-01", end: "9999-12-31" } : rangeBounds(range, opts);
  const canon = CANONICAL_PROJECT_VIEWS.find((c) => c.key === overview.projectKey);
  const entries = listManualIncomeEntries(500);
  const money = sumManualInRange(entries, bounds, (e) => {
    const label = String(e.source_label || "");
    return canon ? canon.match.test(label) : true;
  });

  const tasks = listManagedTasks({}).filter(
    (t) =>
      (overview.projectId && t.projectId === overview.projectId) ||
      (canon && (canon.match.test(t.title || "") || canon.match.test(t.description || ""))),
  );

  const completedInRange = tasks.filter((t) => {
    if (t.workflowState !== "DONE") return false;
    const u = String(t.updatedAt || "").slice(0, 10);
    return u >= bounds.start && u <= bounds.end;
  });

  const activity = listActivity({
    limit: 50,
    since: bounds.start,
    until: bounds.end + "T23:59:59.999Z",
  }).filter(
    (e) =>
      e.project_id === overview.projectId ||
      (canon && canon.match.test(e.summary || "")),
  );

  const settled = money.hasData ? money.settled : overview.settledRevenue;
  const pending = money.hasData ? money.pending : overview.pendingRevenue;
  const estimated = money.hasData ? money.estimated : overview.estimatedRevenue;
  const expenses = money.hasData ? money.expenses : overview.expenses;
  const net =
    typeof settled === "number"
      ? settled - (typeof expenses === "number" ? expenses : 0)
      : null;

  const hasNumeric =
    settled != null || pending != null || estimated != null || tasks.length > 0;

  const strategy = buildDeepGoalStrategy(overview.activeGoal?.goalId);

  return {
    projectKey: overview.projectKey,
    projectName: overview.projectName,
    status: hasNumeric || overview.hasData ? overview.status : "NO_DATA",
    range,
    bounds,
    settledRevenue: settled ?? null,
    pendingRevenue: pending ?? null,
    estimatedRevenue: estimated ?? null,
    expenses: expenses ?? null,
    netProfit: net,
    activeGoal: overview.activeGoal,
    goalProgress: overview.progress,
    tasksWorking: tasks.filter((t) => t.workflowState === "WORKING").length,
    tasksReady: tasks.filter((t) => t.workflowState === "READY").length,
    tasksBlocked: tasks.filter((t) => t.workflowState === "BLOCKED").length,
    tasksWaitingForMichael: tasks.filter((t) => t.workflowState === "WAITING_FOR_YOU").length,
    completedTasksInRange: completedInRange.length,
    recentActivity: activity.slice(0, 10),
    currentStrategy: {
      recommendation: strategy.recommended,
      authorized: strategy.authorized,
      currentFocus: strategy.currentFocus,
      why: strategy.why,
    },
    nextAllowedActions: strategy.authorized,
    noData: !hasNumeric && overview.status === "NO_DATA",
  };
}

export function listProjectAnalytics(range = "30D") {
  return listProjectOverviews().projects.map((p) =>
    getProjectAnalytics(p.projectKey, { range }),
  );
}
