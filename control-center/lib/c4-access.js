/**
 * TI-C4 Control Center access helpers (ESM).
 * Tenant-scoped get/list/update. Raw getDb sealed for request paths.
 */
import { getDbInternal, getSchemaVersion, useTenantBindingWrites } from "./db.js";
import { resolveCcWriteBinding } from "./c2b-binding.js";

function normalizeTenantId(tenantId) {
  if (tenantId == null || tenantId === "") return null;
  return String(tenantId).toLowerCase();
}

/**
 * Assert C4 row access: BOUND requires matching tenant_id;
 * LEGACY_UNBOUND special sees only null tenant_id rows.
 */
export function assertRowTenantAccess(row, opts = {}) {
  if (!row) return { ok: false, code: "NOT_FOUND", detail: "row missing" };
  const want = normalizeTenantId(opts.tenantId);
  const rowTid = normalizeTenantId(row.tenant_id);
  if (opts.binding === "LEGACY_UNBOUND" || want == null) {
    if (rowTid != null) {
      return {
        ok: false,
        code: "CROSS_TENANT_DENIED",
        detail: "legacy/special cannot read BOUND row",
      };
    }
    return { ok: true };
  }
  if (rowTid == null || rowTid !== want) {
    return {
      ok: false,
      code: "RESOURCE_TENANT_MISMATCH",
      detail: `row tenant ${rowTid} != ${want}`,
    };
  }
  return { ok: true };
}

export function getTaskForTenant(id, opts = {}) {
  const row = getDbInternal().prepare("SELECT * FROM tasks WHERE id = ?").get(id);
  if (!row) return null;
  if ((!useTenantBindingWrites())) return row;
  const check = assertRowTenantAccess(row, opts);
  if (!check.ok) return null;
  return row;
}

export function listTasksForTenant(opts = {}) {
  const d = getDbInternal();
  if ((!useTenantBindingWrites())) {
    if (opts.status) {
      return d
        .prepare(
          "SELECT * FROM tasks WHERE status = ? ORDER BY queue_position ASC, created_at DESC",
        )
        .all(opts.status);
    }
    return d.prepare("SELECT * FROM tasks ORDER BY created_at DESC").all();
  }
  const want = normalizeTenantId(opts.tenantId);
  if (opts.binding === "LEGACY_UNBOUND" || want == null) {
    if (opts.status) {
      return d
        .prepare(
          "SELECT * FROM tasks WHERE status = ? AND tenant_id IS NULL ORDER BY queue_position ASC, created_at DESC",
        )
        .all(opts.status);
    }
    return d
      .prepare(
        "SELECT * FROM tasks WHERE tenant_id IS NULL ORDER BY created_at DESC",
      )
      .all();
  }
  if (opts.status) {
    return d
      .prepare(
        "SELECT * FROM tasks WHERE status = ? AND lower(tenant_id) = ? ORDER BY queue_position ASC, created_at DESC",
      )
      .all(opts.status, want);
  }
  return d
    .prepare(
      "SELECT * FROM tasks WHERE lower(tenant_id) = ? ORDER BY created_at DESC",
    )
    .all(want);
}

export function updateTaskStatusForTenant(id, status, opts = {}) {
  const existing = getTaskForTenant(id, opts);
  if (!existing) return null;
  const now = new Date().toISOString();
  let pos = existing.queue_position;
  if (status === "queued" && pos == null) {
    pos =
      getDbInternal()
        .prepare("SELECT COALESCE(MAX(queue_position), 0) AS m FROM tasks")
        .get().m + 1;
  }
  if (useTenantBindingWrites() && opts.tenantId) {
    const want = normalizeTenantId(opts.tenantId);
    const r = getDbInternal()
      .prepare(
        "UPDATE tasks SET status = ?, queue_position = ?, updated_at = ? WHERE id = ? AND lower(tenant_id) = ?",
      )
      .run(status, pos, now, id, want);
    if (r.changes === 0) return null;
  } else {
    getDbInternal()
      .prepare(
        "UPDATE tasks SET status = ?, queue_position = ?, updated_at = ? WHERE id = ?",
      )
      .run(status, pos, now, id);
  }
  return getTaskForTenant(id, opts);
}

export function getSessionForTenant(sid, opts = {}) {
  const row = getDbInternal()
    .prepare("SELECT * FROM sessions WHERE sid = ?")
    .get(sid);
  if (!row) return null;
  if ((!useTenantBindingWrites())) return row;
  const check = assertRowTenantAccess(row, opts);
  if (!check.ok) return null;
  return row;
}

export function listSessionsForTenant(opts = {}) {
  const d = getDbInternal();
  if ((!useTenantBindingWrites())) {
    return d.prepare("SELECT * FROM sessions ORDER BY created_at DESC").all();
  }
  const want = normalizeTenantId(opts.tenantId);
  if (opts.binding === "LEGACY_UNBOUND" || want == null) {
    return d
      .prepare(
        "SELECT * FROM sessions WHERE tenant_id IS NULL ORDER BY created_at DESC",
      )
      .all();
  }
  return d
    .prepare(
      "SELECT * FROM sessions WHERE lower(tenant_id) = ? ORDER BY created_at DESC",
    )
    .all(want);
}

export function listAuditForTenant(opts = {}) {
  const d = getDbInternal();
  const limit = opts.limit ?? 100;
  if ((!useTenantBindingWrites())) {
    return d
      .prepare(
        "SELECT id, at, actor, action, target, detail, ip FROM audit_events ORDER BY id DESC LIMIT ?",
      )
      .all(limit);
  }
  const want = normalizeTenantId(opts.tenantId);
  if (opts.binding === "LEGACY_UNBOUND" || want == null) {
    return d
      .prepare(
        "SELECT id, at, actor, action, target, detail, ip, tenant_id, tenant_binding_status FROM audit_events WHERE tenant_id IS NULL ORDER BY id DESC LIMIT ?",
      )
      .all(limit);
  }
  return d
    .prepare(
      "SELECT id, at, actor, action, target, detail, ip, tenant_id, tenant_binding_status FROM audit_events WHERE lower(tenant_id) = ? ORDER BY id DESC LIMIT ?",
    )
    .all(want, limit);
}

export function getReceiptForTenant(id, opts = {}) {
  const row = getDbInternal()
    .prepare("SELECT * FROM receipts WHERE id = ?")
    .get(id);
  if (!row) return null;
  if ((!useTenantBindingWrites())) return row;
  const check = assertRowTenantAccess(row, opts);
  if (!check.ok) return null;
  return row;
}

export function listReceiptsForTenant(opts = {}) {
  const d = getDbInternal();
  if ((!useTenantBindingWrites())) {
    return d.prepare("SELECT * FROM receipts ORDER BY at DESC").all();
  }
  const want = normalizeTenantId(opts.tenantId);
  if (opts.binding === "LEGACY_UNBOUND" || want == null) {
    return d
      .prepare(
        "SELECT * FROM receipts WHERE tenant_id IS NULL ORDER BY at DESC",
      )
      .all();
  }
  return d
    .prepare(
      "SELECT * FROM receipts WHERE lower(tenant_id) = ? ORDER BY at DESC",
    )
    .all(want);
}

export function isApprovalConsumedForTenant(token, opts = {}) {
  const d = getDbInternal();
  if ((!useTenantBindingWrites())) {
    return !!d
      .prepare("SELECT 1 FROM approval_consumptions WHERE token = ?")
      .get(token);
  }
  const want = normalizeTenantId(opts.tenantId);
  void want;
  // Token may be namespaced tenant/{id}::raw
  const row = d
    .prepare("SELECT * FROM approval_consumptions WHERE token = ?")
    .get(token);
  if (!row) return false;
  const check = assertRowTenantAccess(row, opts);
  return check.ok;
}

export function getProjectForTenant(id, opts = {}) {
  const row = getDbInternal()
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(id);
  if (!row) return null;
  if ((!useTenantBindingWrites())) return row;
  const check = assertRowTenantAccess(row, opts);
  if (!check.ok) return null;
  return row;
}

export function listProjectsForTenant(opts = {}) {
  const d = getDbInternal();
  if ((!useTenantBindingWrites())) {
    return d.prepare("SELECT * FROM projects ORDER BY created_at DESC").all();
  }
  const want = normalizeTenantId(opts.tenantId);
  if (opts.binding === "LEGACY_UNBOUND" || want == null) {
    return d
      .prepare(
        "SELECT * FROM projects WHERE tenant_id IS NULL ORDER BY created_at DESC",
      )
      .all();
  }
  return d
    .prepare(
      "SELECT * FROM projects WHERE lower(tenant_id) = ? ORDER BY created_at DESC",
    )
    .all(want);
}

function hydrateTaskCommand(row) {
  if (!row) return null;
  return {
    ...row,
    plan: JSON.parse(row.plan_json || "[]"),
    assignedAgents: JSON.parse(row.assigned_agents_json || "[]"),
    childWorkers: JSON.parse(row.child_workers_json || "[]"),
    artifacts: JSON.parse(row.artifacts_json || "[]"),
    receipts: JSON.parse(row.receipts_json || "[]"),
    warnings: JSON.parse(row.warnings_json || "[]"),
    humanAttentionRequired: Boolean(row.human_attention_required),
  };
}

export function getTaskCommandForTenant(id, opts = {}) {
  const row = getDbInternal()
    .prepare("SELECT * FROM task_commands WHERE id = ?")
    .get(id);
  if (!row) return null;
  if ((!useTenantBindingWrites())) return hydrateTaskCommand(row);
  const check = assertRowTenantAccess(row, opts);
  if (!check.ok) return null;
  return hydrateTaskCommand(row);
}

export function listTaskCommandsForTenant(opts = {}) {
  const d = getDbInternal();
  let rows;
  if ((!useTenantBindingWrites())) {
    rows = d
      .prepare("SELECT * FROM task_commands ORDER BY created_at DESC")
      .all();
  } else {
    const want = normalizeTenantId(opts.tenantId);
    if (opts.binding === "LEGACY_UNBOUND" || want == null) {
      rows = d
        .prepare(
          "SELECT * FROM task_commands WHERE tenant_id IS NULL ORDER BY created_at DESC",
        )
        .all();
    } else {
      rows = d
        .prepare(
          "SELECT * FROM task_commands WHERE lower(tenant_id) = ? ORDER BY created_at DESC",
        )
        .all(want);
    }
  }
  return rows.map(hydrateTaskCommand);
}

/**
 * Gate: return command only if tenant may see it. Caller then advances via
 * advanceTaskCommand(id) — never advance without this gate first.
 */
export function requireTaskCommandForTenant(id, opts = {}) {
  return getTaskCommandForTenant(id, opts);
}

export function revokeSessionForTenant(sid, opts = {}) {
  const row = getSessionForTenant(sid, opts);
  if (!row) return false;
  getDbInternal()
    .prepare(
      "UPDATE sessions SET revoked_at = ? WHERE sid = ? AND revoked_at IS NULL",
    )
    .run(new Date().toISOString(), sid);
  return true;
}

/**
 * Under BOUND: revoke only same-tenant sessions.
 * Under LEGACY_UNBOUND: revoke only null-tenant sessions.
 */
export function revokeAllSessionsForTenant(opts = {}) {
  const d = getDbInternal();
  const now = new Date().toISOString();
  if ((!useTenantBindingWrites())) {
    d.prepare("UPDATE sessions SET revoked_at = ? WHERE revoked_at IS NULL").run(
      now,
    );
    return { revokedScope: "ALL_PRE_V3" };
  }
  const want = normalizeTenantId(opts.tenantId);
  if (opts.binding === "LEGACY_UNBOUND" || want == null) {
    d.prepare(
      "UPDATE sessions SET revoked_at = ? WHERE revoked_at IS NULL AND tenant_id IS NULL",
    ).run(now);
    return { revokedScope: "LEGACY_UNBOUND_ONLY" };
  }
  d.prepare(
    "UPDATE sessions SET revoked_at = ? WHERE revoked_at IS NULL AND lower(tenant_id) = ?",
  ).run(now, want);
  return { revokedScope: "TENANT_ONLY", tenantId: want };
}

export function listReceiptsForTenantFiltered(opts = {}) {
  const limit = opts.limit ?? 100;
  const stageId = opts.stageId || null;
  let rows = listReceiptsForTenant({ ...opts });
  if (stageId) {
    rows = rows.filter(
      (r) =>
        String(r.target || "").includes(stageId) ||
        String(r.detail || "").includes(stageId),
    );
  }
  return rows.slice(0, limit);
}

/** Resolve tenant opts from sealed context for CC helpers. */
export function tenantOptsFromContext(tenantContext, allowLegacyUnbound) {
  if (tenantContext != null && tenantContext.tenantId) {
    return {
      tenantId: String(tenantContext.tenantId).toLowerCase(),
      binding: "BOUND",
      tenantContext,
    };
  }
  if (allowLegacyUnbound === true || tenantContext == null) {
    return {
      tenantId: null,
      binding: "LEGACY_UNBOUND",
      tenantContext: null,
    };
  }
  throw new Error("TI_C4_TENANT_CONTEXT_REQUIRED");
}

export { resolveCcWriteBinding };
