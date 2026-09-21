/**
 * Money Goals architecture (Stage A stub).
 * MONEY GOAL != SPENDING AUTHORITY.
 * Goals may guide research / content / prioritization only.
 */

/** @typedef {'OVERALL' | 'PROJECT' | 'INCOME_SOURCE'} GoalScope */
/** @typedef {'ACTIVE' | 'PAUSED' | 'HIT' | 'MISSED' | 'DRAFT'} GoalStatus */

/**
 * @typedef {object} MoneyGoal
 * @property {string} goalId
 * @property {string} goalName
 * @property {number} targetAmount
 * @property {string} timePeriodOrDeadline
 * @property {GoalScope} scope
 * @property {string | null} scopeRef
 * @property {GoalStatus} status
 * @property {number | null} actual
 * @property {number | null} pending
 */

/** In-memory Stage A store — empty until Michael creates goals (no fake goals). */
const goals = /** @type {MoneyGoal[]} */ ([]);

export function listMoneyGoals() {
  return [...goals];
}

/**
 * Create a goal record (local CC only). Does NOT authorize spend.
 * @param {Partial<MoneyGoal> & { goalName: string, targetAmount: number }} input
 */
export function createMoneyGoal(input) {
  const goal = {
    goalId: `goal_${Date.now().toString(36)}`,
    goalName: String(input.goalName || "").trim() || "Untitled goal",
    targetAmount: Number(input.targetAmount) || 0,
    timePeriodOrDeadline: input.timePeriodOrDeadline || "monthly",
    scope: input.scope || "OVERALL",
    scopeRef: input.scopeRef || null,
    status: input.status || "DRAFT",
    actual: null,
    pending: null,
  };
  goals.push(goal);
  return goal;
}

export function goalProgress(goal) {
  const actual = typeof goal.actual === "number" ? goal.actual : 0;
  const pending = typeof goal.pending === "number" ? goal.pending : 0;
  const remaining = Math.max(0, goal.targetAmount - actual);
  const pct =
    goal.targetAmount > 0
      ? Math.min(100, Math.round((actual / goal.targetAmount) * 100))
      : 0;
  return {
    target: goal.targetAmount,
    actual,
    pending,
    remainingGap: remaining,
    progressPct: pct,
    /** pending is shown separately — never counted as actual */
    note: "PENDING is not counted in ACTUAL progress",
  };
}

/**
 * Goal strategy shell — recommendations only; no spend authority.
 * @param {MoneyGoal | null} goal
 */
export function buildGoalStrategy(goal) {
  if (!goal) {
    return {
      currentGap: null,
      contributingProjects: [],
      recommendedTasks: [],
      currentFocus: "No active money goal set",
      why: "Set a goal to guide ALLOWED prioritization only",
      expectedImpact: "n/a",
      grantsSpendingAuthority: false,
    };
  }
  const p = goalProgress(goal);
  return {
    currentGap: p.remainingGap,
    contributingProjects: [],
    recommendedTasks: [],
    currentFocus: goal.goalName,
    why: "Prioritize ALLOWED research/content/optimization toward this target",
    expectedImpact: "Guidance only — not a spend or publish authorization",
    grantsSpendingAuthority: false,
  };
}

/** Hard wall */
export const GOAL_GRANTS_SPENDING_AUTHORITY = false;
export const MONEY_GOALS_ARCHITECTURE = "local-stub-stage-a";
