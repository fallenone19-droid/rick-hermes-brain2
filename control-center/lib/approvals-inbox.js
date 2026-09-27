/**
 * Approvals / human-attention aggregation (Stage B + C bound approvals).
 * Roadmap Item #3 Batch Approvals View = ONE screen over this inbox.
 * Approve/deny recording ≠ arbitrary execution.
 * No Approve All / standing / wildcard / mass authority.
 */
import { loadPendingApprovalFile } from "./approvals.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { listManagedTasks } from "./task-mgmt.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import {
  listBoundApprovals,
  getBoundApproval,
  APPROVAL_BIND_REQUIRED,
  APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION,
  APPROVAL_DECISION_AND_EXECUTION_SEPARATED,
} from "./bound-approvals.js";

export const GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = false;
export const APPROVAL_EQUALS_AUTHORITY_FOR_UNRELATED_ACTIONS = false;
/** Roadmap #3: batch = one screen, not mass authority. */
export const BATCH_APPROVALS_APPROVE_ALL_ENABLED = false;
export const BATCH_APPROVALS_DENY_ALL_ENABLED = false;
export const BATCH_APPROVALS_STANDING_AUTHORITY = false;
export const BATCH_APPROVALS_WILDCARD_APPROVAL = false;
export const EMPTY_PENDING_APPROVALS_LABEL = "No pending human approvals.";
export {
  APPROVAL_BIND_REQUIRED,
  APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION,
  APPROVAL_DECISION_AND_EXECUTION_SEPARATED,
};

/**
 * Derive attention urgency for Stage E attention center.
 * @param {{ changesSecurity?: boolean, costsMoney?: boolean, publishes?: boolean, status?: string, stale?: boolean }} item
 */
export function deriveAttentionUrgency(item) {
  if (item.changesSecurity) return "HIGH";
  if (item.stale) return "HIGH";
  if (item.costsMoney || item.publishes) return "MEDIUM";
  if (item.status === "PARKED_HUMAN" || item.status === "WAITING_FOR_YOU") return "MEDIUM";
  if (item.status === "PENDING") return "NORMAL";
  return "LOW";
}

function withAttentionMeta(item) {
  const stale =
    Boolean(item.stale) ||
    /STALE|EXPIRED|REAPPROVAL/i.test(String(item.status || "")) ||
    /STALE|EXPIRED/i.test(String(item.blocker || ""));
  const urgency = item.urgency || deriveAttentionUrgency({ ...item, stale });
  return {
    ...item,
    urgency,
    stale,
    actionType: item.actionType || item.authorityClass || null,
    boundTarget: item.boundTarget || item.boundTo || null,
  };
}

/**
 * @returns {Array<object>}
 */
export function listHumanAttentionItems() {
  const items = [];
  const snap = loadDevelopmentSnapshot();
  const pending = loadPendingApprovalFile();

  items.push(
    withAttentionMeta({
    id: "ns-merge-capability",
    what: "Night Shift autonomous merge capability",
    why: "Origin hosted-agent token lacks PR merge scope",
    whatRickWants: "Cloud Agent merge scope for ordinary PRs",
    requestedBy: "Night Shift / Day Shift audit",
    project: "night-shift",
    task: null,
    actionType: "CREDENTIAL_PERMISSION",
    authorityClass: "CREDENTIAL_PERMISSION",
    risk: "Unattended multi-MU Night Shift blocked until merge scope granted",
    willHappen:
      "After Michael grants Cloud Agent merge scope, ordinary PRs may auto-merge under existing gates",
    willNotHappen: "No silent spend, BOG open, Decision D, Multi-Agent, or secret paste",
    boundTo: "ORIGIN_TOKEN_SCOPE capability (not a single PR)",
    boundTarget: "ORIGIN_TOKEN_SCOPE capability (not a single PR)",
    costsMoney: false,
    publishes: false,
    changesSecurity: true,
    reversible: false,
    createdAt: null,
    status: "PARKED_HUMAN",
    blocker: "ORIGIN_TOKEN_SCOPE",
    actions: { approve: false, deny: false, reviewDetails: "/night-shift" },
  }),
  );

  if (pending) {
    items.push(
      withAttentionMeta({
      id: `pending-${pending.approvalId || pending.stageId || "file"}`,
      what: pending.what || pending.action || "Bound APPROVE pending",
      why: pending.why || pending.detail || "Pending approval file present",
      whatRickWants: pending.what || pending.action || "Consume bound approval",
      requestedBy: pending.actor || "controller",
      project: pending.stageId || null,
      task: pending.taskId || null,
      actionType: "BOUND_APPROVE",
      authorityClass: "BOUND_APPROVE",
      risk: "Consumes single-use bound approval only",
      willHappen: "Existing approveBound path records consumption for this exact bound action",
      willNotHappen: "No unrelated tool execution; Approval ≠ authority for other actions",
      boundTo: pending.approvalId || pending.stageId || "PENDING_APPROVAL.json",
      boundTarget: pending.approvalId || pending.stageId || "PENDING_APPROVAL.json",
      costsMoney: false,
      publishes: false,
      changesSecurity: false,
      reversible: false,
      createdAt: pending.createdAt || pending.at || null,
      status: "WAITING_FOR_YOU",
      blocker: null,
      actions: { approve: true, deny: false, reviewDetails: "/approvals" },
      raw: pending,
    }),
    );
  }

  if (snap.humanAttentionRequired) {
    items.push(
      withAttentionMeta({
      id: "controller-attention",
      what: "Controller requires human attention",
      why:
        snap.controller?.interruption?.detail ||
        snap.escalation?.why ||
        `phase ${snap.controller?.phase || "unknown"}`,
      whatRickWants: "Michael decision on Live Ops",
      requestedBy: "autonomous-controller",
      project: snap.currentStageId,
      task: snap.controller?.activeRunId || null,
      actionType: "HUMAN_GATE",
      authorityClass: "HUMAN_GATE",
      risk: "Work paused until Michael decides",
      willHappen: "Review Live Ops / Approvals and decide next step",
      willNotHappen: `BOG stays ${BUSINESS_OPERATIONS_GATE_STATE}; Decision D not authorized`,
      boundTo: snap.controller?.activeRunId || "controller",
      boundTarget: snap.controller?.activeRunId || "controller",
      costsMoney: false,
      publishes: false,
      changesSecurity: false,
      reversible: true,
      createdAt: snap.controller?.updatedAt || null,
      status: "WAITING_FOR_YOU",
      blocker: snap.controller?.interruption?.kind || "HUMAN_REQUIRED",
      actions: { approve: false, deny: false, reviewDetails: "/ops" },
    }),
    );
  }

  try {
    for (const a of listBoundApprovals("PENDING")) {
      const item = boundApprovalToViewItem(a);
      items.push(item);
    }
  } catch {
    /* schema < 5 */
  }

  try {
    for (const t of listManagedTasks({})) {
      if (t.workflowState === "WAITING_FOR_YOU" || t.approvalRequired) {
        items.push(
          withAttentionMeta({
          id: `task-${t.id}`,
          what: t.title,
          why: `Task authority class ${t.authorityClass}`,
          whatRickWants: `Human review of task ${t.id}`,
          requestedBy: "task-management",
          project: t.projectId,
          task: t.id,
          actionType: "TASK_REVIEW",
          authorityClass: t.authorityClass,
          risk: "Sensitive/ordinary work gated for human",
          willHappen: "Michael reviews and advances workflow when appropriate",
          willNotHappen: "No spend/publish/deploy from this card alone",
          boundTo: t.id,
          boundTarget: `task:${t.id}`,
          costsMoney: false,
          publishes: false,
          changesSecurity: false,
          reversible: true,
          createdAt: t.createdAt,
          status: t.workflowState,
          blocker: t.blocker,
          actions: { approve: false, deny: false, reviewDetails: `/tasks#${t.id}` },
        }),
        );
      }
    }
  } catch {
    /* DB not open */
  }

  return items;
}

export function countWaitingApprovals() {
  return listHumanAttentionItems().filter(
    (i) =>
      i.status === "WAITING_FOR_YOU" ||
      i.status === "PENDING" ||
      i.status === "PARKED_HUMAN" ||
      i.actions?.approve,
  ).length;
}

/**
 * Map a DB bound approval into a view card (pending or decided).
 * Malformed rows (missing bind identity) are non-actionable.
 */
export function boundApprovalToViewItem(a) {
  if (!a || typeof a !== "object") {
    return withAttentionMeta({
      id: "malformed-unknown",
      what: "Malformed approval record",
      why: "Record missing or unreadable",
      whatRickWants: "unavailable",
      requestedBy: "unavailable",
      project: null,
      task: null,
      actionType: null,
      authorityClass: null,
      risk: "unavailable",
      willHappen: "unavailable",
      willNotHappen: "No decision can be recorded from a malformed card",
      boundTo: null,
      boundTarget: null,
      costsMoney: false,
      publishes: false,
      changesSecurity: false,
      reversible: false,
      createdAt: null,
      status: "MALFORMED",
      blocker: "MALFORMED",
      stale: true,
      actionable: false,
      evidenceId: null,
      actions: { approve: false, deny: false, reviewDetails: "/approvals" },
      malformed: true,
    });
  }
  const actionType = String(a.actionType || "").trim();
  const resourceTarget = String(a.resourceTarget || "").trim();
  const requestedAction = String(a.requestedAction || "").trim();
  const malformed = !actionType || !resourceTarget || !requestedAction || !a.approvalId;
  const status = String(a.status || "UNKNOWN").toUpperCase();
  const pending = status === "PENDING" || status === "VALID";
  const actionable = !malformed && pending;
  return withAttentionMeta({
    id: a.approvalId || "malformed-bound",
    what: requestedAction || "unavailable",
    why: a.expectedEffect || actionType || "unavailable",
    whatRickWants: requestedAction || "unavailable",
    requestedBy: a.requestedBy || "unavailable",
    project: a.project || null,
    task: a.taskId || null,
    actionType: actionType || null,
    authorityClass: a.authorityClass || null,
    risk: a.changesSecurity
      ? "Security-related bound action"
      : a.costsMoney
        ? "Money-related — decision only, no auto-spend"
        : malformed
          ? "Malformed — not actionable"
          : "Bound action pending human decision",
    willHappen: actionable
      ? "Decision is recorded; execution remains separate"
      : status === "APPROVED" || status === "DENIED" || status === "CONSUMED"
        ? `Already ${status}; no further decision on this row`
        : "unavailable",
    willNotHappen: "No unrelated action; no arbitrary execute from this card",
    boundTo: actionType && resourceTarget ? `${actionType} → ${resourceTarget}` : "unavailable",
    boundTarget: resourceTarget || null,
    costsMoney: Boolean(a.costsMoney),
    publishes: Boolean(a.publishes),
    changesSecurity: Boolean(a.changesSecurity),
    reversible: Boolean(a.reversible),
    createdAt: a.requestedAt || null,
    decidedAt: a.decidedAt || null,
    decidedBy: a.decidedBy || null,
    decision: a.decision || null,
    status: malformed ? "MALFORMED" : status,
    blocker: malformed ? "MALFORMED" : null,
    stale: ["STALE", "EXPIRED", "REAPPROVAL_REQUIRED", "MALFORMED"].includes(
      malformed ? "MALFORMED" : status,
    ),
    actionable,
    evidenceId: a.approvalId || null,
    prHead: a.prHead || null,
    diffHash: a.diffHash || null,
    reviewId: a.reviewId || null,
    actions: {
      approve: actionable,
      deny: actionable,
      reviewDetails: a.approvalId ? `/approvals#${a.approvalId}` : "/approvals",
    },
    boundApproval: malformed ? null : a,
    malformed,
  });
}

/**
 * Normalize UI status tab → bound_approvals status filter.
 * REJECTED tab maps to DENIED (historical UI label).
 */
export function normalizeApprovalsStatusFilter(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return null;
  if (s === "REJECTED") return "DENIED";
  if (s === "PENDING" || s === "WAITING" || s === "WAITING_FOR_YOU") return "PENDING_VIEW";
  return s;
}

/**
 * Batch Approvals View model — one screen over existing approval sources.
 * Does not invent a second approval system. GET-only aggregation; no mutation.
 *
 * @param {{ project?: string, status?: string, authorityClass?: string, actionType?: string }} [filter]
 * @returns {{
 *   items: object[],
 *   sourceUnavailable: boolean,
 *   sourceError: string|null,
 *   pendingCount: number,
 *   emptyLabel: string,
 *   approveAllEnabled: boolean,
 * }}
 */
export function listApprovalsBatchView(filter = {}) {
  const statusKey = normalizeApprovalsStatusFilter(filter.status);
  let sourceUnavailable = false;
  let sourceError = null;
  /** @type {object[]} */
  let items = [];

  try {
    if (!statusKey || statusKey === "PENDING_VIEW") {
      items = listHumanAttentionItems();
      // Default Pending tab: keep waiting / pending / parked / actionable only
      if (!statusKey || statusKey === "PENDING_VIEW") {
        items = items.filter(
          (i) =>
            i.actions?.approve ||
            i.actions?.deny ||
            /WAIT|PENDING|PARKED|MALFORMED/i.test(String(i.status || "")),
        );
      }
    } else if (
      ["APPROVED", "DENIED", "CONSUMED", "STALE", "EXPIRED", "REAPPROVAL_REQUIRED"].includes(
        statusKey,
      )
    ) {
      try {
        if (statusKey === "STALE") {
          items = [
            ...listBoundApprovals("STALE"),
            ...listBoundApprovals("REAPPROVAL_REQUIRED"),
            ...listBoundApprovals("EXPIRED"),
          ].map(boundApprovalToViewItem);
        } else {
          items = listBoundApprovals(statusKey).map(boundApprovalToViewItem);
        }
      } catch (e) {
        sourceUnavailable = true;
        sourceError = e instanceof Error ? e.message : String(e);
        items = [];
      }
    } else {
      // Free-text status filter against live attention list
      items = listHumanAttentionItems().filter(
        (i) => String(i.status || "").toUpperCase() === statusKey,
      );
    }
  } catch (e) {
    sourceUnavailable = true;
    sourceError = e instanceof Error ? e.message : String(e);
    items = [];
  }

  // Probe bound store availability even on pending view (so UI can warn)
  if (!sourceUnavailable) {
    try {
      listBoundApprovals();
    } catch (e) {
      sourceUnavailable = true;
      sourceError = e instanceof Error ? e.message : String(e);
    }
  }

  if (filter.project) {
    items = items.filter(
      (i) => String(i.project || "").toLowerCase() === String(filter.project).toLowerCase(),
    );
  }
  if (filter.authorityClass) {
    items = items.filter(
      (i) =>
        String(i.authorityClass || "").toUpperCase() ===
        String(filter.authorityClass).toUpperCase(),
    );
  }
  if (filter.actionType) {
    items = items.filter(
      (i) =>
        String(i.actionType || i.authorityClass || "").toUpperCase() ===
        String(filter.actionType).toUpperCase(),
    );
  }

  const pendingCount = items.filter(
    (i) =>
      i.actionable ||
      i.status === "WAITING_FOR_YOU" ||
      i.status === "PENDING" ||
      i.status === "PARKED_HUMAN",
  ).length;

  return {
    items,
    sourceUnavailable,
    sourceError,
    pendingCount,
    emptyLabel: EMPTY_PENDING_APPROVALS_LABEL,
    approveAllEnabled: BATCH_APPROVALS_APPROVE_ALL_ENABLED,
    denyAllEnabled: BATCH_APPROVALS_DENY_ALL_ENABLED,
    standingAuthority: BATCH_APPROVALS_STANDING_AUTHORITY,
  };
}

/**
 * Re-read a bound approval and confirm it is still PENDING with matching bind.
 * Used before UI-driven decide to fail closed on stale rows.
 * @returns {{ ok: boolean, reason?: string, approval?: object|null }}
 */
export function recheckBoundApprovalForDecision(approvalId, expected = {}) {
  try {
    const a = getBoundApproval(approvalId);
    if (!a) return { ok: false, reason: "NOT_FOUND", approval: null };
    if (a.status !== "PENDING" && a.status !== "VALID") {
      return { ok: false, reason: `STALE_STATUS_${a.status}`, approval: a };
    }
    if (expected.expectedActionType && expected.expectedActionType !== a.actionType) {
      return { ok: false, reason: "BIND_MISMATCH_ACTION", approval: a };
    }
    if (
      expected.expectedResourceTarget &&
      expected.expectedResourceTarget !== a.resourceTarget
    ) {
      return { ok: false, reason: "BIND_MISMATCH_TARGET", approval: a };
    }
    if (expected.prHead != null && a.prHead != null && String(expected.prHead) !== String(a.prHead)) {
      return { ok: false, reason: "STALE_PR_HEAD", approval: a };
    }
    if (
      expected.diffHash != null &&
      a.diffHash != null &&
      String(expected.diffHash) !== String(a.diffHash)
    ) {
      return { ok: false, reason: "STALE_DIFF_HASH", approval: a };
    }
    return { ok: true, approval: a };
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : String(e),
      approval: null,
    };
  }
}
