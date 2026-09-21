/**
 * Stage C bound approvals — decision recording separate from execution.
 */
import { getDbInternal, getSchemaVersion, withUserStateTransaction } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";

export const APPROVAL_BIND_REQUIRED = true;
export const APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION = false;
export const APPROVAL_DECISION_AND_EXECUTION_SEPARATED = true;
export const STALE_APPROVAL_CAN_EXECUTE = false;
export const GENERIC_APPROVAL_EXECUTOR = false;

const STATUSES = new Set([
  "PENDING",
  "APPROVED",
  "DENIED",
  "STALE",
  "REAPPROVAL_REQUIRED",
  "EXPIRED",
  "CONSUMED",
  "VALID",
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
  const base = {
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
  return { ...base, validityState: computeValidityState(base) };
}

/**
 * Explicit validity: VALID | STALE | EXPIRED | DENIED | APPROVED | CONSUMED | REAPPROVAL_REQUIRED
 */
export function computeValidityState(a) {
  if (!a) return "STALE";
  if (a.status === "DENIED") return "DENIED";
  if (a.status === "CONSUMED") return "CONSUMED";
  if (a.status === "STALE") return "STALE";
  if (a.status === "REAPPROVAL_REQUIRED") return "REAPPROVAL_REQUIRED";
  if (a.status === "EXPIRED") return "EXPIRED";
  if (a.expiration && a.expiration < new Date().toISOString()) return "EXPIRED";
  if (a.status === "APPROVED") return "APPROVED";
  if (a.status === "PENDING" || a.status === "VALID") return "VALID";
  return a.status || "STALE";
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
  if (a.status !== "PENDING" && a.status !== "APPROVED" && a.status !== "VALID") {
    return a;
  }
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
 * Material bind change → REAPPROVAL_REQUIRED (not silently reusable).
 */
export function markReapprovalRequired(approvalId, reason = "bound target changed") {
  ensure();
  const a = getBoundApproval(approvalId);
  if (!a) throw new Error("approval not found");
  getDbInternal()
    .prepare(
      "UPDATE bound_approvals SET status=?, detail_json=? WHERE approval_id=?",
    )
    .run(
      "REAPPROVAL_REQUIRED",
      JSON.stringify({ reapprovalReason: reason }),
      approvalId,
    );
  return getBoundApproval(approvalId);
}

/**
 * Revalidate immutable bind identity before APPROVE.
 * @returns {{ ok: boolean, approval: object, reason?: string }}
 */
export function revalidateApprovalBind(approvalId, currentBind = {}) {
  ensure();
  const a = getBoundApproval(approvalId);
  if (!a) return { ok: false, approval: null, reason: "not found" };
  if (a.expiration && a.expiration < new Date().toISOString()) {
    getDbInternal()
      .prepare("UPDATE bound_approvals SET status='EXPIRED' WHERE approval_id=?")
      .run(approvalId);
    return { ok: false, approval: getBoundApproval(approvalId), reason: "EXPIRED" };
  }
  if (["STALE", "REAPPROVAL_REQUIRED", "EXPIRED", "CONSUMED", "DENIED"].includes(a.status)) {
    return { ok: false, approval: a, reason: a.status };
  }
  const checks = [
    ["actionType", a.actionType, currentBind.actionType],
    ["resourceTarget", a.resourceTarget, currentBind.resourceTarget],
    ["prHead", a.prHead, currentBind.prHead],
    ["diffHash", a.diffHash, currentBind.diffHash],
    ["reviewId", a.reviewId, currentBind.reviewId],
  ];
  for (const [name, expected, actual] of checks) {
    if (actual != null && expected != null && String(actual) !== String(expected)) {
      markReapprovalRequired(approvalId, `${name} changed`);
      return {
        ok: false,
        approval: getBoundApproval(approvalId),
        reason: "REAPPROVAL_REQUIRED",
      };
    }
  }
  return { ok: true, approval: a };
}

/**
 * Mark APPROVED approval as CONSUMED after a legitimate bounded consume step.
 * Does not execute arbitrary work (GENERIC_APPROVAL_EXECUTOR = NO).
 */
export function consumeBoundApproval(approvalId, opts = {}) {
  ensure();
  if (STALE_APPROVAL_CAN_EXECUTE) {
    throw new Error("STALE_APPROVAL_CAN_EXECUTE must remain NO");
  }
  const a = getBoundApproval(approvalId);
  if (!a) throw new Error("approval not found");
  if (a.status !== "APPROVED") throw new Error(`cannot consume status ${a.status}`);
  if (GENERIC_APPROVAL_EXECUTOR) throw new Error("GENERIC_APPROVAL_EXECUTOR must remain NO");
  getDbInternal()
    .prepare(
      "UPDATE bound_approvals SET status='CONSUMED', detail_json=? WHERE approval_id=?",
    )
    .run(
      JSON.stringify({ consumedAt: new Date().toISOString(), actor: opts.actor || "system" }),
      approvalId,
    );
  recordActivity({
    kind: "approval_consumed",
    summary: `Approval consumed (bookkeeping only): ${a.requestedAction}`,
    detail: { approvalId, executed: false },
  });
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
  if (a.status === "CONSUMED") throw new Error("approval already consumed");
  if (a.status !== "PENDING" && a.status !== "VALID") {
    throw new Error(`approval status is ${a.status}`);
  }
  if (a.expiration && a.expiration < new Date().toISOString()) {
    getDbInternal()
      .prepare("UPDATE bound_approvals SET status='EXPIRED' WHERE approval_id=?")
      .run(approvalId);
    throw new Error("approval expired");
  }
  // Bind check — reject unrelated action (before tip revalidation)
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
  // Before APPROVE: revalidate immutable tip identity when provided
  if (decision === "APPROVE") {
    const tipBind = {};
    if (opts.prHead != null) tipBind.prHead = opts.prHead;
    if (opts.diffHash != null) tipBind.diffHash = opts.diffHash;
    if (opts.reviewId != null) tipBind.reviewId = opts.reviewId;
    if (Object.keys(tipBind).length) {
      const v = revalidateApprovalBind(approvalId, tipBind);
      if (!v.ok) {
        throw new Error(
          v.reason === "REAPPROVAL_REQUIRED"
            ? "REAPPROVAL_REQUIRED"
            : `APPROVAL IS STALE (${v.reason})`,
        );
      }
    }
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
