/**
 * Roadmap Item #9 Slice-1 — Searchable Evidence Browser (READ-ONLY).
 *
 * Federated read adapters over existing SoT tables. No mirror table,
 * no dual-write, no FTS, no migrations, no mutation paths.
 */
import {
  getDbInternal,
  getSchemaVersion,
  useTenantBindingWrites,
} from "./db.js";
import { redactValue, looksLikeSecretKey } from "./gates.js";
import { tenantBindKeyFromOpts } from "./chat-request-lifecycle.js";

export const EVIDENCE_BROWSER_WALLS = Object.freeze({
  BUSINESS_OPERATIONS_GATE: "CLOSED",
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
  AUTHORITY_EXPANSION: "NO",
  HOURLY_UNATTENDED_POLLING: "OFF",
  LIVE_SECRET_ROTATION: "NO",
  LIVE_SPEND_EXECUTION: "NO",
  LIVE_PUBLISH_EXECUTION: "NO",
  NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY: "PARKED_HUMAN",
  ROADMAP_ITEM_4: "PARKED",
  ROADMAP_ITEM_9_STARTED: "YES",
  ROADMAP_ITEM_10_STARTED: "NO",
  ROADMAP_ITEM_11_STARTED: "NO",
  EVIDENCE_MUTATION: "NO",
  FTS: "NO",
  MIRROR_TABLE: "NO",
  EXPORT: "NO",
});

export const SOURCE_TYPES = Object.freeze([
  "audit_events",
  "activity_events",
  "wake_evaluation_results",
  "wake_intents",
  "task_transitions",
]);

export const CLASSIFICATION = Object.freeze({
  audit_events: "DURABLE_EVIDENCE",
  activity_events: "DURABLE_EVIDENCE",
  wake_evaluation_results: "DURABLE_EVIDENCE",
  wake_intents: "LIVE_PROJECTION",
  task_transitions: "DURABLE_EVIDENCE",
});

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
export const MAX_DETAIL_CHARS = 8192;

/** Fields always redacted in Evidence Browser output (even if key regex misses). */
const ALWAYS_REDACT_KEYS = new Set([
  "claim_token",
  "claim_owner_instance_id",
  "claimToken",
  "claimOwnerInstanceId",
]);

const ALLOWED_TABLES = new Set(SOURCE_TYPES);

function normalizeTenantId(tenantId) {
  if (tenantId == null || tenantId === "") return null;
  return String(tenantId).toLowerCase();
}

export function clampPageSize(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.floor(n), MAX_PAGE_SIZE);
}

export function tableExists(name) {
  if (!ALLOWED_TABLES.has(name)) return false;
  try {
    const row = getDbInternal()
      .prepare(
        `SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=?`,
      )
      .get(name);
    return Boolean(row);
  } catch {
    return false;
  }
}

export function columnExists(table, column) {
  if (!ALLOWED_TABLES.has(table)) return false;
  try {
    const cols = getDbInternal().prepare(`PRAGMA table_info(${table})`).all();
    return cols.some((c) => c.name === column);
  } catch {
    return false;
  }
}

export function listAvailableSources() {
  return SOURCE_TYPES.map((sourceType) => {
    const available = tableExists(sourceType);
    return {
      sourceType,
      classification: CLASSIFICATION[sourceType],
      available,
      reason: available ? null : "SOURCE_TABLE_UNAVAILABLE",
    };
  });
}

/**
 * Recursive evidence redaction: always-redact keys + gates.redactValue.
 */
export function redactEvidenceValue(value) {
  if (value == null) return value;
  if (typeof value === "string") return redactValue(value);
  if (Array.isArray(value)) return value.map(redactEvidenceValue);
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (ALWAYS_REDACT_KEYS.has(k) || looksLikeSecretKey(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactEvidenceValue(v);
      }
    }
    return out;
  }
  return value;
}

export function safeParseJson(raw) {
  if (raw == null) return { ok: true, value: null };
  if (typeof raw === "object") return { ok: true, value: raw };
  const s = String(raw);
  try {
    return { ok: true, value: JSON.parse(s) };
  } catch {
    return { ok: false, value: null, raw: s.slice(0, MAX_DETAIL_CHARS) };
  }
}

export function boundDetailForDisplay(value) {
  const redacted = redactEvidenceValue(value);
  let text;
  if (redacted == null) text = "";
  else if (typeof redacted === "string") text = redacted;
  else {
    try {
      text = JSON.stringify(redacted, null, 2);
    } catch {
      text = String(redacted);
    }
  }
  if (text.length > MAX_DETAIL_CHARS) {
    return {
      truncated: true,
      text: text.slice(0, MAX_DETAIL_CHARS) + "\n…[TRUNCATED]",
      value: redacted,
    };
  }
  return { truncated: false, text, value: redacted };
}

export function encodeEvidenceCursor(item) {
  return Buffer.from(
    JSON.stringify({
      t: String(item.timestamp || ""),
      s: String(item.sourceType || ""),
      i: String(item.id || ""),
    }),
    "utf8",
  ).toString("base64url");
}

export function decodeEvidenceCursor(raw) {
  if (raw == null || raw === "") return null;
  try {
    const o = JSON.parse(
      Buffer.from(String(raw), "base64url").toString("utf8"),
    );
    if (
      !o ||
      typeof o.t !== "string" ||
      typeof o.s !== "string" ||
      typeof o.i !== "string"
    ) {
      return null;
    }
    if (!SOURCE_TYPES.includes(o.s)) return null;
    return o;
  } catch {
    return null;
  }
}

/**
 * Compare sort keys: timestamp DESC, sourceType ASC, id DESC.
 * Returns negative if a should appear before b.
 */
export function compareEvidenceSort(a, b) {
  if (a.timestamp !== b.timestamp) {
    return a.timestamp < b.timestamp ? 1 : -1;
  }
  if (a.sourceType !== b.sourceType) {
    return a.sourceType < b.sourceType ? -1 : 1;
  }
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

/** True if item is strictly after cursor in list order (for next page). */
export function isAfterCursor(item, cursor) {
  if (!cursor) return true;
  return compareEvidenceSort(item, { timestamp: cursor.t, sourceType: cursor.s, id: cursor.i }) > 0;
}

function tenantScopeMode(tenantOpts = {}) {
  if (!useTenantBindingWrites()) {
    return "LEGACY_SHARED_UNSCOPED";
  }
  const want = normalizeTenantId(tenantOpts.tenantId);
  if (tenantOpts.binding === "LEGACY_UNBOUND" || want == null) {
    return "LEGACY_NULL_TENANT_ROWS";
  }
  return "TENANT_SCOPED";
}

function expectedWakeBindKey(tenantOpts = {}) {
  return tenantBindKeyFromOpts(tenantOpts);
}

/**
 * Build SQL keyset predicate for one source against a federation cursor.
 * @returns {{ sql: string, params: any[] }}
 */
export function keysetSql(sourceType, tsCol, idCol, cursor) {
  if (!cursor) return { sql: "", params: [] };
  if (sourceType < cursor.s) {
    // Same timestamp: this source sorts before cursor source → already passed at cursor.t
    return { sql: ` AND (${tsCol} < ?)`, params: [cursor.t] };
  }
  if (sourceType > cursor.s) {
    // Same timestamp: this source sorts after cursor source → include rows at cursor.t
    return {
      sql: ` AND (${tsCol} < ? OR ${tsCol} = ?)`,
      params: [cursor.t, cursor.t],
    };
  }
  // Same source
  return {
    sql: ` AND (${tsCol} < ? OR (${tsCol} = ? AND CAST(${idCol} AS TEXT) < ?))`,
    params: [cursor.t, cursor.t, String(cursor.i)],
  };
}

function baseRecord(sourceType, id, timestamp, extras = {}) {
  return {
    sourceType,
    classification: CLASSIFICATION[sourceType],
    id: String(id),
    timestamp: String(timestamp || ""),
    summary: extras.summary || "",
    kind: extras.kind ?? null,
    actor: extras.actor ?? null,
    target: extras.target ?? null,
    projectId: extras.projectId ?? null,
    taskId: extras.taskId ?? null,
    eventId: extras.eventId ?? null,
    wakeIntentId: extras.wakeIntentId ?? null,
    resourceId: extras.resourceId ?? null,
    tenantId: extras.tenantId ?? null,
    tenantBindKey: extras.tenantBindKey ?? null,
    tenantBindingStatus: extras.tenantBindingStatus ?? null,
    state: extras.state ?? null,
    provenance: extras.provenance || {},
    detail: extras.detail ?? null,
    tenantScopeMode: extras.tenantScopeMode || "LEGACY_SHARED_UNSCOPED",
    sourceUnavailable: false,
  };
}

/* -------------------- adapters -------------------- */

function listAuditEvents(filters, limit, cursor, tenantOpts) {
  if (!tableExists("audit_events")) {
    return { items: [], unavailable: true, reason: "SOURCE_TABLE_UNAVAILABLE" };
  }
  const hasTenant = columnExists("audit_events", "tenant_id");
  const scope = tenantScopeMode(tenantOpts);
  const clauses = [];
  const params = [];

  if (useTenantBindingWrites() && hasTenant) {
    const want = normalizeTenantId(tenantOpts.tenantId);
    if (tenantOpts.binding === "LEGACY_UNBOUND" || want == null) {
      clauses.push("tenant_id IS NULL");
    } else {
      clauses.push("lower(tenant_id) = ?");
      params.push(want);
    }
  }

  if (filters.since) {
    clauses.push("at >= ?");
    params.push(filters.since);
  }
  if (filters.until) {
    clauses.push("at <= ?");
    params.push(filters.until);
  }
  if (filters.action || filters.kind || filters.event_type) {
    clauses.push("action = ?");
    params.push(filters.action || filters.kind || filters.event_type);
  }
  if (filters.event_id) {
    // audit has integer id; also allow match on detail/target containing event id as exact target
    clauses.push("(CAST(id AS TEXT) = ? OR target = ?)");
    params.push(String(filters.event_id), String(filters.event_id));
  }
  if (filters.resource_id) {
    clauses.push("target = ?");
    params.push(String(filters.resource_id));
  }
  if (filters.actor) {
    clauses.push("actor = ?");
    params.push(String(filters.actor));
  }

  const ks = keysetSql("audit_events", "at", "id", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  if (ks.sql) {
    where = where ? `${where}${ks.sql}` : `WHERE 1=1${ks.sql}`;
    params.push(...ks.params);
  }

  const selectCols = hasTenant
    ? "id, at, actor, action, target, detail, ip, tenant_id, tenant_binding_status"
    : "id, at, actor, action, target, detail, ip";

  params.push(limit);
  const rows = getDbInternal()
    .prepare(
      `SELECT ${selectCols} FROM audit_events ${where} ORDER BY at DESC, id DESC LIMIT ?`,
    )
    .all(...params);

  const items = rows.map((r) =>
    baseRecord("audit_events", r.id, r.at, {
      summary: `${r.action} · ${r.actor}`,
      kind: r.action,
      actor: r.actor,
      target: r.target || null,
      eventId: null,
      tenantId: hasTenant ? r.tenant_id ?? null : null,
      tenantBindingStatus: hasTenant
        ? r.tenant_binding_status ?? null
        : null,
      tenantScopeMode: scope,
      provenance: { actor: r.actor, ip: r.ip || null },
      detail: { detail: r.detail, target: r.target, ip: r.ip },
    }),
  );
  return { items, unavailable: false };
}

function getAuditEvent(id, tenantOpts) {
  if (!tableExists("audit_events")) return { record: null, unavailable: true };
  const hasTenant = columnExists("audit_events", "tenant_id");
  const selectCols = hasTenant
    ? "id, at, actor, action, target, detail, ip, tenant_id, tenant_binding_status"
    : "id, at, actor, action, target, detail, ip";
  const row = getDbInternal()
    .prepare(`SELECT ${selectCols} FROM audit_events WHERE CAST(id AS TEXT) = ?`)
    .get(String(id));
  if (!row) return { record: null, unavailable: false };

  if (useTenantBindingWrites() && hasTenant) {
    const want = normalizeTenantId(tenantOpts.tenantId);
    const rowTid = normalizeTenantId(row.tenant_id);
    if (tenantOpts.binding === "LEGACY_UNBOUND" || want == null) {
      if (rowTid != null) return { record: null, unavailable: false };
    } else if (rowTid == null || rowTid !== want) {
      return { record: null, unavailable: false };
    }
  }

  return {
    record: baseRecord("audit_events", row.id, row.at, {
      summary: `${row.action} · ${row.actor}`,
      kind: row.action,
      actor: row.actor,
      target: row.target || null,
      tenantId: hasTenant ? row.tenant_id ?? null : null,
      tenantBindingStatus: hasTenant
        ? row.tenant_binding_status ?? null
        : null,
      tenantScopeMode: tenantScopeMode(tenantOpts),
      provenance: { actor: row.actor, ip: row.ip || null },
      detail: { detail: row.detail, target: row.target, ip: row.ip },
    }),
    unavailable: false,
  };
}

function listActivityEvents(filters, limit, cursor, tenantOpts) {
  if (!tableExists("activity_events") || getSchemaVersion() < 4) {
    return { items: [], unavailable: true, reason: "SOURCE_TABLE_UNAVAILABLE" };
  }
  const scope = tenantScopeMode(tenantOpts);
  // No tenant columns — fail closed when BOUND tenant scope is active.
  if (scope === "TENANT_SCOPED") {
    return { items: [], unavailable: false, reason: "UNSCOPED_SOURCE_HIDDEN_UNDER_TENANT_SCOPE" };
  }

  const hasProject = columnExists("activity_events", "project_id");
  const hasTask = columnExists("activity_events", "task_id");
  const hasStatus = columnExists("activity_events", "status");
  const clauses = [];
  const params = [];

  if (filters.since) {
    clauses.push("created_at >= ?");
    params.push(filters.since);
  }
  if (filters.until) {
    clauses.push("created_at <= ?");
    params.push(filters.until);
  }
  if (filters.kind || filters.action || filters.event_type) {
    clauses.push("kind = ?");
    params.push(filters.kind || filters.action || filters.event_type);
  }
  if (filters.event_id) {
    clauses.push("event_id = ?");
    params.push(String(filters.event_id));
  }
  if (hasProject && filters.project_id) {
    clauses.push("project_id = ?");
    params.push(String(filters.project_id));
  }
  if (hasTask && filters.task_id) {
    clauses.push("task_id = ?");
    params.push(String(filters.task_id));
  }
  if (hasStatus && filters.state) {
    clauses.push("status = ?");
    params.push(String(filters.state));
  }

  const ks = keysetSql("activity_events", "created_at", "event_id", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  if (ks.sql) {
    where = where ? `${where}${ks.sql}` : `WHERE 1=1${ks.sql}`;
    params.push(...ks.params);
  }

  params.push(limit);
  const rows = getDbInternal()
    .prepare(
      `SELECT * FROM activity_events ${where} ORDER BY created_at DESC, event_id DESC LIMIT ?`,
    )
    .all(...params);

  const items = rows.map((r) => {
    const parsed = safeParseJson(r.detail_json);
    return baseRecord("activity_events", r.event_id, r.created_at, {
      summary: r.summary,
      kind: r.kind,
      projectId: hasProject ? r.project_id ?? null : null,
      taskId: hasTask ? r.task_id ?? null : null,
      eventId: r.event_id,
      state: hasStatus ? r.status ?? null : null,
      tenantScopeMode: scope,
      provenance: { kind: r.kind },
      detail: parsed.ok
        ? parsed.value
        : { _parseError: true, raw: parsed.raw },
    });
  });
  return { items, unavailable: false };
}

function getActivityEvent(id, tenantOpts) {
  if (!tableExists("activity_events") || getSchemaVersion() < 4) {
    return { record: null, unavailable: true };
  }
  const scope = tenantScopeMode(tenantOpts);
  if (scope === "TENANT_SCOPED") {
    return { record: null, unavailable: false };
  }
  const row = getDbInternal()
    .prepare(`SELECT * FROM activity_events WHERE event_id = ?`)
    .get(String(id));
  if (!row) return { record: null, unavailable: false };
  const hasProject = columnExists("activity_events", "project_id");
  const hasTask = columnExists("activity_events", "task_id");
  const hasStatus = columnExists("activity_events", "status");
  const parsed = safeParseJson(row.detail_json);
  return {
    record: baseRecord("activity_events", row.event_id, row.created_at, {
      summary: row.summary,
      kind: row.kind,
      projectId: hasProject ? row.project_id ?? null : null,
      taskId: hasTask ? row.task_id ?? null : null,
      eventId: row.event_id,
      state: hasStatus ? row.status ?? null : null,
      tenantScopeMode: scope,
      provenance: { kind: row.kind },
      detail: parsed.ok
        ? parsed.value
        : { _parseError: true, raw: parsed.raw },
    }),
    unavailable: false,
  };
}

function listWakeEvaluationResults(filters, limit, cursor, tenantOpts) {
  if (!tableExists("wake_evaluation_results")) {
    return { items: [], unavailable: true, reason: "SOURCE_TABLE_UNAVAILABLE" };
  }
  const scope = tenantScopeMode(tenantOpts);
  const clauses = [];
  const params = [];

  if (useTenantBindingWrites() || columnExists("wake_evaluation_results", "tenant_bind_key")) {
    const bindKey = expectedWakeBindKey(tenantOpts);
    // Always filter by bind key when tenant columns/mode matter; match opaque equality.
    if (scope === "TENANT_SCOPED" || useTenantBindingWrites()) {
      clauses.push("tenant_bind_key = ?");
      params.push(bindKey);
    } else if (filters.tenant_bind_key) {
      clauses.push("tenant_bind_key = ?");
      params.push(String(filters.tenant_bind_key));
    }
  }

  if (filters.since) {
    clauses.push("completed_at >= ?");
    params.push(filters.since);
  }
  if (filters.until) {
    clauses.push("completed_at <= ?");
    params.push(filters.until);
  }
  if (filters.event_id) {
    clauses.push("event_id = ?");
    params.push(String(filters.event_id));
  }
  if (filters.wake_intent_id) {
    clauses.push("wake_intent_id = ?");
    params.push(String(filters.wake_intent_id));
  }
  if (filters.tenant_bind_key && scope !== "TENANT_SCOPED" && !useTenantBindingWrites()) {
    // already handled above for tenant mode
  }

  const ks = keysetSql(
    "wake_evaluation_results",
    "completed_at",
    "event_id",
    cursor,
  );
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  if (ks.sql) {
    where = where ? `${where}${ks.sql}` : `WHERE 1=1${ks.sql}`;
    params.push(...ks.params);
  }

  params.push(limit);
  const rows = getDbInternal()
    .prepare(
      `SELECT * FROM wake_evaluation_results ${where} ORDER BY completed_at DESC, event_id DESC LIMIT ?`,
    )
    .all(...params);

  const items = rows.map((r) => {
    const parsed = safeParseJson(r.result_json);
    const detail = parsed.ok
      ? parsed.value
      : { _parseError: true, raw: parsed.raw };
    const opportunityId =
      detail && typeof detail === "object" ? detail.opportunityId : null;
    return baseRecord("wake_evaluation_results", r.event_id, r.completed_at, {
      summary: `wake evaluation · ${r.event_id}`,
      kind: "wake_evaluation",
      eventId: r.event_id,
      wakeIntentId: r.wake_intent_id,
      resourceId: opportunityId != null ? String(opportunityId) : null,
      tenantBindKey: r.tenant_bind_key,
      tenantScopeMode: scope,
      provenance: { target_key: r.target_key, wake_intent_id: r.wake_intent_id },
      detail,
    });
  });
  return { items, unavailable: false };
}

function getWakeEvaluationResult(id, tenantOpts) {
  if (!tableExists("wake_evaluation_results")) {
    return { record: null, unavailable: true };
  }
  const scope = tenantScopeMode(tenantOpts);
  const row = getDbInternal()
    .prepare(`SELECT * FROM wake_evaluation_results WHERE event_id = ?`)
    .get(String(id));
  if (!row) return { record: null, unavailable: false };

  if (useTenantBindingWrites() || scope === "TENANT_SCOPED") {
    if (String(row.tenant_bind_key) !== expectedWakeBindKey(tenantOpts)) {
      return { record: null, unavailable: false };
    }
  }

  const parsed = safeParseJson(row.result_json);
  const detail = parsed.ok
    ? parsed.value
    : { _parseError: true, raw: parsed.raw };
  const opportunityId =
    detail && typeof detail === "object" ? detail.opportunityId : null;
  return {
    record: baseRecord("wake_evaluation_results", row.event_id, row.completed_at, {
      summary: `wake evaluation · ${row.event_id}`,
      kind: "wake_evaluation",
      eventId: row.event_id,
      wakeIntentId: row.wake_intent_id,
      resourceId: opportunityId != null ? String(opportunityId) : null,
      tenantBindKey: row.tenant_bind_key,
      tenantScopeMode: scope,
      provenance: { target_key: row.target_key, wake_intent_id: row.wake_intent_id },
      detail,
    }),
    unavailable: false,
  };
}

function listWakeIntents(filters, limit, cursor, tenantOpts) {
  if (!tableExists("wake_intents")) {
    return { items: [], unavailable: true, reason: "SOURCE_TABLE_UNAVAILABLE" };
  }
  const scope = tenantScopeMode(tenantOpts);
  const clauses = [];
  const params = [];

  if (useTenantBindingWrites() || scope === "TENANT_SCOPED") {
    clauses.push("tenant_bind_key = ?");
    params.push(expectedWakeBindKey(tenantOpts));
  } else if (filters.tenant_bind_key) {
    clauses.push("tenant_bind_key = ?");
    params.push(String(filters.tenant_bind_key));
  }

  if (filters.since) {
    clauses.push("created_at >= ?");
    params.push(filters.since);
  }
  if (filters.until) {
    clauses.push("created_at <= ?");
    params.push(filters.until);
  }
  if (filters.event_type || filters.kind || filters.action) {
    clauses.push("event_type = ?");
    params.push(filters.event_type || filters.kind || filters.action);
  }
  if (filters.event_id) {
    clauses.push("event_id = ?");
    params.push(String(filters.event_id));
  }
  if (filters.wake_intent_id) {
    clauses.push("id = ?");
    params.push(String(filters.wake_intent_id));
  }
  if (filters.resource_id) {
    clauses.push("resource_id = ?");
    params.push(String(filters.resource_id));
  }
  if (filters.state) {
    clauses.push("state = ?");
    params.push(String(filters.state));
  }

  const ks = keysetSql("wake_intents", "created_at", "id", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  if (ks.sql) {
    where = where ? `${where}${ks.sql}` : `WHERE 1=1${ks.sql}`;
    params.push(...ks.params);
  }

  params.push(limit);
  const rows = getDbInternal()
    .prepare(
      `SELECT * FROM wake_intents ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(...params);

  const items = rows.map((r) => {
    const payloadParsed = safeParseJson(r.payload);
    const detail = {
      event_type: r.event_type,
      resource_type: r.resource_type,
      resource_id: r.resource_id,
      dedupe_key: r.dedupe_key,
      target_key: r.target_key,
      attempt_count: r.attempt_count,
      coalesce_count: r.coalesce_count,
      claim_token: r.claim_token,
      claim_owner_instance_id: r.claim_owner_instance_id,
      claim_expires_at: r.claim_expires_at,
      claimed_at: r.claimed_at,
      completed_at: r.completed_at,
      last_error: r.last_error,
      result_ref: r.result_ref,
      payload: payloadParsed.ok
        ? payloadParsed.value
        : { _parseError: true, raw: payloadParsed.raw },
    };
    return baseRecord("wake_intents", r.id, r.created_at, {
      summary: `wake intent · ${r.state} · ${r.event_type}`,
      kind: r.event_type,
      eventId: r.event_id,
      wakeIntentId: r.id,
      resourceId: r.resource_id,
      tenantBindKey: r.tenant_bind_key,
      state: r.state,
      tenantScopeMode: scope,
      provenance: {
        classification_note:
          "LIVE_PROJECTION — mutable wake state machine; not immutable historical evidence",
        target_key: r.target_key,
        resource_type: r.resource_type,
      },
      detail,
    });
  });
  return { items, unavailable: false };
}

function getWakeIntent(id, tenantOpts) {
  if (!tableExists("wake_intents")) {
    return { record: null, unavailable: true };
  }
  const scope = tenantScopeMode(tenantOpts);
  const row = getDbInternal()
    .prepare(`SELECT * FROM wake_intents WHERE id = ?`)
    .get(String(id));
  if (!row) return { record: null, unavailable: false };

  if (useTenantBindingWrites() || scope === "TENANT_SCOPED") {
    if (String(row.tenant_bind_key) !== expectedWakeBindKey(tenantOpts)) {
      return { record: null, unavailable: false };
    }
  }

  const payloadParsed = safeParseJson(row.payload);
  const detail = {
    event_type: row.event_type,
    resource_type: row.resource_type,
    resource_id: row.resource_id,
    dedupe_key: row.dedupe_key,
    target_key: row.target_key,
    attempt_count: row.attempt_count,
    coalesce_count: row.coalesce_count,
    claim_token: row.claim_token,
    claim_owner_instance_id: row.claim_owner_instance_id,
    claim_expires_at: row.claim_expires_at,
    claimed_at: row.claimed_at,
    completed_at: row.completed_at,
    last_error: row.last_error,
    result_ref: row.result_ref,
    payload: payloadParsed.ok
      ? payloadParsed.value
      : { _parseError: true, raw: payloadParsed.raw },
  };
  return {
    record: baseRecord("wake_intents", row.id, row.created_at, {
      summary: `wake intent · ${row.state} · ${row.event_type}`,
      kind: row.event_type,
      eventId: row.event_id,
      wakeIntentId: row.id,
      resourceId: row.resource_id,
      tenantBindKey: row.tenant_bind_key,
      state: row.state,
      tenantScopeMode: scope,
      provenance: {
        classification_note:
          "LIVE_PROJECTION — mutable wake state machine; not immutable historical evidence",
        target_key: row.target_key,
        resource_type: row.resource_type,
      },
      detail,
    }),
    unavailable: false,
  };
}

function listTaskTransitions(filters, limit, cursor, tenantOpts) {
  if (!tableExists("task_transitions") || getSchemaVersion() < 5) {
    return { items: [], unavailable: true, reason: "SOURCE_TABLE_UNAVAILABLE" };
  }
  const scope = tenantScopeMode(tenantOpts);
  if (scope === "TENANT_SCOPED") {
    return {
      items: [],
      unavailable: false,
      reason: "UNSCOPED_SOURCE_HIDDEN_UNDER_TENANT_SCOPE",
    };
  }

  const clauses = [];
  const params = [];
  if (filters.since) {
    clauses.push("created_at >= ?");
    params.push(filters.since);
  }
  if (filters.until) {
    clauses.push("created_at <= ?");
    params.push(filters.until);
  }
  if (filters.task_id) {
    clauses.push("task_id = ?");
    params.push(String(filters.task_id));
  }
  if (filters.actor) {
    clauses.push("actor = ?");
    params.push(String(filters.actor));
  }
  if (filters.state) {
    clauses.push("(old_state = ? OR new_state = ?)");
    params.push(String(filters.state), String(filters.state));
  }
  if (filters.event_id) {
    clauses.push("transition_id = ?");
    params.push(String(filters.event_id));
  }

  const ks = keysetSql(
    "task_transitions",
    "created_at",
    "transition_id",
    cursor,
  );
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  if (ks.sql) {
    where = where ? `${where}${ks.sql}` : `WHERE 1=1${ks.sql}`;
    params.push(...ks.params);
  }

  params.push(limit);
  const rows = getDbInternal()
    .prepare(
      `SELECT * FROM task_transitions ${where} ORDER BY created_at DESC, transition_id DESC LIMIT ?`,
    )
    .all(...params);

  const items = rows.map((r) =>
    baseRecord("task_transitions", r.transition_id, r.created_at, {
      summary: `${r.old_state} → ${r.new_state}`,
      kind: "task_transition",
      actor: r.actor,
      taskId: r.task_id,
      state: r.new_state,
      tenantScopeMode: scope,
      provenance: { actor: r.actor, reason: r.reason || null },
      detail: {
        old_state: r.old_state,
        new_state: r.new_state,
        reason: r.reason,
        task_id: r.task_id,
      },
    }),
  );
  return { items, unavailable: false };
}

function getTaskTransition(id, tenantOpts) {
  if (!tableExists("task_transitions") || getSchemaVersion() < 5) {
    return { record: null, unavailable: true };
  }
  const scope = tenantScopeMode(tenantOpts);
  if (scope === "TENANT_SCOPED") {
    return { record: null, unavailable: false };
  }
  const row = getDbInternal()
    .prepare(`SELECT * FROM task_transitions WHERE transition_id = ?`)
    .get(String(id));
  if (!row) return { record: null, unavailable: false };
  return {
    record: baseRecord("task_transitions", row.transition_id, row.created_at, {
      summary: `${row.old_state} → ${row.new_state}`,
      kind: "task_transition",
      actor: row.actor,
      taskId: row.task_id,
      state: row.new_state,
      tenantScopeMode: scope,
      provenance: { actor: row.actor, reason: row.reason || null },
      detail: {
        old_state: row.old_state,
        new_state: row.new_state,
        reason: row.reason,
        task_id: row.task_id,
      },
    }),
    unavailable: false,
  };
}

const LIST_ADAPTERS = {
  audit_events: listAuditEvents,
  activity_events: listActivityEvents,
  wake_evaluation_results: listWakeEvaluationResults,
  wake_intents: listWakeIntents,
  task_transitions: listTaskTransitions,
};

const GET_ADAPTERS = {
  audit_events: getAuditEvent,
  activity_events: getActivityEvent,
  wake_evaluation_results: getWakeEvaluationResult,
  wake_intents: getWakeIntent,
  task_transitions: getTaskTransition,
};

/**
 * Prepare record for display: redact secrets in detail/provenance.
 */
export function presentEvidenceRecord(record) {
  if (!record) return null;
  const detailBound = boundDetailForDisplay(record.detail);
  const provenanceBound = boundDetailForDisplay(record.provenance);
  return {
    ...record,
    detail: detailBound.value,
    detailText: detailBound.text,
    detailTruncated: detailBound.truncated,
    provenance: provenanceBound.value,
    provenanceText: provenanceBound.text,
  };
}

/**
 * Parse query filters from URLSearchParams-like object.
 */
export function parseEvidenceFilters(query = {}) {
  const get = (k) => {
    const v = query[k];
    if (v == null || v === "") return undefined;
    return String(v);
  };
  const sourceType = get("source_type");
  return {
    source_type:
      sourceType && SOURCE_TYPES.includes(sourceType) ? sourceType : undefined,
    since: get("since"),
    until: get("until"),
    action: get("action"),
    kind: get("kind"),
    event_type: get("event_type"),
    event_id: get("event_id"),
    wake_intent_id: get("wake_intent_id"),
    resource_id: get("resource_id"),
    task_id: get("task_id"),
    project_id: get("project_id"),
    tenant_bind_key: get("tenant_bind_key"),
    tenant_id: get("tenant_id"),
    state: get("state") || get("status"),
    actor: get("actor"),
    cursor: get("cursor"),
    limit: clampPageSize(get("limit")),
  };
}

/**
 * Federated list — each adapter bounded; merge-sort; keyset cursor.
 */
export function listEvidence(rawFilters = {}, tenantOpts = {}) {
  const filters = parseEvidenceFilters(rawFilters);
  // Allow callers to pass already-normalized fields (tests / server).
  for (const key of Object.keys(rawFilters || {})) {
    if (filters[key] === undefined && rawFilters[key] != null && rawFilters[key] !== "") {
      filters[key] = rawFilters[key];
    }
  }
  if (
    rawFilters.source_type &&
    SOURCE_TYPES.includes(String(rawFilters.source_type))
  ) {
    filters.source_type = String(rawFilters.source_type);
  }
  const limit = clampPageSize(filters.limit ?? rawFilters.limit);
  filters.limit = limit;
  const cursor = decodeEvidenceCursor(filters.cursor ?? rawFilters.cursor);
  const sources = filters.source_type
    ? [filters.source_type]
    : [...SOURCE_TYPES];

  const unavailable = [];
  const pooled = [];

  for (const sourceType of sources) {
    const adapter = LIST_ADAPTERS[sourceType];
    if (!adapter) continue;
    const result = adapter(filters, limit, cursor, tenantOpts);
    if (result.unavailable) {
      unavailable.push({
        sourceType,
        reason: result.reason || "SOURCE_TABLE_UNAVAILABLE",
      });
      continue;
    }
    if (result.reason) {
      unavailable.push({ sourceType, reason: result.reason });
    }
    for (const item of result.items) {
      pooled.push(item);
    }
  }

  pooled.sort(compareEvidenceSort);
  const page = pooled.slice(0, limit).map(presentEvidenceRecord);
  const nextCursor =
    page.length === limit
      ? encodeEvidenceCursor(page[page.length - 1])
      : null;

  return {
    items: page,
    pageSize: limit,
    nextCursor,
    cursorApplied: cursor,
    sources: listAvailableSources(),
    unavailable,
    tenantScopeMode: tenantScopeMode(tenantOpts),
    tenantBindingWrites: useTenantBindingWrites(),
    walls: EVIDENCE_BROWSER_WALLS,
  };
}

/**
 * Single-record detail by sourceType + id.
 */
export function getEvidence(sourceType, id, tenantOpts = {}) {
  if (!SOURCE_TYPES.includes(sourceType)) {
    return {
      record: null,
      notFound: true,
      unavailable: false,
      reason: "UNKNOWN_SOURCE_TYPE",
    };
  }
  const adapter = GET_ADAPTERS[sourceType];
  const result = adapter(String(id), tenantOpts);
  if (result.unavailable) {
    return {
      record: null,
      notFound: true,
      unavailable: true,
      reason: "SOURCE_TABLE_UNAVAILABLE",
      classification: CLASSIFICATION[sourceType],
    };
  }
  if (!result.record) {
    return {
      record: null,
      notFound: true,
      unavailable: false,
      reason: "NOT_FOUND_OR_TENANT_DENIED",
      classification: CLASSIFICATION[sourceType],
    };
  }
  return {
    record: presentEvidenceRecord(result.record),
    notFound: false,
    unavailable: false,
    classification: result.record.classification,
    tenantScopeMode: tenantScopeMode(tenantOpts),
    tenantBindingWrites: useTenantBindingWrites(),
    walls: EVIDENCE_BROWSER_WALLS,
  };
}

/** Test / audit helper: ensure this module source is SELECT-only for SQL. */
export function evidenceModuleSqlMutationPattern() {
  return /\b(INSERT|UPDATE|DELETE)\b/i;
}
