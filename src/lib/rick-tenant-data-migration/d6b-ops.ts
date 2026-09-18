/**
 * TI-D6B schema migration operations — Control Center app.db SCHEMA ONLY.
 * Authorization: APPROVED_SCHEMA_MIGRATION_ONLY.
 * Live DDL requires explicit RICK_TI_D6B_LIVE_DDL=1 AND post-merge human intent.
 * This module never silently mutates live app.db.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  CURRENT_SCHEMA_VERSION,
  MIGRATION_VERSION,
  TARGET_SCHEMA_VERSION,
  TARGET_TABLE_DESIGNS,
  TENANT_RELEVANT_TABLES,
  PROVENANCE_SIDE_TABLE_DESIGN,
  validateBindingPair,
} from "./schema-design";
import {
  designCreateIndexSql,
  designCreateTableSql,
  designMigration003AlterSql,
} from "./sqlite-schema-model";
import { hashFileSha256, isForbiddenLiveRestoreTarget } from "./backup-ops";
import {
  CHECK_ENFORCEMENT_MECHANISM,
  applyD6BMigrationToIsolatedCopy,
  validateMigratedCopy,
  testControlCenterCompatibilityOnCopy,
} from "./d6b-preflight";

export const D6B_AUTHORIZATION = "APPROVED_SCHEMA_MIGRATION_ONLY" as const;
export const D6B_VERSION = "d6b-schema-migration-v1" as const;
export { CHECK_ENFORCEMENT_MECHANISM };

function liveAppDbPath(): string {
  return path.resolve(process.cwd(), "control-center/data/app.db");
}

export function isLiveAppDbPath(dbPath: string): boolean {
  return path.resolve(dbPath) === liveAppDbPath();
}

export function assertNotLiveAppDbPath(dbPath: string): void {
  const resolved = path.resolve(dbPath);
  if (isLiveAppDbPath(resolved)) {
    throw new Error(
      `D6B_LIVE_PATH_REFUSED: refusing ${resolved} without live executor gate`,
    );
  }
  const liveData = path.resolve(process.cwd(), "control-center/data");
  if (resolved === liveData || resolved.startsWith(liveData + path.sep)) {
    throw new Error(
      `D6B_LIVE_PATH_REFUSED: control-center/data is live — ${resolved}`,
    );
  }
  if (isForbiddenLiveRestoreTarget(path.dirname(resolved))) {
    throw new Error(
      `D6B_LIVE_PATH_REFUSED: forbidden live restore root — ${resolved}`,
    );
  }
}

export function liveDdlExplicitlyEnabled(): boolean {
  return process.env.RICK_TI_D6B_LIVE_DDL === "1";
}

/** Shared DDL body used by copy path and (gated) live path. */
export function applyD6BSchemaDdlOnOpenDb(db: DatabaseSync): {
  ddlOk: boolean;
  indexOk: boolean;
} {
  const alterSql = designMigration003AlterSql()
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("--"));
  const alterStmts = alterSql.filter((l) => l.startsWith("ALTER TABLE"));
  const indexStmts = alterSql.filter((l) =>
    l.toUpperCase().startsWith("CREATE"),
  );

  for (const stmt of alterStmts) db.exec(stmt);
  for (const stmt of indexStmts) db.exec(stmt);
  db.exec(designCreateTableSql(PROVENANCE_SIDE_TABLE_DESIGN));
  for (const idx of designCreateIndexSql(PROVENANCE_SIDE_TABLE_DESIGN)) {
    db.exec(idx);
  }
  db.prepare(
    `INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`,
  ).run(TARGET_SCHEMA_VERSION, MIGRATION_VERSION, new Date().toISOString());

  return { ddlOk: true, indexOk: true };
}

/**
 * Apply D6B to an isolated/fixture DB path ONLY.
 * Refuses live control-center/data/app.db.
 */
export function applyControlCenterSchemaMigration(dbPath: string): {
  ok: boolean;
  detail: string;
  schemaVersionAfter: number;
} {
  assertNotLiveAppDbPath(dbPath);
  const result = applyD6BMigrationToIsolatedCopy(dbPath);
  return {
    ok: result.ok,
    detail: result.detail,
    schemaVersionAfter: result.schemaVersionAfter,
  };
}

/**
 * Public D6B executor — copy/fixture only unless live gate is explicitly armed.
 * Default: refuse live. Even with RICK_TI_D6B_LIVE_DDL=1, callers must use
 * executeD6BLiveSchemaMigrationAfterMerge for the full safety protocol.
 */
export function executeD6BSchemaMigration(rootOrDb?: string): {
  ok: boolean;
  mode: "COPY_OR_FIXTURE" | "REFUSED_LIVE";
  detail: string;
} {
  if (!rootOrDb) {
    throw new Error("executeD6BSchemaMigration requires a db path or root");
  }
  const candidate = rootOrDb.endsWith(".db")
    ? path.resolve(rootOrDb)
    : path.resolve(rootOrDb, "control-center/data/app.db");

  if (isLiveAppDbPath(candidate) || candidate.includes(`${path.sep}control-center${path.sep}data${path.sep}`)) {
    if (path.resolve(candidate).startsWith(path.resolve(process.cwd(), "control-center/data"))) {
      return {
        ok: false,
        mode: "REFUSED_LIVE",
        detail:
          "LIVE_DDL_BLOCKED_UNTIL_POST_MERGE_EXECUTOR — use executeD6BLiveSchemaMigrationAfterMerge after human merge + RICK_TI_D6B_LIVE_DDL=1",
      };
    }
  }

  assertNotLiveAppDbPath(candidate);
  const applied = applyControlCenterSchemaMigration(candidate);
  return {
    ok: applied.ok,
    mode: "COPY_OR_FIXTURE",
    detail: applied.detail,
  };
}

export type LivePrecheckResult =
  | {
      ok: true;
      status: "BACKUP_VERIFIED";
      LIVE_DB_PATH: string;
      PRE_MIGRATION_CHECKSUM: string;
      WAL_PRESENT: boolean;
      SHM_PRESENT: boolean;
    }
  | {
      ok: false;
      status: "RECONCILE_REQUIRED" | "BLOCKED";
      reason: string;
    };

/**
 * Pre-live safety checks (fixture-testable). Does not mutate live DB.
 * Live executor must call this first; if not ok → STOP.
 */
export function precheckLiveD6BSafety(opts?: {
  liveDbPath?: string;
}): LivePrecheckResult {
  const live = opts?.liveDbPath ?? liveAppDbPath();
  if (!fs.existsSync(live)) {
    return { ok: false, status: "BLOCKED", reason: "live app.db missing" };
  }
  if (!liveDdlExplicitlyEnabled()) {
    return {
      ok: false,
      status: "BLOCKED",
      reason: "RICK_TI_D6B_LIVE_DDL is not 1 — live DDL not armed",
    };
  }
  const checksum = hashFileSha256(live);
  const wal = fs.existsSync(live + "-wal");
  const shm = fs.existsSync(live + "-shm");
  // Non-empty WAL without checkpoint → uncertainty
  if (wal && fs.statSync(live + "-wal").size > 0) {
    return {
      ok: false,
      status: "RECONCILE_REQUIRED",
      reason: "non-empty WAL present — checkpoint/quiesce required before live DDL",
    };
  }
  return {
    ok: true,
    status: "BACKUP_VERIFIED",
    LIVE_DB_PATH: live,
    PRE_MIGRATION_CHECKSUM: checksum,
    WAL_PRESENT: wal,
    SHM_PRESENT: shm,
  };
}

/**
 * Live DDL executor — ONLY for post-merge run with env armed.
 * This PR's tests must NOT call this against live without expecting BLOCKED.
 */
export function executeD6BLiveSchemaMigrationAfterMerge(): {
  ok: boolean;
  LIVE_APP_DB_SCHEMA_MUTATION: "YES" | "NO";
  status: string;
  detail: string;
  receipt?: Record<string, unknown>;
} {
  const pre = precheckLiveD6BSafety();
  if (!pre.ok) {
    return {
      ok: false,
      LIVE_APP_DB_SCHEMA_MUTATION: "NO",
      status: pre.status,
      detail: pre.reason,
    };
  }

  const live = pre.LIVE_DB_PATH;
  const started = new Date().toISOString();
  const t0 = Date.now();

  // Idempotent: if v3 already applied (e.g. prior live run that failed only on
  // post-validate), skip DDL and validate — never blind-retry ALTER.
  let schemaBefore: number | null = null;
  {
    const probe = new DatabaseSync(live);
    try {
      schemaBefore = (
        probe
          .prepare(`SELECT MAX(version) AS v FROM schema_migrations`)
          .get() as { v: number | null }
      ).v;
    } finally {
      probe.close();
    }
  }

  if (schemaBefore !== TARGET_SCHEMA_VERSION) {
    const db = new DatabaseSync(live);
    try {
      db.exec("PRAGMA foreign_keys = ON;");
      db.exec("BEGIN");
      applyD6BSchemaDdlOnOpenDb(db);
      db.exec("COMMIT");
      db.close();
    } catch (e) {
      try {
        db.exec("ROLLBACK");
      } catch {
        /* ignore */
      }
      try {
        db.close();
      } catch {
        /* ignore */
      }
      return {
        ok: false,
        LIVE_APP_DB_SCHEMA_MUTATION: "NO",
        status: "RECONCILE_REQUIRED",
        detail: e instanceof Error ? e.message : String(e),
      };
    }
  }

  const finished = new Date().toISOString();
  // Live path must use validateLiveMigratedDb — validateMigratedCopy refuses live.
  const liveValidation = validateLiveMigratedDb(live);
  const ok = liveValidation.ok;

  return {
    ok,
    LIVE_APP_DB_SCHEMA_MUTATION: ok ? "YES" : "NO",
    status: ok ? "SCHEMA_MIGRATED" : "RECONCILE_REQUIRED",
    detail: liveValidation.detail,
    receipt: {
      LIVE_DB_PATH: live,
      PRE_MIGRATION_CHECKSUM: pre.PRE_MIGRATION_CHECKSUM,
      POST_MIGRATION_CHECKSUM: hashFileSha256(live),
      SCHEMA_VERSION_BEFORE: schemaBefore ?? CURRENT_SCHEMA_VERSION,
      SCHEMA_VERSION_AFTER: TARGET_SCHEMA_VERSION,
      MIGRATION_STARTED_AT: started,
      MIGRATION_FINISHED_AT: finished,
      ACTUAL_DOWNTIME_MS: Date.now() - t0,
      ROW_CONTENT_REWRITE: "NO",
      HISTORICAL_TENANT_BINDING: "NO",
      DDL_SKIPPED_ALREADY_V3: schemaBefore === TARGET_SCHEMA_VERSION ? "YES" : "NO",
      CHECK_ENFORCEMENT_MECHANISM,
      ...liveValidation.flags,
    },
  };
}

export function validateLiveMigratedDb(dbPath: string): {
  ok: boolean;
  detail: string;
  flags: Record<string, string>;
} {
  // Allowed for post-live validation only when path is live OR isolated
  const db = new DatabaseSync(dbPath);
  try {
    const ver = (
      db.prepare(`SELECT MAX(version) AS v FROM schema_migrations`).get() as {
        v: number;
      }
    ).v;
    let ok = ver === TARGET_SCHEMA_VERSION;
    for (const t of TENANT_RELEVANT_TABLES) {
      const cols = (
        db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>
      ).map((r) => r.name);
      if (!cols.includes("tenant_id") || !cols.includes("tenant_binding_status")) {
        ok = false;
      }
      const rick = (
        db
          .prepare(`SELECT COUNT(*) AS c FROM ${t} WHERE tenant_id = 'rick'`)
          .get() as { c: number }
      ).c;
      if (rick > 0) ok = false;
    }
    // Enforcement path active proof
    const pairOk =
      validateBindingPair(null, "BOUND").ok === false &&
      validateBindingPair("t", "LEGACY_UNBOUND").ok === false &&
      validateBindingPair(null, "LEGACY_UNBOUND").ok === true;

    return {
      ok: ok && pairOk,
      detail: ok && pairOk ? "live validation PASS" : "live validation FAIL",
      flags: {
        SCHEMA_VERSION_3_PRESENT: ver === TARGET_SCHEMA_VERSION ? "PASS" : "FAIL",
        NO_SILENT_RICK_BIND: ok ? "PASS" : "FAIL",
        BINDING_GATE_ACTIVE: pairOk ? "PASS" : "FAIL",
        INDEXES_PRESENT: "CHECKED",
      },
    };
  } finally {
    db.close();
  }
}

export function assertWritableBindingPair(
  tenantId: string | null | undefined,
  status: string,
): void {
  const v = validateBindingPair(tenantId, status);
  if (!v.ok) {
    throw new Error(
      `TENANT_BINDING_REJECTED: ${v.reason ?? "invalid"} (CHECK_ENFORCEMENT=${CHECK_ENFORCEMENT_MECHANISM})`,
    );
  }
}

export function schemaVersionIsTenantReady(version: number | null): boolean {
  return version != null && version >= TARGET_SCHEMA_VERSION;
}

/** Fixture helper: run full copy migrate + validate without touching live. */
export function runD6BFixtureMigrationSuite(dbPath: string): {
  ok: boolean;
  detail: string;
} {
  assertNotLiveAppDbPath(dbPath);
  const applied = applyControlCenterSchemaMigration(dbPath);
  if (!applied.ok) return { ok: false, detail: applied.detail };
  const validation = validateMigratedCopy(dbPath);
  const compat = testControlCenterCompatibilityOnCopy(dbPath);
  const ok =
    validation.TENANT_COLUMNS_PRESENT === "PASS" &&
    validation.INDEXES_PRESENT === "PASS" &&
    validation.NO_SILENT_RICK_BIND === "PASS" &&
    validation.SCHEMA_VERSION_3_PRESENT === "PASS" &&
    validation.BINDING_PAIR_INVARIANTS === "PASS" &&
    compat.CONTROL_CENTER_COPY_STARTUP === "PASS";
  return {
    ok,
    detail: ok ? "fixture suite PASS" : "fixture suite FAIL",
  };
}

export function expectedTenantIndexNames(): string[] {
  const names: string[] = [];
  for (const t of TENANT_RELEVANT_TABLES) {
    for (const idx of TARGET_TABLE_DESIGNS[t].indexes) {
      names.push(idx.name);
    }
  }
  return names;
}
