/**
 * Approvals / human-attention aggregation (Stage B + C bound approvals).
 * Approve/deny recording ≠ arbitrary execution.
 */
import { loadPendingApprovalFile } from "./approvals.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { listManagedTasks } from "./task-mgmt.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import {
  listBoundApprovals,
  APPROVAL_BIND_REQUIRED,
  APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION,
  APPROVAL_DECISION_AND_EXECUTION_SEPARATED,
} from "./bound-approvals.js";

export const GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = false;
export const APPROVAL_EQUALS_AUTHORITY_FOR_UNRELATED_ACTIONS = false;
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
      items.push(
        withAttentionMeta({
        id: a.approvalId,
        what: a.requestedAction,
        why: a.expectedEffect || a.actionType,
        whatRickWants: a.requestedAction,
        requestedBy: a.requestedBy,
        project: a.project,
        task: a.taskId,
        actionType: a.actionType,
        authorityClass: a.authorityClass,
        risk: a.changesSecurity
          ? "Security-related bound action"
          : a.costsMoney
            ? "Money-related — decision only, no auto-spend"
            : "Bound action pending human decision",
        willHappen: "Decision is recorded; execution remains separate",
        willNotHappen: "No unrelated action; no arbitrary execute from this card",
        boundTo: `${a.actionType} → ${a.resourceTarget}`,
        boundTarget: a.resourceTarget,
        costsMoney: a.costsMoney,
        publishes: a.publishes,
        changesSecurity: a.changesSecurity,
        reversible: a.reversible,
        createdAt: a.requestedAt,
        status: a.status,
        blocker: null,
        stale: ["STALE", "EXPIRED", "REAPPROVAL_REQUIRED"].includes(a.status),
        actions: {
          approve: true,
          deny: true,
          reviewDetails: `/approvals#${a.approvalId}`,
        },
        boundApproval: a,
      }),
      );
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
