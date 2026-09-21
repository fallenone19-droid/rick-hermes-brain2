import { getDbInternal, getSchemaVersion, assertWritableBindingPair, useTenantBindingWrites } from "./db.js";
import { newId } from "./security.js";
import {
  resolveCcWriteBinding,
  defaultLegacyCcBinding,
} from "./c2b-binding.js";

function resolveAuditPair(opts = {}) {
  if ((!useTenantBindingWrites())) {
    return { tenant_id: null, tenant_binding_status: "LEGACY_UNBOUND" };
  }
  const { tenantContext, allowLegacyUnbound } = opts;
  return resolveCcWriteBinding({
    surface: opts.surface || "audit_events",
    context: tenantContext,
    allowLegacyUnbound:
      allowLegacyUnbound === true ||
      (tenantContext == null && allowLegacyUnbound !== false),
    failClosedIfMissing:
      tenantContext == null && allowLegacyUnbound === false,
  });
}

export function writeAudit({
  actor,
  action,
  target = "",
  detail = "",
  ip = "",
  tenantContext = undefined,
  allowLegacyUnbound = undefined,
}) {
  const pair = resolveAuditPair({
    surface: "audit_events",
    tenantContext,
    allowLegacyUnbound,
  });
  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
    getDbInternal()
      .prepare(
        `INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id, tenant_binding_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        new Date().toISOString(),
        actor,
        action,
        target,
        detail,
        ip,
        pair.tenant_id,
        pair.tenant_binding_status,
      );
    return;
  }
  getDbInternal()
    .prepare(
      "INSERT INTO audit_events (at, actor, action, target, detail, ip) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(new Date().toISOString(), actor, action, target, detail, ip);
}

export function listAudit(limit = 100) {
  if (useTenantBindingWrites()) {
    return getDbInternal()
      .prepare(
        "SELECT id, at, actor, action, target, detail, ip, tenant_id, tenant_binding_status FROM audit_events ORDER BY id DESC LIMIT ?",
      )
      .all(limit);
  }
  return getDbInternal()
    .prepare(
      "SELECT id, at, actor, action, target, detail, ip FROM audit_events ORDER BY id DESC LIMIT ?",
    )
    .all(limit);
}

/**
 * Honest receipt: requested/attempted/verified are independent flags.
 * verified is only set after a follow-up read confirms persistence.
 */
export function createReceipt({
  action,
  target = "",
  detail = "",
  tenantContext = undefined,
  allowLegacyUnbound = undefined,
}) {
  const id = newId("rcpt");
  const pair = resolveAuditPair({
    surface: "receipts",
    tenantContext,
    allowLegacyUnbound,
  });
  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
    getDbInternal()
      .prepare(
        `INSERT INTO receipts (id, at, action, target, requested, attempted, verified, detail, tenant_id, tenant_binding_status)
         VALUES (?, ?, ?, ?, 1, 0, 0, ?, ?, ?)`,
      )
      .run(
        id,
        new Date().toISOString(),
        action,
        target,
        detail,
        pair.tenant_id,
        pair.tenant_binding_status,
      );
  } else {
    getDbInternal()
      .prepare(
        `INSERT INTO receipts (id, at, action, target, requested, attempted, verified, detail)
         VALUES (?, ?, ?, ?, 1, 0, 0, ?)`,
      )
      .run(id, new Date().toISOString(), action, target, detail);
  }
  return { id, requested: true, attempted: false, verified: false };
}

export function markAttempted(id, detail) {
  const q = getDbInternal().prepare(
    "UPDATE receipts SET attempted = 1, detail = COALESCE(?, detail) WHERE id = ?",
  );
  q.run(detail ?? null, id);
}

export function markVerified(id, ok, detail) {
  if (!ok) {
    getDbInternal()
      .prepare("UPDATE receipts SET verified = 0, detail = COALESCE(?, detail) WHERE id = ?")
      .run(detail ?? null, id);
    return;
  }
  getDbInternal()
    .prepare(
      "UPDATE receipts SET verified = 1, verified_at = ?, detail = COALESCE(?, detail) WHERE id = ?",
    )
    .run(new Date().toISOString(), detail ?? null, id);
}

export function getReceipt(id) {
  return getDbInternal().prepare("SELECT * FROM receipts WHERE id = ?").get(id) || null;
}

export function listReceipts(limit = 100) {
  return getDbInternal()
    .prepare("SELECT * FROM receipts ORDER BY at DESC LIMIT ?")
    .all(limit);
}

void defaultLegacyCcBinding;
