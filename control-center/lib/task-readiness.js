/**
 * Stage D task execution readiness — readiness ≠ authority.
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
  const stale = bound.filter(
    (a) => a.status === "STALE" || a.status === "REAPPROVAL_REQUIRED" || a.status === "EXPIRED",
  );

  let readiness = "READY";
  if (task.workflowState === "DONE" || task.workflowState === "CANCELLED") {
    readiness = "COMPLETE";
  } else if (task.workflowState === "RECONCILE_REQUIRED") {
    readiness = "RECONCILE_REQUIRED";
  } else if (task.workflowState === "BLOCKED" || blockers.length) {
    readiness = task.workflowState === "WAITING_FOR_YOU" ? "WAITING_FOR_APPROVAL" : "BLOCKED";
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
  if (readiness === "WAITING_FOR_APPROVAL") nextStep = "Michael reviews bound approval";
  else if (readiness === "BLOCKED") nextStep = "Clear blocker or mark reconcile";
  else if (readiness === "RECONCILE_REQUIRED") nextStep = "Reconcile before continuing";
  else if (readiness === "COMPLETE") nextStep = "No further execution";
  else if (readiness === "NOT_EXECUTABLE") nextStep = "Move to READY when authorized";

  return {
    taskId,
    readiness,
    taskStatus: task.workflowState,
    authorityClass: task.authorityClass,
    requiredApprovals:
      task.authorityClass === "REQUIRES_APPROVAL"
        ? ["Bound approval for sensitive work"]
        : [],
    currentApprovals: bound.map((a) => ({
      approvalId: a.approvalId,
      status: a.status,
      actionType: a.actionType,
    })),
    preparedPackets: packets.map((p) => ({
      actionId: p.actionId,
      status: p.status,
      actionType: p.actionType,
    })),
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
