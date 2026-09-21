/**
 * Approvals / human-attention aggregation (Stage B).
 * Approve/deny only via existing approveBound path — no arbitrary execution.
 */
import { loadPendingApprovalFile } from "./approvals.js";
import { loadDevelopmentSnapshot, loadNightShiftObservability } from "./dev-state.js";
import { listManagedTasks } from "./task-mgmt.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";

export const GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = false;
export const APPROVAL_EQUALS_AUTHORITY_FOR_UNRELATED_ACTIONS = false;

/**
 * @returns {Array<object>}
 */
export function listHumanAttentionItems() {
  const items = [];
  const snap = loadDevelopmentSnapshot();
  const ns = loadNightShiftObservability();
  const pending = loadPendingApprovalFile();

  items.push({
    id: "ns-merge-capability",
    what: "Night Shift autonomous merge capability",
    why: "Origin hosted-agent token lacks PR merge scope",
    requestedBy: "Night Shift / Day Shift audit",
    project: "night-shift",
    task: null,
    authorityClass: "CREDENTIAL_PERMISSION",
    risk: "Unattended multi-MU Night Shift blocked until merge scope granted",
    willHappen: "After Michael grants Cloud Agent merge scope, ordinary PRs may auto-merge under existing gates",
    willNotHappen: "No silent spend, BOG open, Decision D, Multi-Agent, or secret paste",
    createdAt: null,
    status: "PARKED_HUMAN",
    blocker: "ORIGIN_TOKEN_SCOPE",
    actions: { approve: false, deny: false, reviewDetails: "/night-shift" },
  });

  if (pending) {
    items.push({
      id: `pending-${pending.approvalId || pending.stageId || "file"}`,
      what: pending.what || pending.action || "Bound APPROVE pending",
      why: pending.why || pending.detail || "Pending approval file present",
      requestedBy: pending.actor || "controller",
      project: pending.stageId || null,
      task: pending.taskId || null,
      authorityClass: "BOUND_APPROVE",
      risk: "Consumes single-use bound approval only",
      willHappen: "Existing approveBound path records consumption for this exact bound action",
      willNotHappen: "No unrelated tool execution; Approval ≠ authority for other actions",
      createdAt: pending.createdAt || pending.at || null,
      status: "WAITING_FOR_YOU",
      blocker: null,
      actions: { approve: true, deny: false, reviewDetails: "/approvals" },
      raw: pending,
    });
  }

  if (snap.humanAttentionRequired) {
    items.push({
      id: "controller-attention",
      what: "Controller requires human attention",
      why:
        snap.controller?.interruption?.detail ||
        snap.escalation?.why ||
        `phase ${snap.controller?.phase || "unknown"}`,
      requestedBy: "autonomous-controller",
      project: snap.currentStageId,
      task: snap.controller?.activeRunId || null,
      authorityClass: "HUMAN_GATE",
      risk: "Work paused until Michael decides",
      willHappen: "Review Live Ops / Approvals and decide next step",
      willNotHappen: `BOG stays ${BUSINESS_OPERATIONS_GATE_STATE}; Decision D not authorized`,
      createdAt: snap.controller?.updatedAt || null,
      status: "WAITING_FOR_YOU",
      blocker: snap.controller?.interruption?.kind || "HUMAN_REQUIRED",
      actions: { approve: false, deny: false, reviewDetails: "/ops" },
    });
  }

  try {
    for (const t of listManagedTasks({})) {
      if (t.workflowState === "WAITING_FOR_YOU" || t.approvalRequired) {
        items.push({
          id: `task-${t.id}`,
          what: t.title,
          why: `Task authority class ${t.authorityClass}`,
          requestedBy: "task-management",
          project: t.projectId,
          task: t.id,
          authorityClass: t.authorityClass,
          risk: "Sensitive/ordinary work gated for human",
          willHappen: "Michael reviews and advances workflow when appropriate",
          willNotHappen: "No spend/publish/deploy from this card alone",
          createdAt: t.createdAt,
          status: t.workflowState,
          blocker: t.blocker,
          actions: { approve: false, deny: false, reviewDetails: `/tasks#${t.id}` },
        });
      }
    }
  } catch {
    /* DB not open / schema missing in caller process — non-task items still surface */
  }

  return items;
}

export function countWaitingApprovals() {
  return listHumanAttentionItems().filter(
    (i) =>
      i.status === "WAITING_FOR_YOU" ||
      i.status === "PARKED_HUMAN" ||
      i.actions?.approve,
  ).length;
}
