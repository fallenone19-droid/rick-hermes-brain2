import { getDbInternal, getSchemaVersion, assertWritableBindingPair, useTenantBindingWrites } from "./db.js";
import { newId } from "./security.js";
import {
  resolveCcWriteBinding,
  defaultLegacyCcBinding,
} from "./c2b-binding.js";

export const TASK_STATUSES = ["inbox", "queued", "active", "done", "blocked"];

/**
 * NEW task write. Pass sealed tenantContext for BOUND; omit for LEGACY_UNBOUND.
 * Never invents tenant "rick". Does not rewrite historical rows.
 */
export function createTask({
  title,
  notes = "",
  projectId = null,
  status = "inbox",
  tenantContext = undefined,
  allowLegacyUnbound = undefined,
}) {
  const trimmed = String(title || "").trim();
  if (!trimmed) throw new Error("title required");
  const st = TASK_STATUSES.includes(status) ? status : "inbox";
  const id = newId("cc_task");
  const now = new Date().toISOString();

  const pair =
    useTenantBindingWrites()
      ? resolveCcWriteBinding({
          surface: "tasks",
          context: tenantContext,
          allowLegacyUnbound:
            allowLegacyUnbound === true ||
            (tenantContext == null && allowLegacyUnbound !== false),
          failClosedIfMissing: tenantContext == null && allowLegacyUnbound === false,
        })
      : { tenant_id: null, tenant_binding_status: "LEGACY_UNBOUND" };

  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
  }

  const maxPos = getDbInternal()
    .prepare("SELECT COALESCE(MAX(queue_position), 0) AS m FROM tasks")
    .get().m;

  if (useTenantBindingWrites()) {
    getDbInternal()
      .prepare(
        `INSERT INTO tasks (id, title, notes, project_id, status, queue_position, created_at, updated_at, tenant_id, tenant_binding_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        trimmed,
        notes,
        projectId || null,
        st,
        st === "queued" ? maxPos + 1 : null,
        now,
        now,
        pair.tenant_id,
        pair.tenant_binding_status,
      );
  } else {
    getDbInternal()
      .prepare(
        `INSERT INTO tasks (id, title, notes, project_id, status, queue_position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        trimmed,
        notes,
        projectId || null,
        st,
        st === "queued" ? maxPos + 1 : null,
        now,
        now,
      );
  }
  return getTask(id);
}

export function getTask(id) {
  return getDbInternal().prepare("SELECT * FROM tasks WHERE id = ?").get(id) || null;
}

export function listTasks(status) {
  if (status) {
    return getDbInternal()
      .prepare(
        "SELECT * FROM tasks WHERE status = ? ORDER BY queue_position ASC, created_at DESC",
      )
      .all(status);
  }
  return getDbInternal()
    .prepare("SELECT * FROM tasks ORDER BY created_at DESC")
    .all();
}

export function updateTaskStatus(id, status) {
  if (!TASK_STATUSES.includes(status)) throw new Error("invalid status");
  const existing = getTask(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  let pos = existing.queue_position;
  if (status === "queued" && pos == null) {
    pos =
      getDbInternal().prepare("SELECT COALESCE(MAX(queue_position), 0) AS m FROM tasks").get()
        .m + 1;
  }
  // C2B: do not rewrite historical tenant_id on status updates
  getDbInternal()
    .prepare(
      "UPDATE tasks SET status = ?, queue_position = ?, updated_at = ? WHERE id = ?",
    )
    .run(status, pos, now, id);
  return getTask(id);
}

export function createProject({
  name,
  notes = "",
  tenantContext = undefined,
  allowLegacyUnbound = undefined,
}) {
  const trimmed = String(name || "").trim();
  if (!trimmed) throw new Error("name required");
  const id = newId("cc_proj");
  const now = new Date().toISOString();
  const pair =
    useTenantBindingWrites()
      ? resolveCcWriteBinding({
          surface: "tasks",
          context: tenantContext,
          allowLegacyUnbound:
            allowLegacyUnbound === true ||
            (tenantContext == null && allowLegacyUnbound !== false),
        })
      : defaultLegacyCcBinding("tasks");

  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
    getDbInternal()
      .prepare(
        "INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(id, trimmed, notes, now, pair.tenant_id, pair.tenant_binding_status);
  } else {
    getDbInternal()
      .prepare("INSERT INTO projects (id, name, notes, created_at) VALUES (?, ?, ?, ?)")
      .run(id, trimmed, notes, now);
  }
  return getDbInternal().prepare("SELECT * FROM projects WHERE id = ?").get(id);
}

export function listProjects() {
  return getDbInternal().prepare("SELECT * FROM projects ORDER BY created_at DESC").all();
}
