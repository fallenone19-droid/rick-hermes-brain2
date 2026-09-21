/**
 * Stage B activity feed — durable event summaries (no manufactured history).
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";

export function recordActivity(opts) {
  if (getSchemaVersion() < 4) return null;
  const id = newId("cc_act");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO activity_events (event_id, kind, summary, detail_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      String(opts.kind || "event"),
      String(opts.summary || "").slice(0, 400),
      opts.detail ? JSON.stringify(opts.detail) : null,
      now,
    );
  return id;
}

export function listActivity(limit = 40) {
  if (getSchemaVersion() < 4) return [];
  return getDbInternal()
    .prepare(
      "SELECT * FROM activity_events ORDER BY created_at DESC LIMIT ?",
    )
    .all(limit);
}
