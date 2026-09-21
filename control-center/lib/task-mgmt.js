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
import { newId } from "./security.js";

export const TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED = false;
export const TASK_STORAGE_DURABLE = true;
export const TASK_STATUS_CHANGE_GRANTS_AUTHORITY = false;
export const TASK_TRANSITION_AUDIT_TRAIL = true;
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
  "CANCELLED",
];

/** Allowed transitions: from → Set(to). Server-enforced. */
export const ALLOWED_TRANSITIONS = {
  BACKLOG: new Set(["READY", "WAITING_FOR_YOU", "CANCELLED", "BLOCKED"]),
  READY: new Set(["WORKING", "BACKLOG", "WAITING_FOR_YOU", "BLOCKED", "CANCELLED"]),
  WORKING: new Set([
    "REVIEW",
    "BLOCKED",
    "WAITING_FOR_YOU",
    "READY",
    "DONE",
    "CANCELLED",
    "RECONCILE_REQUIRED",
  ]),
  REVIEW: new Set(["DONE", "WORKING", "WAITING_FOR_YOU", "BLOCKED", "RECONCILE_REQUIRED"]),
  WAITING_FOR_YOU: new Set(["READY", "BACKLOG", "BLOCKED", "CANCELLED", "WORKING"]),
  BLOCKED: new Set(["READY", "BACKLOG", "WAITING_FOR_YOU", "CANCELLED", "RECONCILE_REQUIRED"]),
  RECONCILE_REQUIRED: new Set(["WAITING_FOR_YOU", "READY", "BLOCKED", "CANCELLED"]),
  DONE: new Set(["BACKLOG", "READY"]), // reopen
  CANCELLED: new Set(["BACKLOG", "READY"]), // reopen
};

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
    case "CANCELLED":
      return "done";
    default:
      return "inbox";
  }
}

function recordTransition(taskId, oldState, newState, actor, reason) {
  if (getSchemaVersion() < 5) return null;
  const id = newId("ttr");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO task_transitions
       (transition_id, task_id, old_state, new_state, actor, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, taskId, oldState, newState, actor || "michael", reason || null, now);
  return id;
}

export function listTaskTransitions(taskId, limit = 40) {
  if (getSchemaVersion() < 5) return [];
  return getDbInternal()
    .prepare(
      "SELECT * FROM task_transitions WHERE task_id = ? ORDER BY created_at DESC LIMIT ?",
    )
    .all(taskId, limit);
}

export function assertTransitionAllowed(from, to) {
  if (!WORKFLOW_STATES.includes(to)) throw new Error("TASK TRANSITION NOT ALLOWED: invalid state");
  if (from === to) return true;
  const allowed = ALLOWED_TRANSITIONS[from];
  if (!allowed || !allowed.has(to)) {
    throw new Error(`TASK TRANSITION NOT ALLOWED: ${from} → ${to}`);
  }
  return true;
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
  let out = rows.map(enrichTask).filter((t) => {
    if (filter.workflow && t.workflowState !== filter.workflow) return false;
    if (filter.priority && t.priority !== filter.priority) return false;
    if (filter.projectId && t.projectId !== filter.projectId) return false;
    if (filter.authorityClass && t.authorityClass !== filter.authorityClass) return false;
    return true;
  });
  const sort = String(filter.sort || "updated").toLowerCase();
  const dir = filter.dir === "asc" ? 1 : -1;
  out.sort((a, b) => {
    if (sort === "priority") {
      const order = { urgent: 0, high: 1, normal: 2, low: 3 };
      // urgent first by default; dir=-1 reverses
      return (order[a.priority] - order[b.priority]) * (filter.dir === "desc" ? -1 : 1);
    }
    if (sort === "created") {
      return a.createdAt < b.createdAt ? -dir : a.createdAt > b.createdAt ? dir : 0;
    }
    if (sort === "status" || sort === "workflow") {
      return a.workflowState < b.workflowState
        ? -dir
        : a.workflowState > b.workflowState
          ? dir
          : 0;
    }
    return a.updatedAt < b.updatedAt ? -dir : a.updatedAt > b.updatedAt ? dir : 0;
  });
  return out;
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
    blocker: workflowState === "BLOCKED" ? "blocked" : null,
    finalResult:
      workflowState === "DONE" || t.status === "done"
        ? "DONE"
        : workflowState === "CANCELLED"
          ? "CANCELLED"
          : null,
    cancelledAt: t.cancelled_at || null,
    archivedAt: t.archived_at || null,
  };
}

/**
 * Controlled lifecycle transition. Status change ≠ authority.
 * @param {string} id
 * @param {string} workflow
 * @param {{ actor?: string, reason?: string, tenantUpdateFn?: Function }} [opts]
 */
export function transitionTask(id, workflow, opts = {}) {
  if (!WORKFLOW_STATES.includes(workflow)) {
    throw new Error("TASK TRANSITION NOT ALLOWED: invalid state");
  }
  const existing = getManagedTask(id);
  if (!existing) throw new Error("task not found");
  assertTransitionAllowed(existing.workflowState, workflow);

  // Waiting_for_you → READY does NOT grant spend/publish authority
  void TASK_STATUS_CHANGE_GRANTS_AUTHORITY;

  const status = mapWorkflowToStatus(workflow);
  const now = new Date().toISOString();
  withUserStateTransaction(() => {
    if (opts.tenantUpdateFn) {
      opts.tenantUpdateFn(id, status);
    } else {
      updateTaskStatus(id, status);
    }
    if (getSchemaVersion() >= 4) {
      getDbInternal()
        .prepare(
          "UPDATE tasks SET workflow_state=?, updated_at=? WHERE id=?",
        )
        .run(workflow, now, id);
    }
    if (getSchemaVersion() >= 5 && workflow === "CANCELLED") {
      getDbInternal()
        .prepare("UPDATE tasks SET cancelled_at=? WHERE id=?")
        .run(now, id);
    }
    if (TASK_TRANSITION_AUDIT_TRAIL) {
      recordTransition(
        id,
        existing.workflowState,
        workflow,
        opts.actor || "michael",
        opts.reason,
      );
    }
  });

  const kind =
    workflow === "DONE"
      ? "task_completed"
      : workflow === "CANCELLED"
        ? "task_cancelled"
        : workflow === "BLOCKED"
          ? "task_blocked"
          : workflow === "WORKING"
            ? "task_started"
            : "task_changed";
  recordActivity({
    kind,
    summary: `Task ${existing.title} → ${workflow}`,
    detail: {
      taskId: id,
      oldState: existing.workflowState,
      newState: workflow,
      authorityGranted: false,
    },
    taskId: id,
    projectId: existing.projectId,
  });
  return getManagedTask(id);
}

/** @deprecated use transitionTask — kept for callers */
export function setTaskWorkflow(id, workflow, tenantUpdateFn) {
  return transitionTask(id, workflow, { tenantUpdateFn });
}

export { TASK_STATUSES };
