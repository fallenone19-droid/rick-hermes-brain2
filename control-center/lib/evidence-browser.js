/**
 * Roadmap Item #9 Slice-1 — Searchable Evidence Browser (READ-ONLY).
 *
 * Federated read adapters over existing SoT tables. No mirror table,
 * no dual-write, no FTS, no migrations, no mutation paths.
 *
 * Repair-1: TENANT_SCOPE_SCHEMA_SKEW_FAIL_OPEN — centralized source
 * capability gate. When tenant-binding writes are enabled, adapters
 * MUST NOT fall back to unscoped queries because tenant columns are missing.
 *
 * Repair-2: KEYSET_TOTAL_ORDER_MISMATCH — canonical total order contract
 * (timestamp DESC, sourceType ASC, id DESC typed) shared by SQL ORDER BY,
 * keyset predicate, in-memory comparator, and cursor encode/decode.
 */
import {
  getDbInternal,
  getSchemaVersion,
  useTenantBindingWrites,
} from "./db.js";
import { assertRowTenantAccess } from "./c4-access.js";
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
  TENANT_SCOPE_SCHEMA_SKEW_FAIL_OPEN: "REPAIRED",
  KEYSET_TOTAL_ORDER_MISMATCH: "REPAIRED",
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

/**
 * Central capability declarations — list/detail siblings MUST share these.
 * tenantScopeKind:
 *   - tenant_id_pair: requires tenant_id + tenant_binding_status
 *   - tenant_bind_key: requires tenant_bind_key
 *   - none: unscoped-by-design (cannot be safely queried when tenant writes ON)
 */
export const SOURCE_CAPABILITIES = Object.freeze({
  audit_events: Object.freeze({
    baseColumns: Object.freeze([
      "id",
      "at",
      "actor",
      "action",
      "target",
      "detail",
      "ip",
    ]),
    sort: Object.freeze({
      timestampColumn: "at",
      idColumn: "id",
      idType: "integer",
    }),
    tenantScopeKind: "tenant_id_pair",
    requiredTenantColumns: Object.freeze([
      "tenant_id",
      "tenant_binding_status",
    ]),
    minSchemaVersion: 1,
  }),
  activity_events: Object.freeze({
    baseColumns: Object.freeze([
      "event_id",
      "kind",
      "summary",
      "detail_json",
      "created_at",
    ]),
    sort: Object.freeze({
      timestampColumn: "created_at",
      idColumn: "event_id",
      idType: "text",
    }),
    tenantScopeKind: "none",
    requiredTenantColumns: Object.freeze([]),
    minSchemaVersion: 4,
  }),
  wake_evaluation_results: Object.freeze({
    baseColumns: Object.freeze([
      "event_id",
      "wake_intent_id",
      "result_json",
      "completed_at",
      "target_key",
    ]),
    sort: Object.freeze({
      timestampColumn: "completed_at",
      idColumn: "event_id",
      idType: "text",
    }),
    tenantScopeKind: "tenant_bind_key",
    requiredTenantColumns: Object.freeze(["tenant_bind_key"]),
    minSchemaVersion: 9,
  }),
  wake_intents: Object.freeze({
    baseColumns: Object.freeze([
      "id",
      "event_id",
      "event_type",
      "resource_type",
      "resource_id",
      "dedupe_key",
      "payload",
      "target_key",
      "state",
      "created_at",
    ]),
    sort: Object.freeze({
      timestampColumn: "created_at",
      idColumn: "id",
      idType: "text",
    }),
    tenantScopeKind: "tenant_bind_key",
    requiredTenantColumns: Object.freeze(["tenant_bind_key"]),
    minSchemaVersion: 9,
  }),
  task_transitions: Object.freeze({
    baseColumns: Object.freeze([
      "transition_id",
      "task_id",
      "old_state",
      "new_state",
      "actor",
      "created_at",
    ]),
    sort: Object.freeze({
      timestampColumn: "created_at",
      idColumn: "transition_id",
      idType: "text",
    }),
    tenantScopeKind: "none",
    requiredTenantColumns: Object.freeze([]),
    minSchemaVersion: 5,
  }),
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

export function columnsPresent(table, columns) {
  return columns.every((c) => columnExists(table, c));
}

export function tenantScopeMode(tenantOpts = {}) {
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
 * Frozen decision: when tenant-binding writes are enabled, never fall back
 * to an unscoped query because a tenant column is missing.
 */
export function resolveSourceQueryPlan(sourceType, tenantOpts = {}) {
  const caps = SOURCE_CAPABILITIES[sourceType];
  if (!caps) {
    return {
      sourceType,
      tablePresent: false,
      baseColumnsPresent: false,
      tenantBindingWritesEnabled: useTenantBindingWrites(),
      hasTenantScopingCapability: false,
      tenantColumnsPresent: false,
      requestMode: tenantScopeMode(tenantOpts),
      canSafelyQuery: false,
      denyReason: "UNKNOWN_SOURCE_TYPE",
      tenantFilter: null,
      selectTenantColumns: false,
    };
  }

  const tenantBindingWritesEnabled = useTenantBindingWrites();
  const requestMode = tenantScopeMode(tenantOpts);
  const tablePresent =
    tableExists(sourceType) &&
    getSchemaVersion() >= (caps.minSchemaVersion || 1);
  const baseColumnsPresent = tablePresent
    ? columnsPresent(sourceType, caps.baseColumns)
    : false;
  const hasTenantScopingCapability = caps.tenantScopeKind !== "none";
  const tenantColumnsPresent =
    hasTenantScopingCapability && tablePresent
      ? columnsPresent(sourceType, caps.requiredTenantColumns)
      : false;

  const base = {
    sourceType,
    tablePresent,
    baseColumnsPresent,
    tenantBindingWritesEnabled,
    hasTenantScopingCapability,
    tenantColumnsPresent,
    requestMode,
    selectTenantColumns: false,
    tenantFilter: null,
  };

  if (!tablePresent) {
    return {
      ...base,
      canSafelyQuery: false,
      denyReason: "SOURCE_TABLE_UNAVAILABLE",
    };
  }
  if (!baseColumnsPresent) {
    return {
      ...base,
      canSafelyQuery: false,
      denyReason: "SOURCE_BASE_COLUMNS_MISSING",
    };
  }

  if (!tenantBindingWritesEnabled) {
    return {
      ...base,
      canSafelyQuery: true,
      denyReason: null,
      tenantFilter: null,
      selectTenantColumns: false,
    };
  }

  if (!hasTenantScopingCapability) {
    return {
      ...base,
      canSafelyQuery: false,
      denyReason: "UNSCOPED_SOURCE_HIDDEN_UNDER_TENANT_BINDING",
      tenantFilter: null,
      selectTenantColumns: false,
    };
  }

  if (!tenantColumnsPresent) {
    return {
      ...base,
      canSafelyQuery: false,
      denyReason: "TENANT_SCOPE_COLUMNS_MISSING",
      tenantFilter: null,
      selectTenantColumns: false,
    };
  }

  if (caps.tenantScopeKind === "tenant_id_pair") {
    const want = normalizeTenantId(tenantOpts.tenantId);
    if (requestMode === "LEGACY_NULL_TENANT_ROWS") {
      return {
        ...base,
        canSafelyQuery: true,
        denyReason: null,
        tenantFilter: { kind: "tenant_id_null" },
        selectTenantColumns: true,
      };
    }
    return {
      ...base,
      canSafelyQuery: true,
      denyReason: null,
      tenantFilter: { kind: "tenant_id_eq", value: want },
      selectTenantColumns: true,
    };
  }

  if (caps.tenantScopeKind === "tenant_bind_key") {
    return {
      ...base,
      canSafelyQuery: true,
      denyReason: null,
      tenantFilter: {
        kind: "tenant_bind_key_eq",
        value: expectedWakeBindKey(tenantOpts),
      },
      selectTenantColumns: true,
    };
  }

  return {
    ...base,
    canSafelyQuery: false,
    denyReason: "TENANT_SCOPE_KIND_UNSUPPORTED",
    tenantFilter: null,
    selectTenantColumns: false,
  };
}

function applyTenantFilterClauses(plan, clauses, params) {
  const f = plan.tenantFilter;
  if (!f) return;
  if (f.kind === "tenant_id_null") {
    clauses.push("tenant_id IS NULL");
    clauses.push("tenant_binding_status != 'BOUND'");
    return;
  }
  if (f.kind === "tenant_id_eq") {
    clauses.push("lower(tenant_id) = ?");
    clauses.push("tenant_binding_status = 'BOUND'");
    params.push(f.value);
    return;
  }
  if (f.kind === "tenant_bind_key_eq") {
    clauses.push("tenant_bind_key = ?");
    params.push(f.value);
  }
}

function rowPassesTenantFilter(plan, row) {
  const f = plan.tenantFilter;
  if (!f) return true;
  if (f.kind === "tenant_id_null") {
    return (
      normalizeTenantId(row.tenant_id) == null &&
      row.tenant_binding_status !== "BOUND"
    );
  }
  if (f.kind === "tenant_id_eq") {
    return (
      normalizeTenantId(row.tenant_id) === f.value &&
      row.tenant_binding_status === "BOUND"
    );
  }
  if (f.kind === "tenant_bind_key_eq") {
    return String(row.tenant_bind_key ?? "") === String(f.value ?? "");
  }
  return false;
}

/** Write-pair invariant from assertWritableBindingPair: BOUND <=> tenant_id NOT NULL. */
function auditBindingPairInvariantOk(row) {
  const status = row.tenant_binding_status;
  const tid = row.tenant_id;
  if (status === "BOUND") {
    return tid != null && tid !== "";
  }
  return tid == null || tid === "";
}

function auditRowPassesDefense(plan, row, tenantOpts) {
  if (!rowPassesTenantFilter(plan, row)) return false;
  if (!plan.selectTenantColumns) return true;
  if (!auditBindingPairInvariantOk(row)) return false;
  const check = assertRowTenantAccess(row, tenantOpts);
  return check.ok;
}

function denyList(plan) {
  return {
    items: [],
    unavailable: true,
    reason: plan.denyReason || "SOURCE_QUERY_DENIED",
    plan,
  };
}

function denyDetail(plan) {
  return {
    record: null,
    unavailable: true,
    reason: plan.denyReason || "SOURCE_QUERY_DENIED",
    plan,
  };
}

function denyQueryError(plan) {
  return {
    ...plan,
    canSafelyQuery: false,
    denyReason: "SOURCE_QUERY_ERROR",
  };
}

/** Defense-in-depth: never leak SQLite errors to callers. */
export function safeQueryAll(sql, params = []) {
  try {
    const rows = getDbInternal().prepare(sql).all(...params);
    return { ok: true, rows };
  } catch {
    return { ok: false, error: true };
  }
}

export function safeQueryGet(sql, params = []) {
  try {
    const row = getDbInternal().prepare(sql).get(...params);
    return { ok: true, row: row ?? null };
  } catch {
    return { ok: false, error: true };
  }
}

export function listAvailableSources(tenantOpts = {}) {
  return SOURCE_TYPES.map((sourceType) => {
    const plan = resolveSourceQueryPlan(sourceType, tenantOpts);
    return {
      sourceType,
      classification: CLASSIFICATION[sourceType],
      available: plan.canSafelyQuery,
      reason: plan.canSafelyQuery ? null : plan.denyReason,
      plan,
    };
  });
}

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
 * Natural-order id compare (ascending). idType derived from SOURCE_CAPABILITIES.
 */
export function compareIds(sourceType, aId, bId) {
  if (aId === bId) return 0;
  const idType = SOURCE_CAPABILITIES[sourceType]?.sort?.idType ?? "text";
  if (idType === "integer") {
    const a = Number(aId);
    const b = Number(bId);
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }
  const a = String(aId);
  const b = String(bId);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Canonical total order: timestamp DESC, sourceType ASC, id DESC (typed).
 * Returns negative if a should appear before b.
 */
export function compareEvidenceSort(a, b) {
  if (a.timestamp !== b.timestamp) {
    return a.timestamp < b.timestamp ? 1 : -1;
  }
  if (a.sourceType !== b.sourceType) {
    return a.sourceType < b.sourceType ? -1 : 1;
  }
  const cmp = compareIds(a.sourceType, a.id, b.id);
  if (cmp === 0) return 0;
  return cmp > 0 ? -1 : 1;
}

/** True if item is strictly after cursor in list order (for next page). */
export function isAfterCursor(item, cursor) {
  if (!cursor) return true;
  return (
    compareEvidenceSort(item, {
      timestamp: cursor.t,
      sourceType: cursor.s,
      id: cursor.i,
    }) > 0
  );
}

/**
 * SQL ORDER BY for one source — native column types, no CAST.
 */
export function sqlOrderByClause(sourceType) {
  const sort = SOURCE_CAPABILITIES[sourceType]?.sort;
  if (!sort) return "";
  return `ORDER BY ${sort.timestampColumn} DESC, ${sort.idColumn} DESC`;
}

/**
 * Build SQL keyset predicate for one source against a federation cursor.
 * Uses SOURCE_CAPABILITIES.sort; integer ids use numeric compare (no CAST).
 * @returns {{ sql: string, params: any[] }}
 */
export function keysetSql(sourceType, cursor) {
  if (!cursor) return { sql: "", params: [] };
  const sort = SOURCE_CAPABILITIES[sourceType]?.sort;
  if (!sort) return { sql: "", params: [] };
  const tsCol = sort.timestampColumn;
  const idCol = sort.idColumn;

  if (sourceType < cursor.s) {
    return { sql: ` AND (${tsCol} < ?)`, params: [cursor.t] };
  }
  if (sourceType > cursor.s) {
    return {
      sql: ` AND (${tsCol} < ? OR ${tsCol} = ?)`,
      params: [cursor.t, cursor.t],
    };
  }

  const idParam =
    sort.idType === "integer" ? Number(cursor.i) : String(cursor.i);
  return {
    sql: ` AND (${tsCol} < ? OR (${tsCol} = ? AND ${idCol} < ?))`,
    params: [cursor.t, cursor.t, idParam],
  };
}

function appendKeysetWhere(where, ks) {
  if (!ks.sql) return where;
  if (where) return `${where}${ks.sql}`;
  return `WHERE 1=1${ks.sql}`;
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

/* -------------------- adapters (all gate via resolveSourceQueryPlan) -------------------- */

function listAuditEvents(filters, limit, cursor, tenantOpts) {
  const plan = resolveSourceQueryPlan("audit_events", tenantOpts);
  if (!plan.canSafelyQuery) return denyList(plan);

  const clauses = [];
  const params = [];
  applyTenantFilterClauses(plan, clauses, params);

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

  const ks = keysetSql("audit_events", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  where = appendKeysetWhere(where, ks);
  params.push(...ks.params);

  const selectCols = plan.selectTenantColumns
    ? "id, at, actor, action, target, detail, ip, tenant_id, tenant_binding_status"
    : "id, at, actor, action, target, detail, ip";

  params.push(limit);
  const q = safeQueryAll(
    `SELECT ${selectCols} FROM audit_events ${where} ${sqlOrderByClause("audit_events")} LIMIT ?`,
    params,
  );
  if (!q.ok) return denyList(denyQueryError(plan));

  const items = q.rows
    .filter((r) => auditRowPassesDefense(plan, r, tenantOpts))
    .map((r) =>
      baseRecord("audit_events", r.id, r.at, {
        summary: `${r.action} · ${r.actor}`,
        kind: r.action,
        actor: r.actor,
        target: r.target || null,
        tenantId: plan.selectTenantColumns ? r.tenant_id ?? null : null,
        tenantBindingStatus: plan.selectTenantColumns
          ? r.tenant_binding_status ?? null
          : null,
        tenantScopeMode: plan.requestMode,
        provenance: { actor: r.actor, ip: r.ip || null },
        detail: { detail: r.detail, target: r.target, ip: r.ip },
      }),
    );
  return { items, unavailable: false, plan };
}

function getAuditEvent(id, tenantOpts) {
  const plan = resolveSourceQueryPlan("audit_events", tenantOpts);
  if (!plan.canSafelyQuery) return denyDetail(plan);

  const clauses = ["id = ?"];
  const params = [Number(id)];
  applyTenantFilterClauses(plan, clauses, params);

  const selectCols = plan.selectTenantColumns
    ? "id, at, actor, action, target, detail, ip, tenant_id, tenant_binding_status"
    : "id, at, actor, action, target, detail, ip";
  const q = safeQueryGet(
    `SELECT ${selectCols} FROM audit_events WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!q.ok) return denyDetail(denyQueryError(plan));
  if (q.row == null) return { record: null, unavailable: false, plan };
  if (!auditRowPassesDefense(plan, q.row, tenantOpts)) {
    return { record: null, unavailable: false, plan };
  }

  const row = q.row;
  return {
    record: baseRecord("audit_events", row.id, row.at, {
      summary: `${row.action} · ${row.actor}`,
      kind: row.action,
      actor: row.actor,
      target: row.target || null,
      tenantId: plan.selectTenantColumns ? row.tenant_id ?? null : null,
      tenantBindingStatus: plan.selectTenantColumns
        ? row.tenant_binding_status ?? null
        : null,
      tenantScopeMode: plan.requestMode,
      provenance: { actor: row.actor, ip: row.ip || null },
      detail: { detail: row.detail, target: row.target, ip: row.ip },
    }),
    unavailable: false,
    plan,
  };
}

function listActivityEvents(filters, limit, cursor, tenantOpts) {
  const plan = resolveSourceQueryPlan("activity_events", tenantOpts);
  if (!plan.canSafelyQuery) return denyList(plan);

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

  const ks = keysetSql("activity_events", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  where = appendKeysetWhere(where, ks);
  params.push(...ks.params);

  params.push(limit);
  const q = safeQueryAll(
    `SELECT * FROM activity_events ${where} ${sqlOrderByClause("activity_events")} LIMIT ?`,
    params,
  );
  if (!q.ok) return denyList(denyQueryError(plan));

  const items = q.rows.map((r) => {
    const parsed = safeParseJson(r.detail_json);
    return baseRecord("activity_events", r.event_id, r.created_at, {
      summary: r.summary,
      kind: r.kind,
      projectId: hasProject ? r.project_id ?? null : null,
      taskId: hasTask ? r.task_id ?? null : null,
      eventId: r.event_id,
      state: hasStatus ? r.status ?? null : null,
      tenantScopeMode: plan.requestMode,
      provenance: { kind: r.kind },
      detail: parsed.ok
        ? parsed.value
        : { _parseError: true, raw: parsed.raw },
    });
  });
  return { items, unavailable: false, plan };
}

function getActivityEvent(id, tenantOpts) {
  const plan = resolveSourceQueryPlan("activity_events", tenantOpts);
  if (!plan.canSafelyQuery) return denyDetail(plan);

  const q = safeQueryGet(
    `SELECT * FROM activity_events WHERE event_id = ?`,
    [String(id)],
  );
  if (!q.ok) return denyDetail(denyQueryError(plan));
  if (q.row == null) return { record: null, unavailable: false, plan };

  const row = q.row;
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
      tenantScopeMode: plan.requestMode,
      provenance: { kind: row.kind },
      detail: parsed.ok
        ? parsed.value
        : { _parseError: true, raw: parsed.raw },
    }),
    unavailable: false,
    plan,
  };
}

function listWakeEvaluationResults(filters, limit, cursor, tenantOpts) {
  const plan = resolveSourceQueryPlan("wake_evaluation_results", tenantOpts);
  if (!plan.canSafelyQuery) return denyList(plan);

  const clauses = [];
  const params = [];
  applyTenantFilterClauses(plan, clauses, params);

  if (
    !plan.tenantBindingWritesEnabled &&
    filters.tenant_bind_key &&
    plan.selectTenantColumns
  ) {
    clauses.push("tenant_bind_key = ?");
    params.push(String(filters.tenant_bind_key));
  } else if (!plan.tenantBindingWritesEnabled && filters.tenant_bind_key) {
    if (columnExists("wake_evaluation_results", "tenant_bind_key")) {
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

  const ks = keysetSql("wake_evaluation_results", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  where = appendKeysetWhere(where, ks);
  params.push(...ks.params);

  params.push(limit);
  const q = safeQueryAll(
    `SELECT * FROM wake_evaluation_results ${where} ${sqlOrderByClause("wake_evaluation_results")} LIMIT ?`,
    params,
  );
  if (!q.ok) return denyList(denyQueryError(plan));

  const items = q.rows
    .filter((r) => rowPassesTenantFilter(plan, r))
    .map((r) => {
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
        tenantBindKey: r.tenant_bind_key ?? null,
        tenantScopeMode: plan.requestMode,
        provenance: {
          target_key: r.target_key,
          wake_intent_id: r.wake_intent_id,
        },
        detail,
      });
    });
  return { items, unavailable: false, plan };
}

function getWakeEvaluationResult(id, tenantOpts) {
  const plan = resolveSourceQueryPlan("wake_evaluation_results", tenantOpts);
  if (!plan.canSafelyQuery) return denyDetail(plan);

  const clauses = ["event_id = ?"];
  const params = [String(id)];
  applyTenantFilterClauses(plan, clauses, params);

  const q = safeQueryGet(
    `SELECT * FROM wake_evaluation_results WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!q.ok) return denyDetail(denyQueryError(plan));
  if (q.row == null) return { record: null, unavailable: false, plan };
  if (!rowPassesTenantFilter(plan, q.row)) {
    return { record: null, unavailable: false, plan };
  }

  const row = q.row;
  const parsed = safeParseJson(row.result_json);
  const detail = parsed.ok
    ? parsed.value
    : { _parseError: true, raw: parsed.raw };
  const opportunityId =
    detail && typeof detail === "object" ? detail.opportunityId : null;
  return {
    record: baseRecord(
      "wake_evaluation_results",
      row.event_id,
      row.completed_at,
      {
        summary: `wake evaluation · ${row.event_id}`,
        kind: "wake_evaluation",
        eventId: row.event_id,
        wakeIntentId: row.wake_intent_id,
        resourceId: opportunityId != null ? String(opportunityId) : null,
        tenantBindKey: row.tenant_bind_key ?? null,
        tenantScopeMode: plan.requestMode,
        provenance: {
          target_key: row.target_key,
          wake_intent_id: row.wake_intent_id,
        },
        detail,
      },
    ),
    unavailable: false,
    plan,
  };
}

function listWakeIntents(filters, limit, cursor, tenantOpts) {
  const plan = resolveSourceQueryPlan("wake_intents", tenantOpts);
  if (!plan.canSafelyQuery) return denyList(plan);

  const clauses = [];
  const params = [];
  applyTenantFilterClauses(plan, clauses, params);

  if (
    !plan.tenantBindingWritesEnabled &&
    filters.tenant_bind_key &&
    columnExists("wake_intents", "tenant_bind_key")
  ) {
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

  const ks = keysetSql("wake_intents", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  where = appendKeysetWhere(where, ks);
  params.push(...ks.params);

  params.push(limit);
  const q = safeQueryAll(
    `SELECT * FROM wake_intents ${where} ${sqlOrderByClause("wake_intents")} LIMIT ?`,
    params,
  );
  if (!q.ok) return denyList(denyQueryError(plan));

  const items = q.rows
    .filter((r) => rowPassesTenantFilter(plan, r))
    .map((r) => {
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
        tenantBindKey: r.tenant_bind_key ?? null,
        state: r.state,
        tenantScopeMode: plan.requestMode,
        provenance: {
          classification_note:
            "LIVE_PROJECTION — mutable wake state machine; not immutable historical evidence",
          target_key: r.target_key,
          resource_type: r.resource_type,
        },
        detail,
      });
    });
  return { items, unavailable: false, plan };
}

function getWakeIntent(id, tenantOpts) {
  const plan = resolveSourceQueryPlan("wake_intents", tenantOpts);
  if (!plan.canSafelyQuery) return denyDetail(plan);

  const clauses = ["id = ?"];
  const params = [String(id)];
  applyTenantFilterClauses(plan, clauses, params);

  const q = safeQueryGet(
    `SELECT * FROM wake_intents WHERE ${clauses.join(" AND ")}`,
    params,
  );
  if (!q.ok) return denyDetail(denyQueryError(plan));
  if (q.row == null) return { record: null, unavailable: false, plan };
  if (!rowPassesTenantFilter(plan, q.row)) {
    return { record: null, unavailable: false, plan };
  }

  const row = q.row;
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
      tenantBindKey: row.tenant_bind_key ?? null,
      state: row.state,
      tenantScopeMode: plan.requestMode,
      provenance: {
        classification_note:
          "LIVE_PROJECTION — mutable wake state machine; not immutable historical evidence",
        target_key: row.target_key,
        resource_type: row.resource_type,
      },
      detail,
    }),
    unavailable: false,
    plan,
  };
}

function listTaskTransitions(filters, limit, cursor, tenantOpts) {
  const plan = resolveSourceQueryPlan("task_transitions", tenantOpts);
  if (!plan.canSafelyQuery) return denyList(plan);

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

  const ks = keysetSql("task_transitions", cursor);
  let where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  where = appendKeysetWhere(where, ks);
  params.push(...ks.params);

  params.push(limit);
  const q = safeQueryAll(
    `SELECT * FROM task_transitions ${where} ${sqlOrderByClause("task_transitions")} LIMIT ?`,
    params,
  );
  if (!q.ok) return denyList(denyQueryError(plan));

  const items = q.rows.map((r) =>
    baseRecord("task_transitions", r.transition_id, r.created_at, {
      summary: `${r.old_state} → ${r.new_state}`,
      kind: "task_transition",
      actor: r.actor,
      taskId: r.task_id,
      state: r.new_state,
      tenantScopeMode: plan.requestMode,
      provenance: { actor: r.actor, reason: r.reason || null },
      detail: {
        old_state: r.old_state,
        new_state: r.new_state,
        reason: r.reason,
        task_id: r.task_id,
      },
    }),
  );
  return { items, unavailable: false, plan };
}

function getTaskTransition(id, tenantOpts) {
  const plan = resolveSourceQueryPlan("task_transitions", tenantOpts);
  if (!plan.canSafelyQuery) return denyDetail(plan);

  const q = safeQueryGet(
    `SELECT * FROM task_transitions WHERE transition_id = ?`,
    [String(id)],
  );
  if (!q.ok) return denyDetail(denyQueryError(plan));
  if (q.row == null) return { record: null, unavailable: false, plan };

  const row = q.row;
  return {
    record: baseRecord("task_transitions", row.transition_id, row.created_at, {
      summary: `${row.old_state} → ${row.new_state}`,
      kind: "task_transition",
      actor: row.actor,
      taskId: row.task_id,
      state: row.new_state,
      tenantScopeMode: plan.requestMode,
      provenance: { actor: row.actor, reason: row.reason || null },
      detail: {
        old_state: row.old_state,
        new_state: row.new_state,
        reason: row.reason,
        task_id: row.task_id,
      },
    }),
    unavailable: false,
    plan,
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

export function listEvidence(rawFilters = {}, tenantOpts = {}) {
  const filters = parseEvidenceFilters(rawFilters);
  for (const key of Object.keys(rawFilters || {})) {
    if (
      filters[key] === undefined &&
      rawFilters[key] != null &&
      rawFilters[key] !== ""
    ) {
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
  // Fetch limit+1 per source so nextCursor is set only when more rows remain
  // (avoids empty trailing page / false continuation at exact page boundaries).
  const fetchLimit = limit + 1;

  for (const sourceType of sources) {
    const adapter = LIST_ADAPTERS[sourceType];
    if (!adapter) continue;
    const result = adapter(filters, fetchLimit, cursor, tenantOpts);
    if (result.unavailable) {
      unavailable.push({
        sourceType,
        reason: result.reason || "SOURCE_QUERY_DENIED",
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
  const hasMore = pooled.length > limit;
  const page = pooled.slice(0, limit).map(presentEvidenceRecord);
  const nextCursor = hasMore
    ? encodeEvidenceCursor(page[page.length - 1])
    : null;

  return {
    items: page,
    pageSize: limit,
    nextCursor,
    cursorApplied: cursor,
    sources: listAvailableSources(tenantOpts),
    unavailable,
    tenantScopeMode: tenantScopeMode(tenantOpts),
    tenantBindingWrites: useTenantBindingWrites(),
    walls: EVIDENCE_BROWSER_WALLS,
  };
}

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
      reason: result.reason || "SOURCE_QUERY_DENIED",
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
