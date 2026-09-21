/**
 * Stage B task management — extends durable SQLite tasks (no second authority system).
 */
import { createTask, getTask, listTasks, updateTaskStatus, TASK_STATUSES } from "./tasks.js";
import {
  getDbInternal,
  getSchemaVersion,
  withUserStateTransaction,
  CONTROL_CENTER_USER_STATE_ATOMIC_WRITE,
} from "./db.js";
import { recordActivity } from "./activity.js";
import { classifySensitivity } from "./task-command.js";

export const TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED = false;
export const TASK_STORAGE_DURABLE = true;
export { CONTROL_CENTER_USER_STATE_ATOMIC_WRITE };

export const AUTHORITY_CLASSES = [
  "OBSERVE_RESEARCH",
  "DRAFT_PREPARE",
  "ORDINARY_LOCAL_WORK",
  "REQUIRES_APPROVAL",
];

export const WORKFLOW_STATES = [
  "BACKLOG",
  "READY",
  "WORKING",
  "REVIEW",
  "WAITING_FOR_YOU",
  "BLOCKED",
  "RECONCILE_REQUIRED",
  "DONE",
];

const PRIORITIES = new Set(["low", "normal", "high", "urgent"]);

function mapStatusToWorkflow(status, authorityClass) {
  if (authorityClass === "REQUIRES_APPROVAL") return "WAITING_FOR_YOU";
  switch (status) {
    case "inbox":
      return "BACKLOG";
    case "queued":
      return "READY";
    case "active":
      return "WORKING";
    case "blocked":
      return "BLOCKED";
    case "done":
      return "DONE";
    default:
      return "BACKLOG";
  }
}

function mapWorkflowToStatus(workflow) {
  switch (workflow) {
    case "BACKLOG":
      return "inbox";
    case "READY":
      return "queued";
    case "WORKING":
    case "REVIEW":
      return "active";
    case "WAITING_FOR_YOU":
      return "inbox";
    case "BLOCKED":
    case "RECONCILE_REQUIRED":
      return "blocked";
    case "DONE":
      return "done";
    default:
      return "inbox";
  }
}

/**
 * Create task via existing SQLite tasks table + Stage B columns.
 */
export function createManagedTask(input, tenantOpts = {}) {
  const title = String(input.title || "").trim();
  if (!title) throw new Error("title required");
  const description = String(input.description || "").trim();
  const notes = String(input.notes || "").trim();
  const priority = String(input.priority || "normal").toLowerCase();
  if (!PRIORITIES.has(priority)) throw new Error("invalid priority");
  let authorityClass = String(input.authorityClass || "ORDINARY_LOCAL_WORK");
  if (!AUTHORITY_CLASSES.includes(authorityClass)) {
    throw new Error("invalid authority class");
  }
  // Force approval class when text looks sensitive
  const blob = `${title}\n${description}\n${notes}`;
  const sens = classifySensitivity(blob);
  if (sens.sensitivity === "sensitive") {
    authorityClass = "REQUIRES_APPROVAL";
  }

  let status = "inbox";
  let workflow = "BACKLOG";
  if (authorityClass === "REQUIRES_APPROVAL") {
    status = "inbox";
    workflow = "WAITING_FOR_YOU";
  } else if (input.ready === true || input.workflow === "READY") {
    status = "queued";
    workflow = "READY";
  } else if (WORKFLOW_STATES.includes(input.workflow)) {
    workflow = input.workflow;
    status = mapWorkflowToStatus(workflow);
  }

  const full = withUserStateTransaction(() => {
    const task = createTask({
      title,
      notes: [description, notes].filter(Boolean).join("\n\n") || notes,
      projectId: input.projectId || null,
      status,
      tenantContext: tenantOpts.tenantContext,
      allowLegacyUnbound: tenantOpts.allowLegacyUnbound,
    });

    if (getSchemaVersion() >= 4) {
      getDbInternal()
        .prepare(
          `UPDATE tasks SET description=?, priority=?, when_text=?, goal_id=?,
           authority_class=?, workflow_state=?, updated_at=? WHERE id=?`,
        )
        .run(
          description || null,
          priority,
          input.whenText ? String(input.whenText).slice(0, 120) : null,
          input.goalId || null,
          authorityClass,
          workflow,
          new Date().toISOString(),
          task.id,
        );
    }
    return getManagedTask(task.id);
  });
  recordActivity({
    kind: "task_created",
    summary: `Task created: ${title} (${workflow})`,
    detail: { taskId: full.id, authorityClass, workflow },
  });
  return full;
}

export function getManagedTask(id) {
  const t = getTask(id);
  if (!t) return null;
  return enrichTask(t);
}

export function listManagedTasks(filter = {}) {
  const rows = filter.status ? listTasks(filter.status) : listTasks();
  return rows.map(enrichTask).filter((t) => {
    if (filter.workflow && t.workflowState !== filter.workflow) return false;
    return true;
  });
}

function enrichTask(t) {
  const authorityClass = t.authority_class || "ORDINARY_LOCAL_WORK";
  const workflowState =
    t.workflow_state || mapStatusToWorkflow(t.status, authorityClass);
  return {
    id: t.id,
    title: t.title,
    description: t.description || "",
    notes: t.notes || "",
    projectId: t.project_id,
    priority: t.priority || "normal",
    whenText: t.when_text || "",
    goalId: t.goal_id || null,
    authorityClass,
    workflowState,
    status: t.status,
    owner: "michael",
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    currentAction: workflowState,
    associatedPr: null,
    openAiReviewStatus: "—",
    testStatus: "—",
    mergeStatus: "—",
    postmergeStatus: "—",
    approvalRequired: authorityClass === "REQUIRES_APPROVAL" || workflowState === "WAITING_FOR_YOU",
    blocker: null,
    finalResult: t.status === "done" ? "DONE" : null,
  };
}

export function setTaskWorkflow(id, workflow, tenantUpdateFn) {
  if (!WORKFLOW_STATES.includes(workflow)) throw new Error("invalid workflow");
  const status = mapWorkflowToStatus(workflow);
  if (tenantUpdateFn) {
    tenantUpdateFn(id, status);
  } else {
    updateTaskStatus(id, status);
  }
  if (getSchemaVersion() >= 4) {
    getDbInternal()
      .prepare(
        "UPDATE tasks SET workflow_state=?, updated_at=? WHERE id=?",
      )
      .run(workflow, new Date().toISOString(), id);
  }
  recordActivity({
    kind: "task_state",
    summary: `Task ${id} → ${workflow}`,
  });
  return getManagedTask(id);
}

export { TASK_STATUSES };
