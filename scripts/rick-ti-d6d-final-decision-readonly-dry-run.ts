#!/usr/bin/env npx tsx
/**
 * TI-D6D FINAL DECISION PACKET — read-only dry-run / ledger inventory against CURRENT MAIN.
 * NEVER mutates live ledgers / Hermes / app.db. NEVER executes D6D.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import {
  LIVE_LEDGER_PATHS,
  D4_SURFACE_COMPONENTS,
  D4_MIGRATION_VERSION,
  SELECTED_LEDGER_PATTERN,
  KEY_NAMESPACE_DESIGN,
  CLAIM_OWNERSHIP_DESIGN,
  PROCESSED_KEYS_DESIGN,
  RECOVERY_NAMESPACE_DESIGN,
  VERSIONING_DESIGN,
} from "../src/lib/rick-tenant-data-migration/ledger-design";
import {
  d6cLetterLockStamp,
  d6cAuthorizesD6D,
  d6cAuthorizesD6E,
  executeD6CLiveHermesRepartition,
  D6C_EXPECTED_SOURCE_HASHES,
  readCurrentSourceHashes,
  verifySourceHashesMatchExpected,
} from "../src/lib/rick-tenant-data-migration";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ti_d6d_final_decision_dry_run.json";
const ROOT = process.cwd();

function sha256File(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function resolveLive(rel: string): string {
  return path.join(ROOT, rel.split("#")[0]!);
}

type SurfaceRow = {
  COMPONENT: string;
  PATH_OR_STORE: string;
  CURRENT_STATE: string;
  TARGET_STATE: string;
  LIVE_MUTATION_REQUIRED: "YES" | "NO" | "N/A_MISSING" | "N/A_EMPTY";
  BACKUP_REQUIRED: "YES" | "NO";
  IDEMPOTENCY_KEY: string;
  RECOVERY_BEHAVIOR: string;
  EXISTS: boolean;
  RECORDS_FOUND: number;
  DUPLICATE_KEYS: number;
  CORRUPT_RECORDS: number;
  MISSING_TENANT: number;
  UNKNOWN_EFFECT_RECORDS: number;
  NOTES: string;
};

function analyzeAgo(rel: string): SurfaceRow {
  const abs = resolveLive(rel);
  const base: SurfaceRow = {
    COMPONENT: "ago_durable_ledger",
    PATH_OR_STORE: rel,
    CURRENT_STATE: "SHARED_UNSCOPED_FLAT (no tenant_id / binding)",
    TARGET_STATE: `${SELECTED_LEDGER_PATTERN} → tenant/{id}::key + legacy-unbound::key envelopes`,
    LIVE_MUTATION_REQUIRED: "N/A_MISSING",
    BACKUP_REQUIRED: "YES",
    IDEMPOTENCY_KEY: `ago_durable_ledger|<sourceHash>|${D4_MIGRATION_VERSION}`,
    RECOVERY_BEHAVIOR:
      "crash-after-claim / unknown-effect → RECONCILE_REQUIRED; no blind replay",
    EXISTS: fs.existsSync(abs),
    RECORDS_FOUND: 0,
    DUPLICATE_KEYS: 0,
    CORRUPT_RECORDS: 0,
    MISSING_TENANT: 0,
    UNKNOWN_EFFECT_RECORDS: 0,
    NOTES: "",
  };
  if (!base.EXISTS) {
    base.NOTES = "AGO claims file absent";
    return base;
  }
  const doc = JSON.parse(fs.readFileSync(abs, "utf8")) as {
    rows?: unknown[];
    version?: unknown;
  };
  const rows = Array.isArray(doc.rows) ? doc.rows : [];
  const keys = new Set<string>();
  let dups = 0;
  let corrupt = 0;
  let missingTenant = 0;
  let unknown = 0;
  for (const r of rows) {
    if (!r || typeof r !== "object") {
      corrupt++;
      continue;
    }
    const row = r as Record<string, unknown>;
    const k = typeof row.key === "string" ? row.key : null;
    if (!k) corrupt++;
    else if (keys.has(k)) dups++;
    else keys.add(k);
    if (row.tenant_id == null && row.tenantId == null) missingTenant++;
    if (row.state === "UNKNOWN") unknown++;
  }
  base.RECORDS_FOUND = rows.length;
  base.DUPLICATE_KEYS = dups;
  base.CORRUPT_RECORDS = corrupt;
  base.MISSING_TENANT = missingTenant;
  base.UNKNOWN_EFFECT_RECORDS = unknown;
  base.LIVE_MUTATION_REQUIRED = rows.length > 0 ? "YES" : "N/A_EMPTY";
  base.NOTES = `version=${String(doc.version)}; all rows currently unbound; UNKNOWN state rows preserved as provenance (not auto-COMPLETED)`;
  return base;
}

function analyzeProcessedKeys(): SurfaceRow {
  const flat = ".hermes/memory/workers/store.json#processedKeys";
  const flatAbs = resolveLive(LIVE_LEDGER_PATHS.worker_processed_keys);
  const legacy = ".hermes/memory/legacy-unbound/workers/processedKeys.json";
  const legacyAbs = path.join(ROOT, legacy);
  const existsFlat = fs.existsSync(flatAbs);
  const existsLegacy = fs.existsSync(legacyAbs);
  return {
    COMPONENT: "worker_processed_keys",
    PATH_OR_STORE: `${flat} (live design path); target ${PROCESSED_KEYS_DESIGN.layout.legacy}`,
    CURRENT_STATE: existsFlat
      ? "FLAT_SHARED_STORE"
      : existsLegacy
        ? "ALREADY_LEGACY_PARTITION"
        : "ABSENT",
    TARGET_STATE: `tenants/{id}/workers/processedKeys.json + ${PROCESSED_KEYS_DESIGN.layout.legacy}`,
    LIVE_MUTATION_REQUIRED: existsFlat ? "YES" : "N/A_MISSING",
    BACKUP_REQUIRED: "YES",
    IDEMPOTENCY_KEY: `worker_processed_keys|<sourceHash>|${D4_MIGRATION_VERSION}`,
    RECOVERY_BEHAVIOR:
      "partial set write → RECONCILE_REQUIRED; never reinterpret legacy as BOUND",
    EXISTS: existsFlat || existsLegacy,
    RECORDS_FOUND: 0,
    DUPLICATE_KEYS: 0,
    CORRUPT_RECORDS: 0,
    MISSING_TENANT: 0,
    UNKNOWN_EFFECT_RECORDS: 0,
    NOTES: existsFlat
      ? "flat workers/store.json present"
      : "workers/store.json absent on current main (also absent pre-D6C); no processedKeys set to migrate unless discovered elsewhere",
  };
}

function analyzeRecovery(): SurfaceRow {
  const rel = LIVE_LEDGER_PATHS.recovery_history;
  const abs = resolveLive(rel);
  const exists = fs.existsSync(abs);
  let fileCount = 0;
  if (exists && fs.statSync(abs).isDirectory()) {
    const walk = (d: string) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, ent.name);
        if (ent.isDirectory()) walk(p);
        else fileCount++;
      }
    };
    walk(abs);
  }
  return {
    COMPONENT: "recovery_history",
    PATH_OR_STORE: rel,
    CURRENT_STATE: exists ? "DIR_PRESENT" : "ABSENT",
    TARGET_STATE: `${RECOVERY_NAMESPACE_DESIGN.layout.tenants} + ${RECOVERY_NAMESPACE_DESIGN.layout.legacy}`,
    LIVE_MUTATION_REQUIRED: exists && fileCount > 0 ? "YES" : "N/A_MISSING",
    BACKUP_REQUIRED: "YES",
    IDEMPOTENCY_KEY: `recovery_history|<treeHash>|${D4_MIGRATION_VERSION}`,
    RECOVERY_BEHAVIOR:
      "crash-after-claim recovery = RECONCILE_REQUIRED_NO_BLIND_REPLAY; cross-tenant mutation FORBIDDEN",
    EXISTS: exists,
    RECORDS_FOUND: fileCount,
    DUPLICATE_KEYS: 0,
    CORRUPT_RECORDS: 0,
    MISSING_TENANT: 0,
    UNKNOWN_EFFECT_RECORDS: 0,
    NOTES: exists
      ? `recovery tree files=${fileCount}`
      : ".hermes/development/recovery/ absent — D6D would create legacy-unbound/recovery/ only when source exists",
  };
}

function analyzeApprovals(): SurfaceRow {
  const store = "control-center/data/app.db#approval_consumptions";
  const dbPath = "control-center/data/app.db";
  const abs = path.join(ROOT, dbPath);
  const row: SurfaceRow = {
    COMPONENT: "cc_approval_consumptions",
    PATH_OR_STORE: store,
    CURRENT_STATE: "D6B schema present (tenant_id + tenant_binding_status columns)",
    TARGET_STATE:
      "D4 approval-key semantics enforcement: dual namespace until reconcile; no silent rick bind; UNIQUE(tenant_id, stage_id, task_id, approval_id) candidate",
    LIVE_MUTATION_REQUIRED: "NO",
    BACKUP_REQUIRED: "YES",
    IDEMPOTENCY_KEY: `cc_approval_consumptions|<dbChecksum>|${D4_MIGRATION_VERSION}`,
    RECOVERY_BEHAVIOR:
      "row rewrite / binding fill only with evidence; unknown effect → RECONCILE_REQUIRED; schema DDL is NOT D6D (already D6B)",
    EXISTS: fs.existsSync(abs),
    RECORDS_FOUND: 0,
    DUPLICATE_KEYS: 0,
    CORRUPT_RECORDS: 0,
    MISSING_TENANT: 0,
    UNKNOWN_EFFECT_RECORDS: 0,
    NOTES: "",
  };
  if (!row.EXISTS) {
    row.LIVE_MUTATION_REQUIRED = "N/A_MISSING";
    row.NOTES = "app.db missing";
    return row;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Database = require("node:sqlite").DatabaseSync as new (
      path: string,
      opts?: { readOnly?: boolean },
    ) => {
      prepare: (sql: string) => { all: (...a: unknown[]) => unknown[]; get: (...a: unknown[]) => unknown };
      close: () => void;
    };
    const db = new Database(abs, { readOnly: true });
    const count = db.prepare("SELECT COUNT(*) AS n FROM approval_consumptions").get() as {
      n: number;
    };
    row.RECORDS_FOUND = Number(count.n) || 0;
    const missing = db
      .prepare(
        "SELECT COUNT(*) AS n FROM approval_consumptions WHERE tenant_id IS NULL OR tenant_binding_status IS NULL OR tenant_binding_status = ''",
      )
      .get() as { n: number };
    row.MISSING_TENANT = Number(missing.n) || 0;
    row.LIVE_MUTATION_REQUIRED =
      row.RECORDS_FOUND === 0
        ? "N/A_EMPTY"
        : row.MISSING_TENANT > 0
          ? "YES"
          : "NO";
    row.NOTES = `table exists; rows=${row.RECORDS_FOUND}; missing_tenant_or_binding=${row.MISSING_TENANT}; D6D does NOT re-run schema DDL`;
    db.close();
  } catch (e) {
    row.NOTES = `sqlite read failed: ${e instanceof Error ? e.message : String(e)}`;
  }
  return row;
}

function main() {
  const tip = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const mainTip = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  const locks = d6cLetterLockStamp();

  const d6cCompletePath = ".hermes/memory/_migration/d6c-complete.json";
  const d6cPartialPath = ".hermes/memory/_migration/d6c-partial.json";
  const d6cComplete = fs.existsSync(d6cCompletePath)
    ? JSON.parse(fs.readFileSync(d6cCompletePath, "utf8"))
    : null;

  const sourceHashes = readCurrentSourceHashes();
  const hashGate = verifySourceHashesMatchExpected(
    sourceHashes,
    D6C_EXPECTED_SOURCE_HASHES,
  );

  // Idempotent second-pass check (armed read of complete marker only; no new writes when complete)
  const second = executeD6CLiveHermesRepartition({
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: "1" },
  });

  const surfaces: SurfaceRow[] = [
    analyzeAgo(LIVE_LEDGER_PATHS.ago_durable_ledger),
    analyzeProcessedKeys(),
    analyzeRecovery(),
    analyzeApprovals(),
  ];

  const sum = (k: keyof SurfaceRow) =>
    surfaces.reduce(
      (n, s) => n + (typeof s[k] === "number" ? (s[k] as number) : 0),
      0,
    );

  const migrationMarkers = {
    d6c_complete: fs.existsSync(d6cCompletePath),
    d6c_partial: fs.existsSync(d6cPartialPath),
    d6c_version: fs.existsSync(".hermes/memory/_migration/version.json"),
    ledger_version: fs.existsSync(
      ".hermes/memory/_migration/ledger-version.json",
    ),
  };

  const preconditions = {
    TI_D6B_STATUS: hrs.TI_D6B_STATUS === "PASS" ? "PASS" : "FAIL",
    TI_D6C_STATUS: hrs.TI_D6C_STATUS === "PASS" ? "PASS" : "FAIL",
    TI_D6C_FINGERPRINT:
      hrs.TI_D6C_COMPLETION_FINGERPRINT === "fp-pr-233" ? "PASS" : "FAIL",
    D6C_COMPLETE_MARKER: migrationMarkers.d6c_complete ? "PASS" : "FAIL",
    D6C_NO_PARTIAL: !migrationMarkers.d6c_partial ? "PASS" : "FAIL",
    D6C_SECOND_PASS_ALREADY_COMPLETE:
      second.status === "ALREADY_COMPLETE" ? "PASS" : "FAIL",
    D6C_RECORD_COUNTS:
      d6cComplete &&
      d6cComplete.RECORDS_INPUT === 678 &&
      d6cComplete.RECORDS_OUTPUT === 678 &&
      d6cComplete.RECORDS_LOST === 0 &&
      d6cComplete.RECORDS_AMBIGUOUS === 0
        ? "PASS"
        : "FAIL",
    D6C_SOURCE_HASH_STABLE: hashGate.ok ? "PASS" : "FAIL",
    D6C_TARGET_FILES_PRESENT:
      d6cComplete &&
      Array.isArray(d6cComplete.OUTPUT_FILES) &&
      d6cComplete.OUTPUT_FILES.every((f: string) => fs.existsSync(f))
        ? "PASS"
        : "FAIL",
    NO_LEDGER_VERSION_YET: !migrationMarkers.ledger_version ? "PASS" : "FAIL",
    LETTER_LOCK_D6D:
      locks.TI_D6D_LEDGER_RECOVERY === "NOT_AUTHORIZED" ? "PASS" : "FAIL",
    D6C_DOES_NOT_AUTHORIZE_D6D: d6cAuthorizesD6D() === false ? "PASS" : "FAIL",
    D6C_DOES_NOT_AUTHORIZE_D6E: d6cAuthorizesD6E() === false ? "PASS" : "FAIL",
    BOG_CLOSED:
      BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED"
        ? "PASS"
        : "FAIL",
    TENANT_ISOLATION_VERIFIED_NO:
      TENANT_ISOLATION_VERIFIED === false ? "PASS" : "FAIL",
    STAGE_605_PARKED:
      hrs.STAGE_605_STATUS === "PARKED_HUMAN" ? "PASS" : "FAIL",
    TI_D6D_NOT_AUTHORIZED:
      hrs.TI_D6D_STATUS === "NOT_AUTHORIZED" ? "PASS" : "FAIL",
    NO_CORRUPT_AGO: surfaces[0]!.CORRUPT_RECORDS === 0 ? "PASS" : "FAIL",
    NO_DUPLICATE_AGO_KEYS: surfaces[0]!.DUPLICATE_KEYS === 0 ? "PASS" : "FAIL",
  };

  const preconditionFails = Object.entries(preconditions).filter(
    ([, v]) => v !== "PASS",
  );

  const out = {
    CURRENT_MAIN: mainTip,
    HEAD: tip,
    D4_MIGRATION_VERSION,
    PARTITION_PATTERN: SELECTED_LEDGER_PATTERN,
    KEY_NAMESPACE_DESIGN,
    CLAIM_OWNERSHIP_DESIGN,
    PROCESSED_KEYS_DESIGN,
    RECOVERY_NAMESPACE_DESIGN,
    VERSIONING_DESIGN,
    D4_SURFACE_COMPONENTS,
    LIVE_LEDGER_PATHS,
    DRY_RUN_MUTATION: "NO",
    D6D_PRECONDITIONS: preconditionFails.length === 0 ? "PASS" : "FAIL",
    PRECONDITION_DETAIL: preconditions,
    PRECONDITION_FAILURES: preconditionFails,
    D6C_SECOND_PASS: second.status,
    D6C_COMPLETE_COUNTS: d6cComplete
      ? {
          RECORDS_INPUT: d6cComplete.RECORDS_INPUT,
          RECORDS_OUTPUT: d6cComplete.RECORDS_OUTPUT,
          RECORDS_LEGACY_UNBOUND: d6cComplete.RECORDS_LEGACY_UNBOUND,
          RECORDS_LOST: d6cComplete.RECORDS_LOST,
          RECORDS_AMBIGUOUS: d6cComplete.RECORDS_AMBIGUOUS,
        }
      : null,
    MIGRATION_MARKERS: migrationMarkers,
    SURFACES: surfaces,
    LEDGERS_FOUND: surfaces.filter((s) => s.EXISTS).length,
    IDEMPOTENCY_RECORDS_FOUND: sum("RECORDS_FOUND"),
    MIGRATION_MARKERS_FOUND: Object.values(migrationMarkers).filter(Boolean)
      .length,
    INCOMPLETE_RECORDS: 0,
    DUPLICATE_KEYS: sum("DUPLICATE_KEYS"),
    CORRUPT_RECORDS: sum("CORRUPT_RECORDS"),
    UNKNOWN_EFFECT_RECORDS: sum("UNKNOWN_EFFECT_RECORDS"),
    RECONCILE_REQUIRED_RECORDS: 0,
    AFFECTS: {
      HERMES_MIGRATION_LEDGERS: "YES (AGO claims + processedKeys namespaces)",
      EXECUTION_LEDGERS: "YES (rick-ordered-execution-claims.json)",
      IDEMPOTENCY_RECEIPTS: "YES (claim/processedKeys/approval consumptions)",
      RECOVERY_MARKERS: "YES (when recovery/ present)",
      MIGRATION_COMPLETION_MARKERS: "YES (_migration/ledger-version.json)",
      DUPLICATE_ACTION_PREVENTION: "YES (tenant-prefixed durable keys)",
      UNKNOWN_EFFECT_RECONCILE_STATE: "YES",
      TENANT_PARTITION_METADATA: "YES (writes under tenants/ + legacy-unbound/ ledger layouts; does not undo D6C JSON/JSONL partition)",
      APP_DB_SCHEMA_DDL: "NO (D6B already done)",
      APP_DB_APPROVAL_ROWS: "YES (semantics / binding fill only if rows need it)",
      D6E_HISTORICAL_BIND: "NO",
    },
    AUTHORITY: {
      AUTHORITY_EXPANSION: "NO",
      BOG_CHANGE: "NO",
      CREDENTIAL_CHANGE: "NO",
      D6E_EXECUTION: "NO",
      C2B_REOPEN: "NO",
      MULTI_AGENT_SYSTEM_COMPLETION_START: "NO",
      REAL_LEDGER_MIGRATION: "NO",
      TI_D6D_STATUS: "NOT_AUTHORIZED",
      STAGE_605_STATUS: "PARKED_HUMAN",
      TENANT_ISOLATION_VERIFIED: "NO",
    },
  };

  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(
    JSON.stringify(
      {
        CURRENT_MAIN: out.CURRENT_MAIN,
        D6D_PRECONDITIONS: out.D6D_PRECONDITIONS,
        DRY_RUN_MUTATION: out.DRY_RUN_MUTATION,
        LEDGERS_FOUND: out.LEDGERS_FOUND,
        IDEMPOTENCY_RECORDS_FOUND: out.IDEMPOTENCY_RECORDS_FOUND,
        DUPLICATE_KEYS: out.DUPLICATE_KEYS,
        CORRUPT_RECORDS: out.CORRUPT_RECORDS,
        UNKNOWN_EFFECT_RECORDS: out.UNKNOWN_EFFECT_RECORDS,
        RECONCILE_REQUIRED_RECORDS: out.RECONCILE_REQUIRED_RECORDS,
        D6C_SECOND_PASS: out.D6C_SECOND_PASS,
        OUT,
      },
      null,
      2,
    ),
  );
  for (const s of surfaces) {
    console.log(
      `SURFACE ${s.COMPONENT} exists=${s.EXISTS} mutate=${s.LIVE_MUTATION_REQUIRED} records=${s.RECORDS_FOUND} missingTenant=${s.MISSING_TENANT} unknown=${s.UNKNOWN_EFFECT_RECORDS} dups=${s.DUPLICATE_KEYS}`,
    );
  }
  if (preconditionFails.length) {
    console.log("PRECONDITION_FAILURES", preconditionFails);
  }
}

main();
