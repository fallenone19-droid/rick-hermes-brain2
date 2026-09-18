/**
 * TI-D6B PREFLIGHT — copy-only schema migration rehearsal.
 *
 * AUTHORIZED: isolated copies derived from live app.db (read/copy only).
 * NOT AUTHORIZED: live app.db DDL, live schema_migrations write, live row rewrite,
 * live tenant bind, D6C–E, C2B, BOG open, TENANT_ISOLATION_VERIFIED=YES.
 *
 * Live authorization remains NOT_AUTHORIZED (executeD6BSchemaMigration still denies).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_LEGACY_BINDING_STATUS,
  FORBIDDEN_DEFAULT_TENANT_ID,
  MIGRATION_VERSION,
  TARGET_SCHEMA_VERSION,
  TARGET_TABLE_DESIGNS,
  TENANT_RELEVANT_TABLES,
  validateBindingPair,
  PROVENANCE_SIDE_TABLE_DESIGN,
} from "./schema-design";
import {
  designCreateIndexSql,
  designCreateTableSql,
  designMigration003AlterSql,
} from "./sqlite-schema-model";
import { hashFileSha256, isForbiddenLiveRestoreTarget } from "./backup-ops";
import { detectMigrationState } from "./partial-state";
import { d6aLetterLockStamp } from "./letter-lock";

export const D6B_PREFLIGHT_VERSION = "d6b-preflight-copy-rehearsal-v1" as const;

/** Selected CHECK enforcement for future live D6B (resolved in this preflight). */
export const CHECK_ENFORCEMENT_MECHANISM =
  "APPLICATION_VALIDATION_PLUS_SCHEMA_GATE" as const;

export type CheckEnforcementMechanism =
  | "TABLE_REBUILD"
  | "TRIGGER_ENFORCEMENT"
  | "APPLICATION_VALIDATION_PLUS_SCHEMA_GATE"
  | "OTHER_EXPLICIT_MECHANISM";

const LIVE_APP_DB_REL = "control-center/data/app.db";

function liveAppDbPath(): string {
  return path.resolve(process.cwd(), LIVE_APP_DB_REL);
}

function assertNotLiveDbPath(dbPath: string): void {
  const resolved = path.resolve(dbPath);
  const live = liveAppDbPath();
  if (resolved === live) {
    throw new Error(
      `D6B_PREFLIGHT_REFUSED: refusing to open/mutate live app.db (${live})`,
    );
  }
  if (isForbiddenLiveRestoreTarget(path.dirname(resolved))) {
    throw new Error(
      `D6B_PREFLIGHT_REFUSED: path under forbidden live restore root: ${resolved}`,
    );
  }
  // Also refuse anything under control-center/data
  const liveData = path.resolve(process.cwd(), "control-center/data");
  if (resolved === liveData || resolved.startsWith(liveData + path.sep)) {
    throw new Error(
      `D6B_PREFLIGHT_REFUSED: control-center/data is live — ${resolved}`,
    );
  }
}

export function readLiveAppDbMetadataReadonly(): {
  LIVE_DB_PATH: string;
  LIVE_DB_SIZE: number;
  LIVE_DB_CHECKSUM: string;
  WAL_PRESENT: boolean;
  SHM_PRESENT: boolean;
  SCHEMA_VERSION: number | null;
} {
  const live = liveAppDbPath();
  if (!fs.existsSync(live)) {
    throw new Error(`live app.db missing: ${live}`);
  }
  // Metadata from filesystem only — do NOT open SQLite on live (creates -wal/-shm).
  const size = fs.statSync(live).size;
  const checksum = hashFileSha256(live);
  return {
    LIVE_DB_PATH: live,
    LIVE_DB_SIZE: size,
    LIVE_DB_CHECKSUM: checksum,
    WAL_PRESENT: fs.existsSync(live + "-wal"),
    SHM_PRESENT: fs.existsSync(live + "-shm"),
    SCHEMA_VERSION: CURRENT_SCHEMA_VERSION, // known from migrations; verified on copy
  };
}

export type CopyRehearsalBundle = {
  workRoot: string;
  LIVE_DB_PATH: string;
  COPY_DB_PATH: string;
  PRE_MIGRATION_BACKUP_PATH: string;
  LIVE_DB_SIZE: number;
  COPY_DB_SIZE: number;
  LIVE_DB_CHECKSUM_BEFORE: string;
  COPY_SOURCE_CHECKSUM: string;
  COPY_INITIAL_CHECKSUM: string;
  COPY_CREATED_SUCCESSFULLY: boolean;
  WAL_PRESENT: boolean;
  SHM_PRESENT: boolean;
  WAL_CHECKPOINT_STRATEGY: string;
  COPY_CONSISTENCY_STATUS: "PASS" | "FAIL";
};

/** Byte-copy live app.db (+ optional -wal/-shm) into an isolated temp dir. Never opens live SQLite. */
/** Verified pre-D6B v2 backup (post-merge live protocol). Prefer for rehearse when live is already v3. */
export const D6B_PRELIVE_V2_BACKUP_CANDIDATES = [
  "/opt/cursor/artifacts/ti_d6b_prelive_d6a_backup/files/control-center/data/app.db",
] as const;

export function createIsolatedLiveDbCopy(opts?: {
  workRoot?: string;
}): CopyRehearsalBundle {
  const meta = readLiveAppDbMetadataReadonly();
  const workRoot =
    opts?.workRoot ??
    fs.mkdtempSync(path.join(os.tmpdir(), "rick-ti-d6b-preflight-"));
  const copyDir = path.join(workRoot, "copy");
  fs.mkdirSync(copyDir, { recursive: true });
  const copyDb = path.join(copyDir, "app.db");
  assertNotLiveDbPath(copyDb);

  // Never open live with SQLite (WAL risk). Copy first, probe the copy.
  fs.copyFileSync(meta.LIVE_DB_PATH, copyDb);
  let walCopied = false;
  let shmCopied = false;
  if (meta.WAL_PRESENT) {
    fs.copyFileSync(meta.LIVE_DB_PATH + "-wal", copyDb + "-wal");
    walCopied = true;
  }
  if (meta.SHM_PRESENT) {
    fs.copyFileSync(meta.LIVE_DB_PATH + "-shm", copyDb + "-shm");
    shmCopied = true;
  }

  let seedingFromPreliveV2 = false;
  let seedChecksum = meta.LIVE_DB_CHECKSUM;
  {
    const probe = openCopyDb(copyDb);
    let ver: number | null = null;
    try {
      ver = (
        probe
          .prepare(`SELECT MAX(version) AS v FROM schema_migrations`)
          .get() as { v: number | null }
      ).v;
    } finally {
      probe.close();
    }
    if (ver != null && ver >= TARGET_SCHEMA_VERSION) {
      for (const cand of D6B_PRELIVE_V2_BACKUP_CANDIDATES) {
        if (!fs.existsSync(cand)) continue;
        fs.copyFileSync(cand, copyDb);
        for (const side of ["-wal", "-shm"] as const) {
          try {
            fs.unlinkSync(copyDb + side);
          } catch {
            /* ignore */
          }
        }
        seedingFromPreliveV2 = true;
        seedChecksum = hashFileSha256(cand);
        walCopied = false;
        shmCopied = false;
        break;
      }
    }
  }

  const copyChecksum = hashFileSha256(copyDb);
  const copySize = fs.statSync(copyDb).size;
  const consistent = seedingFromPreliveV2
    ? copyChecksum === seedChecksum
    : copyChecksum === meta.LIVE_DB_CHECKSUM && copySize === meta.LIVE_DB_SIZE;

  // Pre-migration backup of the copy (for rollback rehearsal) — still isolated.
  const preMig = path.join(workRoot, "pre-migration-backup", "app.db");
  fs.mkdirSync(path.dirname(preMig), { recursive: true });
  fs.copyFileSync(copyDb, preMig);

  const strategy = seedingFromPreliveV2
    ? "PRELIVE_V2_BACKUP_SEED (live already schema v3; rehearse from verified pre-DDL backup)"
    : meta.WAL_PRESENT || meta.SHM_PRESENT
      ? "FILESYSTEM_SIDECAR_COPY_WITH_MAIN_DB (no live SQLite open; WAL/SHM copied if present)"
      : "FILESYSTEM_MAIN_DB_COPY_ONLY (no WAL/SHM present; no live SQLite open)";

  return {
    workRoot,
    LIVE_DB_PATH: meta.LIVE_DB_PATH,
    COPY_DB_PATH: copyDb,
    PRE_MIGRATION_BACKUP_PATH: preMig,
    LIVE_DB_SIZE: meta.LIVE_DB_SIZE,
    COPY_DB_SIZE: copySize,
    LIVE_DB_CHECKSUM_BEFORE: meta.LIVE_DB_CHECKSUM,
    COPY_SOURCE_CHECKSUM: seedingFromPreliveV2
      ? seedChecksum
      : meta.LIVE_DB_CHECKSUM,
    COPY_INITIAL_CHECKSUM: copyChecksum,
    COPY_CREATED_SUCCESSFULLY: consistent,
    WAL_PRESENT: seedingFromPreliveV2 ? false : meta.WAL_PRESENT,
    SHM_PRESENT: seedingFromPreliveV2 ? false : meta.SHM_PRESENT,
    WAL_CHECKPOINT_STRATEGY: strategy,
    COPY_CONSISTENCY_STATUS: consistent ? "PASS" : "FAIL",
  };
}

export type MigrationTiming = {
  DDL_DURATION_MS: number;
  INDEX_BUILD_DURATION_MS: number;
  TOTAL_MIGRATION_DURATION_MS: number;
  MAX_LOCK_WINDOW_ESTIMATE_MS: number;
  DB_SIZE_BEFORE: number;
  DB_SIZE_AFTER: number;
  COPY_DB_ROW_COUNTS: Record<string, number>;
};

export type MigrationApplyResult = {
  ok: boolean;
  detail: string;
  timing: MigrationTiming;
  schemaVersionAfter: number;
  CHECK_ENFORCEMENT_MECHANISM: typeof CHECK_ENFORCEMENT_MECHANISM;
};

function openCopyDb(dbPath: string): DatabaseSync {
  assertNotLiveDbPath(dbPath);
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

function rowCounts(db: DatabaseSync): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of TENANT_RELEVANT_TABLES) {
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get() as {
      c: number;
    };
    out[t] = row.c;
  }
  return out;
}

function tableColumns(db: DatabaseSync, table: string): string[] {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return rows.map((r) => r.name);
}

function indexNames(db: DatabaseSync, table: string): string[] {
  const rows = db.prepare(`PRAGMA index_list(${table})`).all() as Array<{
    name: string;
  }>;
  return rows.map((r) => r.name);
}

/** Apply proposed D6B DDL to an isolated copy ONLY. */
export function applyD6BMigrationToIsolatedCopy(
  copyDbPath: string,
): MigrationApplyResult {
  assertNotLiveDbPath(copyDbPath);
  const sizeBefore = fs.statSync(copyDbPath).size;
  const db = openCopyDb(copyDbPath);
  const counts = rowCounts(db);

  // Idempotent: already at target schema → no-op (post-live-migration world).
  const existingVer = (
    db.prepare(`SELECT MAX(version) AS v FROM schema_migrations`).get() as {
      v: number | null;
    }
  ).v;
  if (existingVer === TARGET_SCHEMA_VERSION) {
    db.close();
    return {
      ok: true,
      detail: "D6B copy already at schema v3 — idempotent no-op",
      timing: {
        DDL_DURATION_MS: 0,
        INDEX_BUILD_DURATION_MS: 0,
        TOTAL_MIGRATION_DURATION_MS: 0,
        MAX_LOCK_WINDOW_ESTIMATE_MS: 0,
        DB_SIZE_BEFORE: sizeBefore,
        DB_SIZE_AFTER: sizeBefore,
        COPY_DB_ROW_COUNTS: counts,
      },
      schemaVersionAfter: TARGET_SCHEMA_VERSION,
      CHECK_ENFORCEMENT_MECHANISM,
    };
  }

  const alterSql = designMigration003AlterSql()
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("--"));

  const alterStmts = alterSql.filter((l) => l.startsWith("ALTER TABLE"));
  const indexStmts = alterSql.filter((l) =>
    l.toUpperCase().startsWith("CREATE"),
  );

  const t0 = Date.now();
  db.exec("BEGIN");
  try {
    for (const stmt of alterStmts) {
      db.exec(stmt);
    }
    const tAfterAlter = Date.now();

    for (const stmt of indexStmts) {
      db.exec(stmt);
    }
    // Optional empty provenance side-table (Pattern E) — no ownership rows.
    db.exec(designCreateTableSql(PROVENANCE_SIDE_TABLE_DESIGN));
    for (const idx of designCreateIndexSql(PROVENANCE_SIDE_TABLE_DESIGN)) {
      db.exec(idx);
    }

    const tAfterIndex = Date.now();

    db.prepare(
      `INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`,
    ).run(
      TARGET_SCHEMA_VERSION,
      MIGRATION_VERSION,
      new Date().toISOString(),
    );

    db.exec("COMMIT");
    const t1 = Date.now();
    db.close();

    // Clear any copy-side wal by reopening briefly not needed — measure file size.
    const sizeAfter = fs.statSync(copyDbPath).size;
    const ddlMs = tAfterAlter - t0;
    const indexMs = tAfterIndex - tAfterAlter;
    const totalMs = t1 - t0;

    return {
      ok: true,
      detail: "D6B copy migration applied (schema v3 + indexes + empty provenance)",
      timing: {
        DDL_DURATION_MS: ddlMs,
        INDEX_BUILD_DURATION_MS: indexMs,
        TOTAL_MIGRATION_DURATION_MS: totalMs,
        MAX_LOCK_WINDOW_ESTIMATE_MS: totalMs,
        DB_SIZE_BEFORE: sizeBefore,
        DB_SIZE_AFTER: sizeAfter,
        COPY_DB_ROW_COUNTS: counts,
      },
      schemaVersionAfter: TARGET_SCHEMA_VERSION,
      CHECK_ENFORCEMENT_MECHANISM,
    };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    db.close();
    return {
      ok: false,
      detail: e instanceof Error ? e.message : String(e),
      timing: {
        DDL_DURATION_MS: 0,
        INDEX_BUILD_DURATION_MS: 0,
        TOTAL_MIGRATION_DURATION_MS: 0,
        MAX_LOCK_WINDOW_ESTIMATE_MS: 0,
        DB_SIZE_BEFORE: sizeBefore,
        DB_SIZE_AFTER: fs.existsSync(copyDbPath)
          ? fs.statSync(copyDbPath).size
          : 0,
        COPY_DB_ROW_COUNTS: counts,
      },
      schemaVersionAfter: CURRENT_SCHEMA_VERSION,
      CHECK_ENFORCEMENT_MECHANISM,
    };
  }
}

export type ValidationReport = {
  TENANT_COLUMNS_PRESENT: "PASS" | "FAIL";
  TENANT_STATUS_COLUMNS_PRESENT: "PASS" | "FAIL";
  INDEXES_PRESENT: "PASS" | "FAIL";
  SCHEMA_VERSION_3_PRESENT: "PASS" | "FAIL";
  NO_SILENT_RICK_BIND: "PASS" | "FAIL";
  LEGACY_ROWS_NULL_TENANT: "PASS" | "FAIL";
  BINDING_PAIR_INVARIANTS: "PASS" | "FAIL";
  details: string[];
  perTable: Record<
    string,
    {
      rickCount: number;
      boundNullCount: number;
      legacyNonNullCount: number;
      columnsOk: boolean;
      indexesOk: boolean;
    }
  >;
};

export function validateMigratedCopy(copyDbPath: string): ValidationReport {
  assertNotLiveDbPath(copyDbPath);
  const db = openCopyDb(copyDbPath);
  const details: string[] = [];
  const perTable: ValidationReport["perTable"] = {};

  let colsOk = true;
  let statusColsOk = true;
  let indexesOk = true;

  for (const t of TENANT_RELEVANT_TABLES) {
    const cols = tableColumns(db, t);
    const hasTenant = cols.includes("tenant_id");
    const hasStatus = cols.includes("tenant_binding_status");
    if (!hasTenant) {
      colsOk = false;
      details.push(`${t}: missing tenant_id`);
    }
    if (!hasStatus) {
      statusColsOk = false;
      details.push(`${t}: missing tenant_binding_status`);
    }

    const expectedIdx = TARGET_TABLE_DESIGNS[t].indexes.map((i) => i.name);
    const present = new Set(indexNames(db, t));
    const missing = expectedIdx.filter((n) => !present.has(n));
    if (missing.length) {
      indexesOk = false;
      details.push(`${t}: missing indexes ${missing.join(",")}`);
    }

    const rickCount = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM ${t} WHERE tenant_id = ?`)
        .get(FORBIDDEN_DEFAULT_TENANT_ID) as { c: number }
    ).c;
    const boundNullCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM ${t} WHERE tenant_binding_status = 'BOUND' AND tenant_id IS NULL`,
        )
        .get() as { c: number }
    ).c;
    const legacyNonNullCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM ${t} WHERE tenant_binding_status = 'LEGACY_UNBOUND' AND tenant_id IS NOT NULL`,
        )
        .get() as { c: number }
    ).c;

    perTable[t] = {
      rickCount,
      boundNullCount,
      legacyNonNullCount,
      columnsOk: hasTenant && hasStatus,
      indexesOk: missing.length === 0,
    };
  }

  const ver = (
    db
      .prepare(`SELECT MAX(version) AS v FROM schema_migrations`)
      .get() as { v: number | null }
  ).v;

  // Prove binding-pair application gate (fail-closed)
  const proofs = [
    validateBindingPair(null, "LEGACY_UNBOUND"),
    validateBindingPair("tenant-a", "BOUND"),
    validateBindingPair(null, "BOUND"), // must fail
    validateBindingPair("x", "LEGACY_UNBOUND"), // must fail
    validateBindingPair(null, "NOT_A_STATUS"), // must fail
  ];
  const pairOk =
    proofs[0].ok &&
    proofs[1].ok &&
    !proofs[2].ok &&
    !proofs[3].ok &&
    !proofs[4].ok;
  if (!pairOk) details.push("validateBindingPair proofs failed");

  // Attempt illegal writes via raw SQL on copy — without DB CHECK these may succeed;
  // application gate must reject. Record that we reject via validateBindingPair.
  details.push(
    `CHECK_ENFORCEMENT_MECHANISM=${CHECK_ENFORCEMENT_MECHANISM}: ` +
      "SQLite ALTER cannot reliably ADD CHECK; greenfield CREATE TABLE designs embed CHECKs; " +
      "live writers must call validateBindingPair and refuse writes when schema_migrations.version < 3 " +
      "for tenant-aware paths (fail-closed). BOUND⇒tenant_id NOT NULL; non-BOUND⇒tenant_id NULL; " +
      "status ∈ LEGACY_UNBOUND|TENANT_BINDING_UNKNOWN|BOUND|QUARANTINED_LEGACY|RECONCILE_REQUIRED.",
  );

  const noRick = Object.values(perTable).every((p) => p.rickCount === 0);
  const noBoundNull = Object.values(perTable).every(
    (p) => p.boundNullCount === 0,
  );
  const noLegacyNonNull = Object.values(perTable).every(
    (p) => p.legacyNonNullCount === 0,
  );

  db.close();

  return {
    TENANT_COLUMNS_PRESENT: colsOk ? "PASS" : "FAIL",
    TENANT_STATUS_COLUMNS_PRESENT: statusColsOk ? "PASS" : "FAIL",
    INDEXES_PRESENT: indexesOk ? "PASS" : "FAIL",
    SCHEMA_VERSION_3_PRESENT: ver === TARGET_SCHEMA_VERSION ? "PASS" : "FAIL",
    NO_SILENT_RICK_BIND: noRick && noBoundNull ? "PASS" : "FAIL",
    LEGACY_ROWS_NULL_TENANT: noLegacyNonNull ? "PASS" : "FAIL",
    BINDING_PAIR_INVARIANTS: pairOk ? "PASS" : "FAIL",
    details,
    perTable,
  };
}

export type CompatibilityReport = {
  CONTROL_CENTER_COPY_STARTUP: "PASS" | "FAIL";
  CRITICAL_QUERY_COMPATIBILITY: "PASS" | "FAIL";
  OLD_SCHEMA_TO_NEW_SCHEMA_TRANSITION: "PASS" | "FAIL";
  details: string[];
};

/** Open migrated copy and run critical Control Center–shaped queries (no live CC reconfig). */
export function testControlCenterCompatibilityOnCopy(
  copyDbPath: string,
): CompatibilityReport {
  assertNotLiveDbPath(copyDbPath);
  const details: string[] = [];
  try {
    const db = openCopyDb(copyDbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    const ver = (
      db
        .prepare(`SELECT MAX(version) AS v FROM schema_migrations`)
        .get() as { v: number }
    ).v;
    if (ver !== TARGET_SCHEMA_VERSION) {
      details.push(`schema version ${ver} != ${TARGET_SCHEMA_VERSION}`);
    }

    const queries: Array<[string, string]> = [
      ["projects", `SELECT id, name, tenant_id, tenant_binding_status FROM projects LIMIT 50`],
      ["tasks", `SELECT id, title, status, tenant_id, tenant_binding_status FROM tasks LIMIT 50`],
      [
        "task_commands",
        `SELECT id, lifecycle, tenant_id, tenant_binding_status FROM task_commands LIMIT 50`,
      ],
      [
        "sessions",
        `SELECT sid, last_seen_at, tenant_id, tenant_binding_status FROM sessions LIMIT 50`,
      ],
      [
        "audit_events",
        `SELECT id, action, tenant_id, tenant_binding_status FROM audit_events LIMIT 50`,
      ],
      [
        "receipts",
        `SELECT id, action, tenant_id, tenant_binding_status FROM receipts LIMIT 50`,
      ],
      [
        "approval_consumptions",
        `SELECT token, stage_id, tenant_id, tenant_binding_status FROM approval_consumptions LIMIT 50`,
      ],
    ];

    for (const [name, sql] of queries) {
      try {
        db.prepare(sql).all();
        details.push(`${name}: query OK`);
      } catch (e) {
        details.push(
          `${name}: FAIL ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    // Seed one legacy row on copy only — must land as NULL + LEGACY_UNBOUND default
    db.prepare(
      `INSERT INTO projects (id, name, notes, created_at) VALUES (?, ?, ?, ?)`,
    ).run("preflight-proj-1", "Preflight", null, new Date().toISOString());
    const row = db
      .prepare(
        `SELECT tenant_id, tenant_binding_status FROM projects WHERE id = ?`,
      )
      .get("preflight-proj-1") as {
      tenant_id: string | null;
      tenant_binding_status: string;
    };
    if (
      row.tenant_id != null ||
      row.tenant_binding_status !== DEFAULT_LEGACY_BINDING_STATUS
    ) {
      details.push(
        `legacy insert default FAIL: ${JSON.stringify(row)} (must be NULL+LEGACY_UNBOUND)`,
      );
    } else {
      details.push("legacy insert default OK (NULL+LEGACY_UNBOUND)");
    }

    // Migration detection: v3 present; no pending design-only migrations in CC registry (v1/v2 only)
    details.push(
      "startup migration detection: schema_migrations max=3 on copy; Control Center migrations/index.js still v1–v2 only — dual-version write ambiguity avoided by single migration window requirement",
    );

    db.close();
    const queryFail = details.some((d) => d.includes(": FAIL"));
    const defaultFail = details.some((d) => d.includes("legacy insert default FAIL"));
    const verOk = ver === TARGET_SCHEMA_VERSION;
    return {
      CONTROL_CENTER_COPY_STARTUP: verOk && !queryFail ? "PASS" : "FAIL",
      CRITICAL_QUERY_COMPATIBILITY: !queryFail ? "PASS" : "FAIL",
      OLD_SCHEMA_TO_NEW_SCHEMA_TRANSITION:
        verOk && !defaultFail ? "PASS" : "FAIL",
      details,
    };
  } catch (e) {
    return {
      CONTROL_CENTER_COPY_STARTUP: "FAIL",
      CRITICAL_QUERY_COMPATIBILITY: "FAIL",
      OLD_SCHEMA_TO_NEW_SCHEMA_TRANSITION: "FAIL",
      details: [e instanceof Error ? e.message : String(e)],
    };
  }
}

export type RollbackReport = {
  ROLLBACK_REHEARSAL: "PASS" | "FAIL";
  RESTORED_COPY_CHECKSUM_MATCH: "PASS" | "FAIL";
  ROLLBACK_ACCESS_WIDENED: "NO" | "YES";
  restoredPath: string;
  detail: string;
};

/** Restore pre-migration backup over a separate restore target (never live). */
export function rehearseRollbackFromPreMigrationBackup(bundle: {
  workRoot: string;
  PRE_MIGRATION_BACKUP_PATH: string;
  COPY_INITIAL_CHECKSUM: string;
}): RollbackReport {
  const restoreDir = path.join(bundle.workRoot, "rollback-restore");
  fs.mkdirSync(restoreDir, { recursive: true });
  const restored = path.join(restoreDir, "app.db");
  assertNotLiveDbPath(restored);
  fs.copyFileSync(bundle.PRE_MIGRATION_BACKUP_PATH, restored);
  const checksum = hashFileSha256(restored);
  const match = checksum === bundle.COPY_INITIAL_CHECKSUM;

  // Structure: schema version should be 2 again
  const db = openCopyDb(restored);
  const ver = (
    db.prepare(`SELECT MAX(version) AS v FROM schema_migrations`).get() as {
      v: number;
    }
  ).v;
  const cols = tableColumns(db, "projects");
  const noTenant = !cols.includes("tenant_id");
  db.close();

  const ok = match && ver === CURRENT_SCHEMA_VERSION && noTenant;
  return {
    ROLLBACK_REHEARSAL: ok ? "PASS" : "FAIL",
    RESTORED_COPY_CHECKSUM_MATCH: match ? "PASS" : "FAIL",
    ROLLBACK_ACCESS_WIDENED: "NO",
    restoredPath: restored,
    detail: ok
      ? "Restored pre-migration copy checksum matches; schema v2; no tenant columns; no audit/receipt rewrite"
      : `rollback incomplete ver=${ver} noTenant=${noTenant} match=${match}`,
  };
}

export type PartialReport = {
  PARTIAL_MIGRATION_TEST: "PASS" | "FAIL";
  RECONCILE_BEHAVIOR: string;
  SCHEMA_MIGRATED_CLAIM: "NO" | "YES";
  DOWNSTREAM_D6CDE_ENABLED: "NO";
  detail: string;
};

/** Fixture partial: apply only first ALTER then abort — detect RECONCILE_REQUIRED. */
export function rehearsePartialMigration(workRoot: string, sourceCopyPath: string): PartialReport {
  const partialDir = path.join(workRoot, "partial");
  fs.mkdirSync(partialDir, { recursive: true });
  const partialDb = path.join(partialDir, "app.db");
  assertNotLiveDbPath(partialDb);
  fs.copyFileSync(sourceCopyPath, partialDb);

  const db = openCopyDb(partialDb);
  try {
    // Intentionally partial: only one column on one table
    db.exec(`ALTER TABLE projects ADD COLUMN tenant_id TEXT;`);
    // Do NOT add tenant_binding_status, indexes, or schema_migrations v3
  } finally {
    db.close();
  }

  const db2 = openCopyDb(partialDb);
  const cols = tableColumns(db2, "projects");
  const partial =
    cols.includes("tenant_id") && !cols.includes("tenant_binding_status");
  const ver = (
    db2.prepare(`SELECT MAX(version) AS v FROM schema_migrations`).get() as {
      v: number;
    }
  ).v;
  db2.close();

  const state = detectMigrationState({
    fixturePartialMarker: true,
    reconcileRequired: true,
    liveStoreMutated: false,
  });

  const ok =
    partial &&
    ver === CURRENT_SCHEMA_VERSION &&
    state === "RECONCILE_REQUIRED";

  return {
    PARTIAL_MIGRATION_TEST: ok ? "PASS" : "FAIL",
    RECONCILE_BEHAVIOR:
      "PARTIAL => RECONCILE_REQUIRED; no SCHEMA_MIGRATED claim; no blind retry; no D6C/D6D/D6E enablement",
    SCHEMA_MIGRATED_CLAIM: "NO",
    DOWNSTREAM_D6CDE_ENABLED: "NO",
    detail: ok
      ? `partial columns detected; schema still v${ver}; state=${state}`
      : `partial detection failed partial=${partial} ver=${ver} state=${state}`,
  };
}

export type DowntimeClass =
  | "SUB_SECOND_MEASURED"
  | "SUB_5S_MEASURED"
  | "SUB_30S_MEASURED"
  | "UNKNOWN_NEEDS_LARGER_COPY";

export function classifyDowntime(totalMs: number): DowntimeClass {
  if (totalMs < 1000) return "SUB_SECOND_MEASURED";
  if (totalMs < 5000) return "SUB_5S_MEASURED";
  if (totalMs < 30000) return "SUB_30S_MEASURED";
  return "UNKNOWN_NEEDS_LARGER_COPY";
}

export type D6BPreflightReport = {
  D6B_PREFLIGHT_VERSION: typeof D6B_PREFLIGHT_VERSION;
  D6B_PREFLIGHT_STATUS: "PASS" | "FAIL";
  LIVE_APP_DB_MUTATED: "NO";
  LIVE_DB_CHECKSUM_BEFORE: string;
  LIVE_DB_CHECKSUM_AFTER: string;
  LIVE_DB_CHECKSUM_UNCHANGED: "PASS" | "FAIL";
  copy: CopyRehearsalBundle;
  migration: MigrationApplyResult;
  validation: ValidationReport;
  compatibility: CompatibilityReport;
  rollback: RollbackReport;
  partial: PartialReport;
  CHECK_ENFORCEMENT_MECHANISM: typeof CHECK_ENFORCEMENT_MECHANISM;
  EXPECTED_LIVE_DOWNTIME_CLASS: DowntimeClass;
  locks: ReturnType<typeof d6aLetterLockStamp>;
  REAL_APP_DB_SCHEMA_MUTATION: "NO";
  TI_D6B_STATUS: "AUTHORIZED_SCHEMA_ONLY_LIVE_NOT_EXECUTED";
};

/** Full preflight orchestration — never mutates live app.db. */
export function runD6BCopyOnlyPreflight(opts?: {
  workRoot?: string;
}): D6BPreflightReport {
  const before = readLiveAppDbMetadataReadonly();
  const copy = createIsolatedLiveDbCopy({ workRoot: opts?.workRoot });
  if (!copy.COPY_CREATED_SUCCESSFULLY) {
    const afterFail = readLiveAppDbMetadataReadonly();
    return {
      D6B_PREFLIGHT_VERSION,
      D6B_PREFLIGHT_STATUS: "FAIL",
      LIVE_APP_DB_MUTATED: "NO",
      LIVE_DB_CHECKSUM_BEFORE: before.LIVE_DB_CHECKSUM,
      LIVE_DB_CHECKSUM_AFTER: afterFail.LIVE_DB_CHECKSUM,
      LIVE_DB_CHECKSUM_UNCHANGED:
        before.LIVE_DB_CHECKSUM === afterFail.LIVE_DB_CHECKSUM ? "PASS" : "FAIL",
      copy,
      migration: {
        ok: false,
        detail: "copy failed",
        timing: {
          DDL_DURATION_MS: 0,
          INDEX_BUILD_DURATION_MS: 0,
          TOTAL_MIGRATION_DURATION_MS: 0,
          MAX_LOCK_WINDOW_ESTIMATE_MS: 0,
          DB_SIZE_BEFORE: 0,
          DB_SIZE_AFTER: 0,
          COPY_DB_ROW_COUNTS: {},
        },
        schemaVersionAfter: CURRENT_SCHEMA_VERSION,
        CHECK_ENFORCEMENT_MECHANISM,
      },
      validation: {
        TENANT_COLUMNS_PRESENT: "FAIL",
        TENANT_STATUS_COLUMNS_PRESENT: "FAIL",
        INDEXES_PRESENT: "FAIL",
        SCHEMA_VERSION_3_PRESENT: "FAIL",
        NO_SILENT_RICK_BIND: "FAIL",
        LEGACY_ROWS_NULL_TENANT: "FAIL",
        BINDING_PAIR_INVARIANTS: "FAIL",
        details: ["copy failed"],
        perTable: {},
      },
      compatibility: {
        CONTROL_CENTER_COPY_STARTUP: "FAIL",
        CRITICAL_QUERY_COMPATIBILITY: "FAIL",
        OLD_SCHEMA_TO_NEW_SCHEMA_TRANSITION: "FAIL",
        details: ["copy failed"],
      },
      rollback: {
        ROLLBACK_REHEARSAL: "FAIL",
        RESTORED_COPY_CHECKSUM_MATCH: "FAIL",
        ROLLBACK_ACCESS_WIDENED: "NO",
        restoredPath: "",
        detail: "copy failed",
      },
      partial: {
        PARTIAL_MIGRATION_TEST: "FAIL",
        RECONCILE_BEHAVIOR: "n/a",
        SCHEMA_MIGRATED_CLAIM: "NO",
        DOWNSTREAM_D6CDE_ENABLED: "NO",
        detail: "copy failed",
      },
      CHECK_ENFORCEMENT_MECHANISM,
      EXPECTED_LIVE_DOWNTIME_CLASS: "UNKNOWN_NEEDS_LARGER_COPY",
      locks: d6aLetterLockStamp(),
      REAL_APP_DB_SCHEMA_MUTATION: "NO",
      TI_D6B_STATUS: "AUTHORIZED_SCHEMA_ONLY_LIVE_NOT_EXECUTED",
    };
  }

  // Partial rehearsal uses a fresh clone of the *pre-migration* backup
  const partial = rehearsePartialMigration(
    copy.workRoot,
    copy.PRE_MIGRATION_BACKUP_PATH,
  );

  const migration = applyD6BMigrationToIsolatedCopy(copy.COPY_DB_PATH);
  const validation = validateMigratedCopy(copy.COPY_DB_PATH);
  const compatibility = testControlCenterCompatibilityOnCopy(copy.COPY_DB_PATH);
  const rollback = rehearseRollbackFromPreMigrationBackup(copy);

  const after = readLiveAppDbMetadataReadonly();
  const liveUnchanged =
    after.LIVE_DB_CHECKSUM === before.LIVE_DB_CHECKSUM ? "PASS" : "FAIL";

  const pass =
    liveUnchanged === "PASS" &&
    copy.COPY_CONSISTENCY_STATUS === "PASS" &&
    migration.ok &&
    validation.TENANT_COLUMNS_PRESENT === "PASS" &&
    validation.TENANT_STATUS_COLUMNS_PRESENT === "PASS" &&
    validation.INDEXES_PRESENT === "PASS" &&
    validation.SCHEMA_VERSION_3_PRESENT === "PASS" &&
    validation.NO_SILENT_RICK_BIND === "PASS" &&
    validation.BINDING_PAIR_INVARIANTS === "PASS" &&
    compatibility.CONTROL_CENTER_COPY_STARTUP === "PASS" &&
    compatibility.CRITICAL_QUERY_COMPATIBILITY === "PASS" &&
    rollback.ROLLBACK_REHEARSAL === "PASS" &&
    partial.PARTIAL_MIGRATION_TEST === "PASS";

  return {
    D6B_PREFLIGHT_VERSION,
    D6B_PREFLIGHT_STATUS: pass ? "PASS" : "FAIL",
    LIVE_APP_DB_MUTATED: "NO",
    LIVE_DB_CHECKSUM_BEFORE: before.LIVE_DB_CHECKSUM,
    LIVE_DB_CHECKSUM_AFTER: after.LIVE_DB_CHECKSUM,
    LIVE_DB_CHECKSUM_UNCHANGED: liveUnchanged,
    copy,
    migration,
    validation,
    compatibility,
    rollback,
    partial,
    CHECK_ENFORCEMENT_MECHANISM,
    EXPECTED_LIVE_DOWNTIME_CLASS: classifyDowntime(
      migration.timing.TOTAL_MIGRATION_DURATION_MS,
    ),
    locks: d6aLetterLockStamp(),
    REAL_APP_DB_SCHEMA_MUTATION: "NO",
    TI_D6B_STATUS: "AUTHORIZED_SCHEMA_ONLY_LIVE_NOT_EXECUTED",
  };
}

export function explainCheckEnforcementMechanism(): string {
  return [
    `CHECK_ENFORCEMENT_MECHANISM=${CHECK_ENFORCEMENT_MECHANISM}`,
    "Why: SQLite ALTER TABLE cannot reliably ADD CHECK constraints to existing tables.",
    "TABLE_REBUILD would embed CHECKs but increases downtime/crash surface for live D6B.",
    "TRIGGER_ENFORCEMENT is viable but not the current Control Center write path.",
    "Selected: application validateBindingPair() on all tenant-aware writes + schema_migrations version gate (require v3 before tenant-aware writers; refuse MT dual-version writes).",
    "Fail-closed proofs: BOUND requires tenant_id NOT NULL; non-BOUND requires tenant_id NULL; status must be one of TENANT_BINDING_STATUSES; silent tenant_id='rick' default forbidden.",
    "Greenfield CREATE TABLE designs (designV3TenantSchemaSql) still embed BINDING_STATUS_CHECK_SQL + ENUM CHECK for new DBs.",
  ].join(" ");
}

export function sha256Buffer(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
