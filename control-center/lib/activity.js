/**
 * Stage B/C activity feed — durable event summaries (no manufactured history).
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";
import { redactLedgerText } from "./money-ledger.js";

export const ACTIVITY_EVENTS_SOURCE_REAL = true;

export function recordActivity(opts) {
  if (getSchemaVersion() < 4) return null;
  const id = newId("cc_act");
  const now = new Date().toISOString();
  if (getSchemaVersion() >= 5) {
    getDbInternal()
      .prepare(
        `INSERT INTO activity_events
         (event_id, kind, summary, detail_json, created_at, project_id, task_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        String(opts.kind || "event"),
        redactLedgerText(String(opts.summary || "")).slice(0, 400),
        opts.detail ? redactLedgerText(JSON.stringify(opts.detail)) : null,
        now,
        opts.projectId || null,
        opts.taskId || null,
        opts.status || null,
      );
  } else {
    getDbInternal()
      .prepare(
        `INSERT INTO activity_events (event_id, kind, summary, detail_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        String(opts.kind || "event"),
        redactLedgerText(String(opts.summary || "")).slice(0, 400),
        opts.detail ? redactLedgerText(JSON.stringify(opts.detail)) : null,
        now,
      );
  }
  return id;
}

/**
 * @param {{ limit?: number, projectId?: string, taskId?: string, kind?: string, since?: string, until?: string, status?: string }} [filter]
 */
export function listActivity(filterOrLimit = 40) {
  if (getSchemaVersion() < 4) return [];
  const filter =
    typeof filterOrLimit === "number" ? { limit: filterOrLimit } : filterOrLimit || {};
  const limit = Math.min(Number(filter.limit) || 40, 200);
  const clauses = [];
  const params = [];
  if (filter.projectId) {
    clauses.push("project_id = ?");
    params.push(filter.projectId);
  }
  if (filter.taskId) {
    clauses.push("task_id = ?");
    params.push(filter.taskId);
  }
  if (filter.kind) {
    clauses.push("kind = ?");
    params.push(filter.kind);
  }
  if (filter.status) {
    clauses.push("status = ?");
    params.push(filter.status);
  }
  if (filter.since) {
    clauses.push("created_at >= ?");
    params.push(filter.since);
  }
  if (filter.until) {
    clauses.push("created_at <= ?");
    params.push(filter.until);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  params.push(limit);
  return getDbInternal()
    .prepare(
      `SELECT * FROM activity_events ${where} ORDER BY created_at DESC LIMIT ?`,
    )
    .all(...params);
}
