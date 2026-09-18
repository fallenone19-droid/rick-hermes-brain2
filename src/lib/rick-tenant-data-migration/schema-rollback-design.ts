/**
 * TI-D2 rollback DESIGN — ROLLBACK MUST NOT WIDEN ACCESS.
 * No actual rollback execution against real app.db.
 */
export type RollbackDesign = {
  table: string;
  action: string;
  widensAccess: false;
  failClosedDowngrade: string;
  preferInvalidateOverShared: true;
};

export const SCHEMA_ROLLBACK_DESIGNS: RollbackDesign[] = [
  {
    table: "projects",
    action: "DROP tenant columns/indexes; quarantine previously BOUND rows",
    widensAccess: false,
    failClosedDowngrade:
      "Rows that had tenant binding become untrusted — deny MT shared read",
    preferInvalidateOverShared: true,
  },
  {
    table: "tasks",
    action: "DROP tenant columns/FK/indexes; deny cross-tenant resume",
    widensAccess: false,
    failClosedDowngrade: "Bound history cannot become shared-readable",
    preferInvalidateOverShared: true,
  },
  {
    table: "sessions",
    action: "Invalidate sessions; drop tenant columns",
    widensAccess: false,
    failClosedDowngrade: "Revoke rather than share after metadata loss",
    preferInvalidateOverShared: true,
  },
  {
    table: "task_commands",
    action: "Disable durable resume; drop tenant columns",
    widensAccess: false,
    failClosedDowngrade: "Unbound after downgrade — resume denied under MT",
    preferInvalidateOverShared: true,
  },
  {
    table: "audit_events",
    action: "Restore backup only — never rewrite provenance on rollback",
    widensAccess: false,
    failClosedDowngrade: "Historical ownership remains unproven",
    preferInvalidateOverShared: true,
  },
  {
    table: "receipts",
    action: "Restore backup only — never invent verified tenant receipts",
    widensAccess: false,
    failClosedDowngrade: "Unbound after downgrade",
    preferInvalidateOverShared: true,
  },
  {
    table: "approval_consumptions",
    action: "Preserve opaque token namespace; drop tenant columns without key rewrite",
    widensAccess: false,
    failClosedDowngrade: "Dual-namespace until D4/D5; never widen consume",
    preferInvalidateOverShared: true,
  },
];

export function designRollbackSql(): string {
  return `
-- DESIGN ONLY — TI-D6 may execute with fail-closed downgrade. D2 MUST NOT.
-- ROLLBACK MUST NOT WIDEN ACCESS.
-- Prefer: invalidate / quarantine / deny over loss of isolation metadata.
BEGIN;
-- Example reverse order (design):
-- DROP INDEX IF EXISTS idx_approval_consumptions_tenant_key_candidate;
-- ... drop other tenant indexes ...
-- Recreate tables without tenant columns from backup OR leave columns and
-- force all MT readers to FAIL_CLOSED when schema version rolls back.
-- DELETE FROM schema_migrations WHERE version = 3; -- D6 only, with quarantine
COMMIT;
`.trim();
}

export function rollbackWidensAccess(): false {
  return false;
}

export function boundRowsAfterDowngradeBecome(): "UNTRUSTED_FAIL_CLOSED" {
  return "UNTRUSTED_FAIL_CLOSED";
}

export function preferInvalidateOverSharedAccess(): true {
  return true;
}

export function validateRollbackDesignPlan(): {
  ok: boolean;
  anyWiden: false;
  designs: RollbackDesign[];
} {
  const anyWiden = SCHEMA_ROLLBACK_DESIGNS.some((d) => d.widensAccess);
  return {
    ok: !anyWiden,
    anyWiden: false,
    designs: SCHEMA_ROLLBACK_DESIGNS,
  };
}
