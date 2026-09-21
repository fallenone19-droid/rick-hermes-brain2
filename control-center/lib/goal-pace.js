/**
 * Stage D goal pace / performance analytics.
 * Factual progress uses settled revenue only.
 */
import {
  listMoneyGoals,
  getMoneyGoal,
  goalProgress,
  GOAL_PROGRESS_USES_SETTLED_REVENUE,
} from "./money-goals.js";
import { listIncomeSources, aggregateIncome } from "./income-providers.js";
import { listManagedTasks } from "./task-mgmt.js";
import { listHumanAttentionItems } from "./approvals-inbox.js";
import { listProjectOverviews } from "./projects-view.js";

export { GOAL_PROGRESS_USES_SETTLED_REVENUE };
export const FORECAST_PRESENTED_AS_GUARANTEE = false;

/**
 * Compute required vs actual daily pace from settled actual.
 * @param {object} goal
 */
export function computeGoalPace(goal) {
  const base = goalProgress(goal);
  const now = Date.now();
  const startMs = goal.startDate ? new Date(goal.startDate).getTime() : now - 30 * 86400000;
  const endMs = goal.deadline ? new Date(goal.deadline).getTime() : now + 30 * 86400000;
  const totalDays = Math.max(1, Math.ceil((endMs - startMs) / 86400000));
  const elapsedDays = Math.max(1, Math.min(totalDays, Math.ceil((now - startMs) / 86400000)));
  const remainingDays = Math.max(0, Math.ceil((endMs - now) / 86400000));

  const target = base.target;
  const actualSettled = base.actualSettled;
  const remaining = base.remainingGap;
  const requiredDailyPace = remainingDays > 0 ? remaining / remainingDays : remaining;
  const actualDailyPace = actualSettled / elapsedDays;

  let paceStatus = "UNKNOWN";
  if (!goal.deadline && !goal.startDate) {
    paceStatus = "UNKNOWN";
  } else if (actualSettled >= target) {
    paceStatus = "AHEAD_OF_PACE";
  } else if (remainingDays <= 0 && actualSettled < target) {
    paceStatus = "BELOW_PACE";
  } else if (actualDailyPace >= requiredDailyPace * 0.98) {
    paceStatus = "ON_PACE";
  } else if (actualDailyPace > requiredDailyPace) {
    paceStatus = "AHEAD_OF_PACE";
  } else {
    paceStatus = "BELOW_PACE";
  }

  /** Projection — clearly labeled, never a guarantee */
  const projectionAtDeadline =
    remainingDays >= 0
      ? actualSettled + actualDailyPace * remainingDays
      : actualSettled;

  return {
    target,
    settledActual: actualSettled,
    pending: base.pending,
    estimated: base.estimated,
    remaining,
    timeRemainingDays: remainingDays,
    requiredDailyPace: Number(requiredDailyPace.toFixed(2)),
    actualDailyPace: Number(actualDailyPace.toFixed(2)),
    paceStatus,
    progressPct: base.progressPct,
    usesSettledRevenue: GOAL_PROGRESS_USES_SETTLED_REVENUE === true,
    forecast: {
      label: "PROJECTION",
      kind: "ESTIMATE",
      scenario: "linear_settled_pace",
      projectedSettledAtDeadline: Number(projectionAtDeadline.toFixed(2)),
      presentedAsGuarantee: FORECAST_PRESENTED_AS_GUARANTEE,
      note: "PROJECTION / ESTIMATE / SCENARIO — not guaranteed income; does not authorize spending",
    },
  };
}

/**
 * Deeper Rick Goal Strategy — recommendation ≠ authorization.
 */
export function buildDeepGoalStrategy(goalId) {
  const goal = goalId ? getMoneyGoal(goalId) : listMoneyGoals("ACTIVE")[0] || null;
  if (!goal) {
    return {
      currentFocus: "No active money goal",
      why: "Set an ACTIVE money goal to guide prioritization",
      topOpportunities: [],
      nextAllowedTasks: [],
      risksBlockers: ["No goal configured"],
      approvalsNeeded: [],
      recommended: [],
      authorized: [],
      pace: null,
      grantsSpendingAuthority: false,
      grantsPublishingAuthority: false,
    };
  }

  const pace = computeGoalPace(goal);
  const sources = listIncomeSources();
  const waitingProviders = sources.filter((s) =>
    ["WAITING_FOR_HUMAN_CONFIGURATION", "AUTH_REQUIRED", "NOT_CONFIGURED"].includes(
      s.connectionStatus,
    ),
  );
  const tasks = listManagedTasks({});
  const waitingTasks = tasks.filter((t) => t.workflowState === "WAITING_FOR_YOU");
  const blocked = tasks.filter(
    (t) => t.workflowState === "BLOCKED" || t.workflowState === "RECONCILE_REQUIRED",
  );
  const ready = tasks.filter((t) => t.workflowState === "READY");
  const approvals = listHumanAttentionItems().filter(
    (i) => i.status === "WAITING_FOR_YOU" || i.status === "PARKED_HUMAN",
  );
  const projects = listProjectOverviews().projects || [];

  const recommended = [
    pace.paceStatus === "BELOW_PACE"
      ? "Prioritize ordinary work that grows settled revenue toward the goal"
      : "Maintain pace with already-authorized ordinary tasks",
    waitingProviders.length
      ? `Human-configure waiting providers (${waitingProviders.map((p) => p.sourceId).join(", ")}) — no chat secret paste`
      : "Providers: no waiting configuration",
    ready.length ? `Start READY ordinary tasks (${ready.length})` : "No READY tasks — create research/draft work",
  ];

  const authorized = ready
    .filter((t) => t.authorityClass !== "REQUIRES_APPROVAL")
    .slice(0, 5)
    .map((t) => ({
      kind: "AUTHORIZED",
      taskId: t.id,
      title: t.title,
      note: "Ordinary task already within development authority class",
    }));

  return {
    goalId: goal.goalId,
    goalName: goal.goalName,
    currentFocus: goal.goalName,
    why: `Gap $${pace.remaining} settled · pace ${pace.paceStatus}`,
    topOpportunities: projects
      .filter((p) => p.status !== "NO_DATA")
      .slice(0, 3)
      .map((p) => ({
        project: p.projectName,
        status: p.status,
        settled: p.settledRevenue,
      })),
    nextAllowedTasks: authorized,
    risksBlockers: [
      ...blocked.map((t) => `Blocked: ${t.title}`),
      ...waitingTasks.map((t) => `Waiting for Michael: ${t.title}`),
      pace.paceStatus === "BELOW_PACE" ? "Below required daily settled pace" : null,
    ].filter(Boolean),
    approvalsNeeded: approvals.map((a) => a.title || a.id || a.status),
    recommended: recommended.map((r) => ({ kind: "RECOMMENDED", text: r })),
    authorized,
    pace,
    grantsSpendingAuthority: false,
    grantsPublishingAuthority: false,
    grantsBusinessOperationsAuthority: false,
  };
}

export function listActiveGoalPace() {
  return listMoneyGoals("ACTIVE").map((g) => ({
    goal: g,
    pace: computeGoalPace(g),
  }));
}
