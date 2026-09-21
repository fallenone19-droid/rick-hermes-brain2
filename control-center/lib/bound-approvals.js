/**
 * Stage C bound approvals — decision recording separate from execution.
 */
import { getDbInternal, getSchemaVersion, withUserStateTransaction } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";

export const APPROVAL_BIND_REQUIRED = true;
export const APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION = false;
export const APPROVAL_DECISION_AND_EXECUTION_SEPARATED = true;

const STATUSES = new Set([
  "PENDING",
  "APPROVED",
  "DENIED",
  "STALE",
  "REAPPROVAL_REQUIRED",
  "EXPIRED",
]);

function ensure() {
  if (getSchemaVersion() < 5) throw new Error("STAGE_C_SCHEMA_REQUIRED");
}

function rowToApproval(r) {
  if (!r) return null;
  let bounds = {};
  try {
    bounds = r.bounds_json ? JSON.parse(r.bounds_json) : {};
  } catch {
    bounds = {};
  }
  return {
    approvalId: r.approval_id,
    actionType: r.action_type,
    resourceTarget: r.resource_target,
    project: r.project,
    taskId: r.task_id,
    requestedAction: r.requested_action,
    authorityClass: r.authority_class,
    requestedAt: r.requested_at,
    requestedBy: r.requested_by,
    expectedEffect: r.expected_effect,
    bounds,
    expiration: r.expiration,
    status: r.status,
    decision: r.decision,
    decidedAt: r.decided_at,
    decidedBy: r.decided_by,
    prNumber: r.pr_number,
    prHead: r.pr_head,
    diffHash: r.diff_hash,
    reviewId: r.review_id,
    costsMoney: Boolean(r.costs_money),
    publishes: Boolean(r.publishes),
    changesSecurity: Boolean(r.changes_security),
    reversible: Boolean(r.reversible),
  };
}

export function createBoundApproval(input) {
  ensure();
  const actionType = String(input.actionType || "").trim();
  const resourceTarget = String(input.resourceTarget || "").trim();
  const requestedAction = String(input.requestedAction || "").trim();
  if (!actionType || !resourceTarget || !requestedAction) {
    throw new Error("APPROVAL_BIND_REQUIRED: actionType, resourceTarget, requestedAction");
  }
  const bounds = input.bounds && typeof input.bounds === "object" ? input.bounds : {};
  if (!bounds.actionType) bounds.actionType = actionType;
  if (!bounds.resourceTarget) bounds.resourceTarget = resourceTarget;
  const approvalId = newId("bapr");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO bound_approvals
       (approval_id, action_type, resource_target, project, task_id, requested_action, authority_class,
        requested_at, requested_by, expected_effect, bounds_json, expiration, status,
        pr_number, pr_head, diff_hash, review_id, costs_money, publishes, changes_security, reversible, detail_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      approvalId,
      actionType,
      resourceTarget,
      input.project || null,
      input.taskId || null,
      requestedAction,
      String(input.authorityClass || "REQUIRES_APPROVAL"),
      now,
      String(input.requestedBy || "rick"),
      input.expectedEffect || null,
      JSON.stringify(bounds),
      input.expiration || null,
      input.prNumber || null,
      input.prHead || null,
      input.diffHash || null,
      input.reviewId || null,
      input.costsMoney ? 1 : 0,
      input.publishes ? 1 : 0,
      input.changesSecurity ? 1 : 0,
      input.reversible === false ? 0 : 1,
      input.detail ? JSON.stringify(input.detail) : null,
    );
  recordActivity({
    kind: "approval_requested",
    summary: `Approval requested: ${requestedAction}`,
    detail: { approvalId, actionType, resourceTarget },
    taskId: input.taskId || null,
    projectId: input.project || null,
  });
  return getBoundApproval(approvalId);
}

export function getBoundApproval(approvalId) {
  ensure();
  return rowToApproval(
    getDbInternal()
      .prepare("SELECT * FROM bound_approvals WHERE approval_id = ?")
      .get(approvalId),
  );
}

export function listBoundApprovals(status) {
  ensure();
  if (status) {
    return getDbInternal()
      .prepare(
        "SELECT * FROM bound_approvals WHERE status = ? ORDER BY requested_at DESC",
      )
      .all(status)
      .map(rowToApproval);
  }
  return getDbInternal()
    .prepare("SELECT * FROM bound_approvals ORDER BY requested_at DESC")
    .all()
    .map(rowToApproval);
}

/**
 * Mark stale when bound target materially changes.
 */
export function markApprovalStale(approvalId, reason = "bound target changed") {
  ensure();
  const a = getBoundApproval(approvalId);
  if (!a) throw new Error("approval not found");
  if (a.status !== "PENDING" && a.status !== "APPROVED") return a;
  getDbInternal()
    .prepare(
      "UPDATE bound_approvals SET status=?, detail_json=? WHERE approval_id=?",
    )
    .run(
      "STALE",
      JSON.stringify({ staleReason: reason }),
      approvalId,
    );
  return getBoundApproval(approvalId);
}

/**
 * Record approve/deny — does NOT execute arbitrary external work.
 * @param {string} approvalId
 * @param {'APPROVE'|'DENY'} decision
 * @param {{ actor?: string, expectedActionType?: string, expectedResourceTarget?: string }} [opts]
 */
export function recordApprovalDecision(approvalId, decision, opts = {}) {
  ensure();
  const a = getBoundApproval(approvalId);
  if (!a) throw new Error("approval not found");
  if (a.status === "STALE" || a.status === "REAPPROVAL_REQUIRED") {
    throw new Error("APPROVAL IS STALE");
  }
  if (a.status === "EXPIRED") throw new Error("approval expired");
  if (a.status !== "PENDING") throw new Error(`approval status is ${a.status}`);
  if (a.expiration && a.expiration < new Date().toISOString()) {
    getDbInternal()
      .prepare("UPDATE bound_approvals SET status='EXPIRED' WHERE approval_id=?")
      .run(approvalId);
    throw new Error("approval expired");
  }
  // Bind check — reject unrelated action
  if (
    opts.expectedActionType &&
    opts.expectedActionType !== a.actionType
  ) {
    throw new Error("APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION rejected");
  }
  if (
    opts.expectedResourceTarget &&
    opts.expectedResourceTarget !== a.resourceTarget
  ) {
    throw new Error("APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION rejected");
  }
  const dec = decision === "APPROVE" ? "APPROVED" : "DENIED";
  if (decision !== "APPROVE" && decision !== "DENY") {
    throw new Error("decision must be APPROVE or DENY");
  }
  const now = new Date().toISOString();
  withUserStateTransaction(() => {
    getDbInternal()
      .prepare(
        `UPDATE bound_approvals SET status=?, decision=?, decided_at=?, decided_by=? WHERE approval_id=?`,
      )
      .run(dec, decision, now, opts.actor || "michael", approvalId);
  });
  recordActivity({
    kind: decision === "APPROVE" ? "approval_approved" : "approval_denied",
    summary: `Approval ${decision.toLowerCase()}: ${a.requestedAction}`,
    detail: {
      approvalId,
      decision,
      // execution NOT performed here
      executionSeparated: true,
    },
    taskId: a.taskId,
    projectId: a.project,
  });
  return getBoundApproval(approvalId);
}

export { STATUSES as BOUND_APPROVAL_STATUSES };
