import { getDb, getSchemaVersion, assertWritableBindingPair } from "./db.js";
import { newId } from "./security.js";

function legacyBindingDefaults() {
  if (getSchemaVersion() >= 3) {
    assertWritableBindingPair(null, "LEGACY_UNBOUND");
  }
}

export function writeAudit({ actor, action, target = "", detail = "", ip = "" }) {
  legacyBindingDefaults();
  getDb()
    .prepare(
      "INSERT INTO audit_events (at, actor, action, target, detail, ip) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(new Date().toISOString(), actor, action, target, detail, ip);
}

export function listAudit(limit = 100) {
  return getDb()
    .prepare(
      "SELECT id, at, actor, action, target, detail, ip FROM audit_events ORDER BY id DESC LIMIT ?",
    )
    .all(limit);
}

/**
 * Honest receipt: requested/attempted/verified are independent flags.
 * verified is only set after a follow-up read confirms persistence.
 */
export function createReceipt({ action, target = "", detail = "" }) {
  const id = newId("rcpt");
  legacyBindingDefaults();
  getDb()
    .prepare(
      `INSERT INTO receipts (id, at, action, target, requested, attempted, verified, detail)
       VALUES (?, ?, ?, ?, 1, 0, 0, ?)`,
    )
    .run(id, new Date().toISOString(), action, target, detail);
  return { id, requested: true, attempted: false, verified: false };
}

export function markAttempted(id, detail) {
  const q = getDb().prepare(
    "UPDATE receipts SET attempted = 1, detail = COALESCE(?, detail) WHERE id = ?",
  );
  q.run(detail ?? null, id);
}

export function markVerified(id, ok, detail) {
  if (!ok) {
    getDb()
      .prepare("UPDATE receipts SET verified = 0, detail = COALESCE(?, detail) WHERE id = ?")
      .run(detail ?? null, id);
    return;
  }
  getDb()
    .prepare(
      "UPDATE receipts SET verified = 1, verified_at = ?, detail = COALESCE(?, detail) WHERE id = ?",
    )
    .run(new Date().toISOString(), detail ?? null, id);
}

export function getReceipt(id) {
  return getDb().prepare("SELECT * FROM receipts WHERE id = ?").get(id) || null;
}

export function listReceipts(limit = 100) {
  return getDb()
    .prepare("SELECT * FROM receipts ORDER BY at DESC LIMIT ?")
    .all(limit);
}
