/**
 * Money Goals — Stage B durable SQLite CRUD.
 * MONEY GOAL ≠ SPENDING / PUBLISHING / BOG authority.
 */
import {
  getDbInternal,
  getSchemaVersion,
  withUserStateTransaction,
  CONTROL_CENTER_USER_STATE_ATOMIC_WRITE,
} from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";
import { aggregateIncome, listIncomeSources } from "./income-providers.js";
import { buildMoneyLedger } from "./money-ledger.js";

export const GOAL_GRANTS_SPENDING_AUTHORITY = false;
export const GOAL_GRANTS_PUBLISHING_AUTHORITY = false;
export const GOAL_GRANTS_BUSINESS_OPERATIONS_AUTHORITY = false;
export const GOAL_PROGRESS_USES_SETTLED_REVENUE = true;
export const MONEY_GOALS_ARCHITECTURE = "sqlite-stage-b";
export { CONTROL_CENTER_USER_STATE_ATOMIC_WRITE };

const SCOPES = new Set(["OVERALL", "PROJECT", "INCOME_SOURCE"]);
const STATUSES = new Set(["ACTIVE", "PAUSED", "ACHIEVED", "ARCHIVED", "DRAFT"]);

function ensure() {
  if (getSchemaVersion() < 4) throw new Error("STAGE_B_SCHEMA_REQUIRED");
}

function rowToGoal(r) {
  if (!r) return null;
  return {
    goalId: r.goal_id,
    goalName: r.goal_name,
    targetAmount: r.target_amount,
    currency: r.currency,
    timePeriod: r.time_period,
    startDate: r.start_date,
    deadline: r.deadline,
    scope: r.scope,
    scopeRef: r.scope_ref,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function listMoneyGoals(status) {
  ensure();
  if (status) {
    return getDbInternal()
      .prepare(
        "SELECT * FROM money_goals WHERE status = ? ORDER BY updated_at DESC",
      )
      .all(status)
      .map(rowToGoal);
  }
  return getDbInternal()
    .prepare("SELECT * FROM money_goals ORDER BY updated_at DESC")
    .all()
    .map(rowToGoal);
}

export function getMoneyGoal(goalId) {
  ensure();
  return rowToGoal(
    getDbInternal()
      .prepare("SELECT * FROM money_goals WHERE goal_id = ?")
      .get(goalId),
  );
}

export function createMoneyGoal(input) {
  ensure();
  const goalName = String(input.goalName || "").trim();
  if (!goalName) throw new Error("goal name required");
  const targetAmount = Number(input.targetAmount);
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
    throw new Error("target amount must be a number > 0");
  }
  const scope = SCOPES.has(input.scope) ? input.scope : "OVERALL";
  const status = STATUSES.has(input.status) ? input.status : "ACTIVE";
  const currency = String(input.currency || "USD").trim().slice(0, 8) || "USD";
  const timePeriod = String(input.timePeriod || input.timePeriodOrDeadline || "monthly").trim();
  const startDate = input.startDate ? String(input.startDate) : null;
  const deadline = input.deadline ? String(input.deadline) : null;
  if (startDate && deadline && deadline < startDate) {
    throw new Error("deadline must be on or after start date");
  }
  const goalId = newId("goal");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO money_goals
       (goal_id, goal_name, target_amount, currency, time_period, start_date, deadline, scope, scope_ref, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      goalId,
      goalName,
      targetAmount,
      currency,
      timePeriod,
      startDate,
      deadline,
      scope,
      input.scopeRef || null,
      status,
      now,
      now,
    );
  recordActivity({
    kind: "goal_created",
    summary: `Money goal created: ${goalName} ($${targetAmount})`,
  });
  return getMoneyGoal(goalId);
}

export function updateMoneyGoal(goalId, patch) {
  ensure();
  const existing = getMoneyGoal(goalId);
  if (!existing) throw new Error("goal not found");
  const goalName =
    patch.goalName != null ? String(patch.goalName).trim() : existing.goalName;
  if (!goalName) throw new Error("goal name required");
  const targetAmount =
    patch.targetAmount != null
      ? Number(patch.targetAmount)
      : existing.targetAmount;
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
    throw new Error("target amount must be a number > 0");
  }
  const status = patch.status
    ? STATUSES.has(patch.status)
      ? patch.status
      : existing.status
    : existing.status;
  const scope = patch.scope
    ? SCOPES.has(patch.scope)
      ? patch.scope
      : existing.scope
    : existing.scope;
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `UPDATE money_goals SET goal_name=?, target_amount=?, currency=?, time_period=?,
       start_date=?, deadline=?, scope=?, scope_ref=?, status=?, updated_at=?
       WHERE goal_id=?`,
    )
    .run(
      goalName,
      targetAmount,
      patch.currency || existing.currency,
      patch.timePeriod || existing.timePeriod,
      patch.startDate !== undefined ? patch.startDate : existing.startDate,
      patch.deadline !== undefined ? patch.deadline : existing.deadline,
      scope,
      patch.scopeRef !== undefined ? patch.scopeRef : existing.scopeRef,
      status,
      now,
      goalId,
    );
  recordActivity({
    kind: "goal_updated",
    summary: `Money goal updated: ${goalName} → ${status}`,
  });
  return getMoneyGoal(goalId);
}

export function setGoalStatus(goalId, status) {
  return updateMoneyGoal(goalId, { status });
}

export function archiveMoneyGoal(goalId) {
  return setGoalStatus(goalId, "ARCHIVED");
}

/**
 * Active monthly target Michael set on Money Goals.
 * Rick does not invent or write this number.
 */
export function monthlyIncomeTarget(goals) {
  const list = goals || listMoneyGoals();
  const monthly = list.find(
    (goal) =>
      goal.status === "ACTIVE" && /month/i.test(String(goal.timePeriod || "")),
  );
  if (!monthly) return null;
  return {
    goalId: monthly.goalId,
    goalName: monthly.goalName,
    targetAmount: monthly.targetAmount,
    currency: monthly.currency,
    timePeriod: monthly.timePeriod,
    setBy: "Michael",
  };
}

/** Progress uses settled revenue only. Ledger settled wins when real rows exist. */
export function goalProgress(goal) {
  const ledger = buildMoneyLedger();
  const agg = aggregateIncome(listIncomeSources());
  const useLedger =
    ledger.totals.settledKnown ||
    ledger.totals.pendingKnown ||
    ledger.totals.estimatedKnown;
  const actual = useLedger
    ? ledger.totals.settledKnown
      ? ledger.totals.settledRevenue
      : 0
    : typeof agg.actualSettled === "number"
      ? agg.actualSettled
      : 0;
  const pending = useLedger
    ? ledger.totals.pendingKnown
      ? ledger.totals.pending
      : 0
    : typeof agg.pending === "number"
      ? agg.pending
      : 0;
  const estimated = useLedger
    ? ledger.totals.estimatedKnown
      ? ledger.totals.estimated
      : 0
    : typeof agg.estimated === "number"
      ? agg.estimated
      : 0;
  const remaining = Math.max(0, goal.targetAmount - actual);
  const pct =
    goal.targetAmount > 0
      ? Math.min(100, Math.round((actual / goal.targetAmount) * 100))
      : 0;
  let timeRemaining = null;
  if (goal.deadline) {
    const ms = new Date(goal.deadline).getTime() - Date.now();
    timeRemaining =
      Number.isFinite(ms) ? `${Math.max(0, Math.ceil(ms / 86400000))}d` : null;
  }
  return {
    target: goal.targetAmount,
    actualSettled: actual,
    pending,
    estimated,
    remainingGap: remaining,
    progressPct: pct,
    timeRemaining,
    pace: goal.timePeriod || "—",
    note: useLedger
      ? "Progress uses ACTUAL SETTLED from the money ledger — pending/estimated excluded"
      : "Progress uses ACTUAL SETTLED only — pending/estimated excluded",
    thisMonthSettled: ledger.thisMonth.settledKnown
      ? ledger.thisMonth.settledRevenue
      : null,
  };
}

export function buildGoalStrategy(goal) {
  if (!goal) {
    return {
      currentTarget: null,
      actualProgress: null,
      remainingGap: null,
      timeRemaining: null,
      contributingSources: [],
      contributingProjects: [],
      recommendedTasks: [],
      currentFocus: "No active money goal set",
      why: "Set a goal to guide ALLOWED prioritization only",
      expectedImpact: "n/a",
      grantsSpendingAuthority: false,
      grantsPublishingAuthority: false,
      grantsBusinessOperationsAuthority: false,
    };
  }
  const p = goalProgress(goal);
  const sources = listIncomeSources().filter(
    (s) => s.connectionStatus === "CONNECTED",
  );
  return {
    currentTarget: p.target,
    actualProgress: p.actualSettled,
    remainingGap: p.remainingGap,
    timeRemaining: p.timeRemaining,
    contributingSources: sources.map((s) => s.sourceName),
    contributingProjects: sources.map((s) => s.sourceId),
    recommendedTasks: [
      "Prioritize ordinary ALLOWED work toward the active goal",
      "Improve connected source conversion where data exists",
      "Draft research/content tasks — spend/publish require Approvals",
    ],
    currentFocus: goal.goalName,
    why: "Optimization objective only — not spend or publish authority",
    expectedImpact: "Guides prioritization of already-authorized ordinary work",
    grantsSpendingAuthority: false,
    grantsPublishingAuthority: false,
    grantsBusinessOperationsAuthority: false,
  };
}
