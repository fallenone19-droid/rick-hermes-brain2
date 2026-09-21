/**
 * Stage E business reporting engine — derived from canonical CC data only.
 * REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON = NO (snapshots are evidence, not live truth).
 */
import { listManualIncomeEntries, aggregateIncome, listIncomeSources } from "./income-providers.js";
import { listMoneyGoals, goalProgress } from "./money-goals.js";
import { computeGoalPace, listActiveGoalPace } from "./goal-pace.js";
import { getProjectAnalytics, listProjectAnalytics } from "./project-analytics.js";
import { listManagedTasks } from "./task-mgmt.js";
import { listHumanAttentionItems, countWaitingApprovals } from "./approvals-inbox.js";
import { listProviderHealth, freshnessLabel } from "./provider-payload.js";
import { buildReconciliationView, reconcileProviderRevenue } from "./provider-reconciliation.js";
import { listProjectOverviews } from "./projects-view.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { buildSyncRepairView } from "./sync-components.js";
import { getSchemaVersion } from "./db.js";

export const REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON = false;
export const NO_FAKE_FINANCIAL_DATA = true;

export const REPORT_PERIODS = [
  "TODAY",
  "7_DAYS",
  "30_DAYS",
  "THIS_MONTH",
  "LAST_MONTH",
  "CUSTOM",
];

function periodBounds(period, custom) {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  let start = end;
  if (period === "TODAY") {
    start = end;
  } else if (period === "7_DAYS") {
    start = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  } else if (period === "30_DAYS") {
    start = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  } else if (period === "THIS_MONTH") {
    start = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
  } else if (period === "LAST_MONTH") {
    const y = now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
    const m = now.getUTCMonth() === 0 ? 12 : now.getUTCMonth();
    start = `${y}-${String(m).padStart(2, "0")}-01`;
    const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    return { start, end: lastDay.toISOString().slice(0, 10) };
  } else if (period === "CUSTOM" && custom?.start) {
    start = String(custom.start).slice(0, 10);
    return {
      start,
      end: custom.end ? String(custom.end).slice(0, 10) : end,
    };
  }
  return { start, end };
}

function sumManual(bounds) {
  const entries = listManualIncomeEntries(1000);
  let settled = null;
  let pending = null;
  let estimated = null;
  let expenses = null;
  let any = false;
  for (const e of entries) {
    const d = String(e.entry_date || "").slice(0, 10);
    if (d < bounds.start || d > bounds.end) continue;
    any = true;
    const amt = Number(e.amount);
    if (!Number.isFinite(amt)) continue;
    const kind = String(e.revenue_kind || "settled").toLowerCase();
    if (kind === "settled") settled = (settled || 0) + amt;
    else if (kind === "pending") pending = (pending || 0) + amt;
    else if (kind === "estimated") estimated = (estimated || 0) + amt;
    else if (kind === "expense") expenses = (expenses || 0) + Math.abs(amt);
    if (Number(e.expense_amount) > 0) {
      expenses = (expenses || 0) + Number(e.expense_amount);
    }
  }
  return { settled, pending, estimated, expenses, hasData: any };
}

/**
 * Executive business report — real data only.
 */
export function buildExecutiveReport(period = "THIS_MONTH", custom) {
  const p = REPORT_PERIODS.includes(period) ? period : "THIS_MONTH";
  const bounds = periodBounds(p, custom);
  const money = sumManual(bounds);
  let providerSettled = null;
  let providerPending = null;
  let providerEstimated = null;
  if (getSchemaVersion() >= 7) {
    try {
      const rec = reconcileProviderRevenue(null);
      providerSettled = rec.settledActual;
      providerPending = rec.pending;
      providerEstimated = rec.estimated;
    } catch {
      /* schema mid-boot */
    }
  }

  const settled =
    money.settled != null || providerSettled != null
      ? (money.settled || 0) + (providerSettled || 0)
      : null;
  const pending =
    money.pending != null || providerPending != null
      ? (money.pending || 0) + (providerPending || 0)
      : null;
  const estimated =
    money.estimated != null || providerEstimated != null
      ? (money.estimated || 0) + (providerEstimated || 0)
      : null;
  const expenses = money.expenses;
  const net =
    settled != null ? settled - (typeof expenses === "number" ? expenses : 0) : null;

  const goals = listActiveGoalPace();
  const tasks = listManagedTasks({});
  const working = tasks.filter((t) => t.workflowState === "WORKING");
  const blocked = tasks.filter(
    (t) => t.workflowState === "BLOCKED" || t.workflowState === "RECONCILE_REQUIRED",
  );
  const waitingMichael = tasks.filter((t) => t.workflowState === "WAITING_FOR_YOU");
  const approvals = listHumanAttentionItems().filter(
    (i) =>
      i.status === "WAITING_FOR_YOU" ||
      i.status === "PENDING" ||
      i.status === "PARKED_HUMAN",
  );
  const projects = listProjectAnalytics(
    p === "7_DAYS" ? "7D" : p === "30_DAYS" ? "30D" : p === "TODAY" ? "TODAY" : "THIS_MONTH",
  );
  const health = listProviderHealth();
  const snap = loadDevelopmentSnapshot();
  const sources = listIncomeSources();
  const agg = aggregateIncome(sources);

  const contributing = projects.filter(
    (pr) => pr.settledRevenue != null || pr.pendingRevenue != null || pr.tasksWorking > 0,
  );

  return {
    reportType: "EXECUTIVE",
    period: p,
    bounds,
    generatedAt: new Date().toISOString(),
    actualSettledMoney: settled,
    pending,
    estimated,
    knownExpenses: expenses,
    netProfit: net,
    goalsOnPace: goals.map((g) => ({
      goalId: g.goal.goalId,
      goalName: g.goal.goalName,
      paceStatus: g.pace.paceStatus,
      settledActual: g.pace.settledActual,
      target: g.pace.target,
    })),
    projectsContributed: contributing.map((pr) => ({
      project: pr.projectName,
      settled: pr.settledRevenue,
      status: pr.status,
    })),
    rickWorkingOn: working.slice(0, 5).map((t) => ({ id: t.id, title: t.title })),
    blocked: blocked.map((t) => ({ id: t.id, title: t.title })),
    needsMichael: [
      ...waitingMichael.map((t) => ({ kind: "task", id: t.id, title: t.title })),
      ...approvals.map((a) => ({
        kind: "approval",
        id: a.id || a.approvalId,
        title: a.title || a.requestedAction,
      })),
    ],
    nextAllowedActions: tasks
      .filter(
        (t) =>
          t.workflowState === "READY" && t.authorityClass !== "REQUIRES_APPROVAL",
      )
      .slice(0, 5)
      .map((t) => ({ id: t.id, title: t.title })),
    providerHealth: health.map((h) => ({
      providerId: h.providerId,
      health: h.health,
      freshness: h.freshness,
    })),
    incomeAggregateLabel: agg.label,
    controllerPhase: snap.controller?.phase || "UNKNOWN",
    noFakeData: NO_FAKE_FINANCIAL_DATA,
    sourceSummary: {
      manualEntriesInPeriod: money.hasData,
      providerRecords: providerSettled != null || providerPending != null,
    },
  };
}

/**
 * Project performance report.
 */
export function buildProjectPerformanceReport(projectKey, period = "THIS_MONTH") {
  const range =
    period === "7_DAYS"
      ? "7D"
      : period === "30_DAYS"
        ? "30D"
        : period === "TODAY"
          ? "TODAY"
          : "THIS_MONTH";
  const analytics = getProjectAnalytics(projectKey, { range });
  if (!analytics || analytics.status === "NO_DATA") {
    return {
      project: projectKey,
      period,
      status: "NO_DATA",
      message: "NO DATA",
      insufficientData: true,
    };
  }
  const pace = analytics.activeGoal
    ? computeGoalPace(analytics.activeGoal)
    : null;
  const health = listProviderHealth();
  return {
    project: analytics.projectName,
    projectKey: analytics.projectKey,
    period,
    settledRevenue: analytics.settledRevenue,
    pending: analytics.pendingRevenue,
    estimated: analytics.estimatedRevenue,
    expenses: analytics.expenses,
    net: analytics.netProfit,
    goal: analytics.activeGoal,
    goalProgress: analytics.goalProgress,
    goalPace: pace,
    tasksCompleted: analytics.completedTasksInRange,
    tasksWorking: analytics.tasksWorking,
    tasksBlocked: analytics.tasksBlocked,
    approvalsRequired: analytics.tasksWaitingForMichael,
    providerHealth: health,
    majorActivity: analytics.recentActivity,
    currentStrategy: analytics.currentStrategy,
    nextAllowedWork: analytics.nextAllowedActions,
    insufficientData: Boolean(analytics.noData),
  };
}

/**
 * Compare projects — INSUFFICIENT_DATA when incomplete.
 */
export function buildProjectComparison(period = "THIS_MONTH") {
  const projects = listProjectOverviews().projects || [];
  const reports = projects.map((p) =>
    buildProjectPerformanceReport(p.projectKey, period),
  );
  const comparable = reports.filter(
    (r) =>
      !r.insufficientData &&
      r.status !== "NO_DATA" &&
      typeof r.settledRevenue === "number",
  );
  if (comparable.length < 2) {
    return {
      status: "INSUFFICIENT_DATA",
      reason: "Need at least two projects with settled revenue",
      projects: reports.map((r) => ({
        project: r.project || r.projectKey,
        settledRevenue: r.settledRevenue ?? null,
        insufficientData: r.insufficientData || r.status === "NO_DATA",
      })),
      bestProjectScore: null,
      note: "No deceptive best-project score from incomplete data",
    };
  }
  return {
    status: "OK",
    period,
    rows: comparable.map((r) => ({
      project: r.project,
      settledRevenue: r.settledRevenue,
      netProfit: r.net,
      goalProgress: r.goalProgress?.progressPct ?? null,
      taskThroughput: r.tasksCompleted,
      blockedWork: r.tasksBlocked,
      incomeSourceHealth: (r.providerHealth || []).filter((h) => h.health === "HEALTHY")
        .length,
    })),
    bestProjectScore: null,
    note: "Comparison fields only — no ranked best-project score",
  };
}

/**
 * Goal performance report.
 */
export function buildGoalPerformanceReport(goalId) {
  const all = listActiveGoalPace();
  const rows = (goalId ? all.filter((g) => g.goal.goalId === goalId) : all).map(
    ({ goal, pace }) => ({
      goalId: goal.goalId,
      goalName: goal.goalName,
      TARGET: pace.target,
      SETTLED_ACTUAL: pace.settledActual,
      PENDING: pace.pending,
      ESTIMATED: pace.estimated,
      REMAINING: pace.remaining,
      START_DATE: goal.startDate,
      DEADLINE: goal.deadline,
      DAYS_REMAINING: pace.timeRemainingDays,
      REQUIRED_PACE: pace.requiredDailyPace,
      ACTUAL_PACE: pace.actualDailyPace,
      PACE_STATUS: pace.paceStatus,
      usesSettledOnly: pace.usesSettledRevenue,
    }),
  );
  return { reportType: "GOAL_PERFORMANCE", goals: rows, generatedAt: new Date().toISOString() };
}

/**
 * Home business summary from reporting layer.
 */
export function buildHomeBusinessSummary() {
  const exec = buildExecutiveReport("THIS_MONTH");
  const goals = listActiveGoalPace();
  const active = goals[0] || null;
  const tasks = listManagedTasks({});
  const health = listProviderHealth();
  const sync = buildSyncRepairView();
  const sources = listIncomeSources();
  const connected = sources.some((s) => s.connectionStatus === "CONNECTED");
  const staleProviders = health.filter((h) => h.health === "STALE" || h.health === "ERROR");
  const moneyFreshness = (() => {
    const metaTimes = health
      .map((h) => h.lastSuccessfulSync)
      .filter(Boolean)
      .sort()
      .reverse();
    if (!connected && exec.actualSettledMoney == null) {
      return freshnessLabel(null, { connected: false });
    }
    if (exec.sourceSummary?.manualEntriesInPeriod && !metaTimes[0]) {
      return freshnessLabel(null, { manual: true });
    }
    return freshnessLabel(metaTimes[0] || new Date().toISOString(), {
      connected: true,
      manual: Boolean(exec.sourceSummary?.manualEntriesInPeriod) && !metaTimes[0],
    });
  })();

  const attention = [];
  for (const h of health) {
    if (h.health === "ERROR") attention.push({ kind: "provider_error", id: h.providerId });
    if (h.health === "STALE") attention.push({ kind: "stale_financial", id: h.providerId });
  }
  if (active?.pace.paceStatus === "BELOW_PACE") {
    attention.push({ kind: "goal_below_pace", id: active.goal.goalId });
  }
  const blocked = tasks.filter((t) => t.workflowState === "BLOCKED");
  for (const t of blocked) attention.push({ kind: "blocked_task", id: t.id });
  const approvals = countWaitingApprovals();
  if (approvals > 0) attention.push({ kind: "waiting_approval", count: approvals });

  return {
    settledThisMonth: exec.actualSettledMoney,
    pending: exec.pending,
    estimated: exec.estimated,
    net: exec.netProfit,
    moneyFreshness,
    activeGoal: active
      ? {
          name: active.goal.goalName,
          progress: active.pace.progressPct,
          pace: active.pace.paceStatus,
          settled: active.pace.settledActual,
          target: active.pace.target,
        }
      : null,
    rickCurrentWork: exec.rickWorkingOn,
    tasks: {
      working: tasks.filter((t) => t.workflowState === "WORKING").length,
      ready: tasks.filter((t) => t.workflowState === "READY").length,
      blocked: blocked.length,
      waitingForMichael: tasks.filter((t) => t.workflowState === "WAITING_FOR_YOU").length,
    },
    approvals,
    providerHealth: health,
    projectSummary: exec.projectsContributed,
    systemHealth: sync.raw?.RUNTIME_STATUS || "UNKNOWN",
    attention,
    staleProviders,
    recentActivityAvailable: true,
  };
}

export function getReconciliationDetails() {
  if (getSchemaVersion() < 7) return [];
  return buildReconciliationView();
}
