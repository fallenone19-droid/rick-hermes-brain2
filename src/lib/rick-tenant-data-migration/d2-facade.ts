/**
 * TI-D2 public API facade — design/fixtures/validation ONLY.
 * Explicitly blocks DDL / migrate / backfill / schema version write.
 */
import { d2LetterLockStamp } from "./letter-lock";
import {
  APPROVAL_KEY_WALL,
  AUDIT_IMMUTABILITY,
  D2_BOUNDARY,
  SCHEMA_VERSION_DESIGN,
  listTenantRelevantDesigns,
  getTableDesign,
} from "./schema-design";
import { listDesignedSchemaDiff } from "./sqlite-schema-model";
import { validateRollbackDesignPlan } from "./schema-rollback-design";

const BLOCKED = "BLOCKED_BY_TI_D6";

function deny(api: string): never {
  throw new Error(`${api}: ${BLOCKED} — TI-D2 is schema design/fixtures only`);
}

/** Public status snapshot — observational. */
export function getD2SchemaDesignStatusReadonly() {
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase: "TI-D2",
    locks: d2LetterLockStamp(),
    boundary: D2_BOUNDARY,
    schemaVersionDesign: SCHEMA_VERSION_DESIGN,
    approvalKeyWall: APPROVAL_KEY_WALL,
    auditImmutability: AUDIT_IMMUTABILITY,
    tenantRelevantCount: listTenantRelevantDesigns().length,
    schemaDiff: listDesignedSchemaDiff(),
    rollback: validateRollbackDesignPlan(),
    mutationAllowed: false as const,
    realAppDbMutation: "NO" as const,
    realDdlExecuted: "NO" as const,
    realSchemaVersionWrite: "NO" as const,
  });
}

export function inspectTableDesign(table: string) {
  const d = getTableDesign(table);
  if (!d) throw new Error(`unknown_table_design:${table}`);
  return d;
}

// —— Forbidden production APIs (must throw; never execute) ——

export function executeDDL(_sql?: string): never {
  return deny("executeDDL");
}

export function applySchemaMigration(_target?: string): never {
  return deny("applySchemaMigration");
}

export function migrateAppDb(_dbPath?: string): never {
  return deny("migrateAppDb");
}

export function alterTenantSchema(_table?: string): never {
  return deny("alterTenantSchema");
}

export function writeSchemaVersion(_version?: number): never {
  return deny("writeSchemaVersion");
}

export function backfillTenantRows(_table?: string): never {
  return deny("backfillTenantRows");
}

export function d2PublicApiCanExecuteDdl(): false {
  return false;
}

export function d2PublicApiCanMigrateSchema(): false {
  return false;
}

export function d2PublicApiCanBackfillRows(): false {
  return false;
}

export function d2PublicApiCanWriteSchemaVersion(): false {
  return false;
}
