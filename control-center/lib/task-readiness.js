/**
 * Stage D/E task execution readiness — readiness ≠ authority.
 * Stage E: NEXT_ALLOWED_ACTION + packet linkage.
 */
import { getManagedTask, listTaskTransitions } from "./task-mgmt.js";
import { listBoundApprovals } from "./bound-approvals.js";
import { listPreparedActions } from "./prepared-actions.js";

export const TASK_READINESS_GRANTS_AUTHORITY = false;

const READINESS = new Set([
  "READY",
  "WAITING_FOR_APPROVAL",
  "BLOCKED",
  "RECONCILE_REQUIRED",
  "NOT_EXECUTABLE",
  "COMPLETE",
]);

/**
 * @param {string} taskId
 */
export function getTaskExecutionReadiness(taskId) {
  const task = getManagedTask(taskId);
  if (!task) {
    return {
      taskId,
      readiness: "NOT_EXECUTABLE",
      taskStatus: null,
      authorityClass: null,
      requiredApprovals: [],
      currentApprovals: [],
      blockers: ["task not found"],
      preconditions: [],
      prReview: null,
      nextStep: "Create or locate the task",
      NEXT_ALLOWED_ACTION: "CREATE_OR_LOCATE",
      grantsAuthority: false,
    };
  }

  let bound = [];
  try {
    bound = listBoundApprovals().filter(
      (a) => a.taskId === taskId || a.resourceTarget === `task:${taskId}`,
    );
  } catch {
    bound = [];
  }

  let packets = [];
  try {
    packets = listPreparedActions().filter((p) => p.taskId === taskId);
  } catch {
    packets = [];
  }

  const blockers = [];
  if (task.workflowState === "BLOCKED") blockers.push("Task is BLOCKED");
  if (task.workflowState === "RECONCILE_REQUIRED") blockers.push("Reconcile required");
  if (task.workflowState === "WAITING_FOR_YOU") blockers.push("Waiting for Michael");
  if (task.blocker) blockers.push(String(task.blocker));

  const pendingApprovals = bound.filter((a) => a.status === "PENDING");
  const approved = bound.filter((a) => a.status === "APPROVED");

  let readiness = "READY";
  if (task.workflowState === "DONE" || task.workflowState === "CANCELLED") {
    readiness = "COMPLETE";
  } else if (task.workflowState === "RECONCILE_REQUIRED") {
    readiness = "RECONCILE_REQUIRED";
  } else if (task.workflowState === "BLOCKED" || blockers.length) {
    readiness =
      task.workflowState === "WAITING_FOR_YOU" ? "WAITING_FOR_APPROVAL" : "BLOCKED";
  } else if (task.authorityClass === "REQUIRES_APPROVAL" && pendingApprovals.length) {
    readiness = "WAITING_FOR_APPROVAL";
  } else if (task.authorityClass === "REQUIRES_APPROVAL" && approved.length === 0) {
    readiness = "WAITING_FOR_APPROVAL";
  } else if (task.workflowState === "BACKLOG") {
    readiness = "NOT_EXECUTABLE";
  } else if (["READY", "WORKING", "REVIEW"].includes(task.workflowState)) {
    readiness = "READY";
  }

  if (!READINESS.has(readiness)) readiness = "NOT_EXECUTABLE";

  let nextStep = "Continue ordinary allowed work";
  /** @type {string} */
  let NEXT_ALLOWED_ACTION = "CONTINUE_ORDINARY_WORK";
  if (task.workflowState === "WAITING_FOR_YOU" || readiness === "WAITING_FOR_APPROVAL") {
    nextStep = "Michael reviews bound approval";
    NEXT_ALLOWED_ACTION = "WAITING_FOR_MICHAEL";
  } else if (readiness === "BLOCKED") {
    nextStep = "Clear blocker or mark reconcile";
    NEXT_ALLOWED_ACTION = "CLEAR_BLOCKER";
  } else if (readiness === "RECONCILE_REQUIRED") {
    nextStep = "Reconcile before continuing";
    NEXT_ALLOWED_ACTION = "RECONCILE";
  } else if (readiness === "COMPLETE") {
    nextStep = "No further execution";
    NEXT_ALLOWED_ACTION = "NONE";
  } else if (readiness === "NOT_EXECUTABLE") {
    nextStep = "Move to READY when authorized";
    NEXT_ALLOWED_ACTION = "MOVE_TO_READY";
  } else if (task.workflowState === "BACKLOG" || task.workflowState === "IDEA") {
    NEXT_ALLOWED_ACTION = "MOVE_TO_READY";
  } else if (task.workflowState === "READY") {
    NEXT_ALLOWED_ACTION = "START_WORKING";
  } else if (task.workflowState === "WORKING") {
    NEXT_ALLOWED_ACTION = "SUBMIT_FOR_REVIEW";
  } else if (task.workflowState === "REVIEW") {
    NEXT_ALLOWED_ACTION = "MARK_DONE_OR_REWORK";
  }

  const packetLinkage = packets.map((p) => ({
    actionId: p.actionId,
    status: p.status,
    actionType: p.actionType,
    boundApprovalIds: p.boundApprovalIds || (p.approvalId ? [p.approvalId] : []),
  }));

  return {
    taskId,
    readiness,
    taskStatus: task.workflowState,
    authorityClass: task.authorityClass,
    requiredApprovals:
      task.authorityClass === "REQUIRES_APPROVAL"
        ? ["bound approval for sensitive work"]
        : [],
    currentApprovals: bound.map((a) => ({
      approvalId: a.approvalId,
      status: a.status,
      actionType: a.actionType,
    })),
    preparedPackets: packetLinkage,
    TASK_ACTION_APPROVAL_LINK: {
      task: taskId,
      preparedActions: packetLinkage.map((p) => p.actionId),
      approvals: bound.map((a) => a.approvalId),
    },
    blockers,
    preconditions: [
      `workflow=${task.workflowState}`,
      `authority=${task.authorityClass}`,
      TASK_READINESS_GRANTS_AUTHORITY === false
        ? "readiness does not grant authority"
        : "LEAK",
    ],
    prReview: {
      prNumber: task.prNumber || "—",
      prState: task.prState || "—",
      reviewStatus: task.reviewStatus || "—",
      reviewId: task.reviewId || "—",
    },
    nextStep,
    NEXT_ALLOWED_ACTION,
    grantsAuthority: false,
    recentTransitions: (() => {
      try {
        return listTaskTransitions(taskId).slice(0, 5);
      } catch {
        return [];
      }
    })(),
  };
}
