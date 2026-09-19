/**
 * TI-D6D — Ledger / idempotency / recovery live application
 * (APPROVED_TI_D6D_LIVE_EXECUTION).
 *
 * Narrow scope: AGO claims namespace migration + optional processedKeys/recovery
 * + approval_consumptions row semantics (no app.db DDL).
 * Does NOT authorize D6E/C2B/BOG/credentials/TI verified/Multi-Agent.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  D4_MIGRATION_VERSION,
  DEFAULT_LEGACY_BINDING_STATUS,
  LIVE_LEDGER_PATHS,
  SELECTED_LEDGER_PATTERN,
  VERSIONING_DESIGN,
} from "./ledger-design";
import {
  classifyLedgerRawKey,
  deriveLegacyUnboundDurableKey,
  tenantKeysCollide,
} from "./claim-namespace";
import { hashFileSha256 } from "./backup-ops";

export const D6D_AUTHORIZATION = "APPROVED_TI_D6D_LIVE_EXECUTION" as const;
export const D6D_MIGRATION_VERSION = "d6d-ledger-idempotency-v1" as const;
export const D6D_ARM_ENV = "RICK_TI_D6D_LIVE_LEDGER" as const;

export const D6D_AGO_LIVE_PATH =
  ".hermes/memory/rick-ordered-execution-claims.json" as const;
export const D6D_AGO_LEGACY_OUT =
  ".hermes/memory/legacy-unbound/rick-ordered-execution-claims.json" as const;
export const D6D_APP_DB_PATH = "control-center/data/app.db" as const;

/** Expected AGO source hash from TI-D6D decision packet / current main tip. */
export const D6D_EXPECTED_AGO_HASH =
  "ad7537c078a31d0b0ff38deb0b84c0f57a7e04ebc432794f6f0e63eb9c1bd7ff" as const;

export const D6D_EXPECTED_AGO_ROWS = 173 as const;
export const D6D_EXPECTED_UNKNOWN_ROWS = 51 as const;

export type D6DBackupManifest = {
  schema: "rick.tenant-data-migration.d6d-backup.v1";
  migrationVersion: typeof D6D_MIGRATION_VERSION;
  createdAt: string;
  backupRoot: string;
  status: "BACKUP_VERIFIED" | "FAILED" | "BLOCKED";
  records: Array<{
    SOURCE_PATH: string;
    BACKUP_PATH: string;
    SOURCE_CHECKSUM: string;
    BACKUP_CHECKSUM: string;
    CHECKSUM_MATCH: boolean;
  }>;
};

export type D6DExecutionReceipt = {
  schema: "rick.tenant-data-migration.d6d-execution.v1";
  migrationVersion: typeof D6D_MIGRATION_VERSION;
  authorization: typeof D6D_AUTHORIZATION;
  ledgerPattern: typeof SELECTED_LEDGER_PATTERN;
  d4DesignVersion: typeof D4_MIGRATION_VERSION;
  executedAt: string;
  status:
    | "PASS"
    | "ALREADY_COMPLETE"
    | "RECONCILE_REQUIRED"
    | "REVALIDATION_REQUIRED"
    | "BLOCKED";
  REAL_LEDGER_MIGRATION: "YES" | "NO";
  AGO_RECORDS_INPUT: number;
  AGO_RECORDS_OUTPUT: number;
  AGO_BOUND: number;
  AGO_LEGACY_UNBOUND: number;
  UNKNOWN_ROWS_BEFORE: number;
  UNKNOWN_ROWS_AFTER: number;
  UNKNOWN_ROWS_REPLAYED: number;
  UNKNOWN_ROWS_STATE_CHANGED: number;
  DUPLICATE_KEYS: number;
  CORRUPT_RECORDS: number;
  RECORDS_LOST: number;
  RECORDS_DUPLICATED: number;
  WORKER_PROCESSED_KEYS_STATUS: "SKIP_ABSENT" | "MIGRATED" | "N/A";
  RECOVERY_HISTORY_STATUS: "SKIP_ABSENT" | "MIGRATED" | "N/A";
  APPROVAL_CONSUMPTIONS_ROWS: number;
  APPROVAL_CONSUMPTIONS_MUTATED: "NO" | "YES";
  D6C_PARTITION_PRESERVED: "YES" | "NO" | "N/A";
  SOURCE_HASH: string;
  TARGET_HASH: string;
  IDEMPOTENT_KEY: string;
  OUTPUT_FILES: string[];
  detail: string;
  notes: string[];
};

export type D6DSimulateHook =
  | "none"
  | "crash_after_claim"
  | "crash_after_mutation"
  | "crash_before_receipt"
  | "partial_write"
  | "unknown_external_effect"
  | "corrupt_ledger"
  | "source_hash_drift";

function memoryRoot(cwd = process.cwd()): string {
  return path.resolve(cwd, ".hermes/memory");
}

function migrationDir(cwd = process.cwd()): string {
  return path.join(memoryRoot(cwd), "_migration");
}

function completeMarkerPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6d-complete.json");
}

function partialMarkerPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6d-partial.json");
}

function attemptReceiptPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6d-attempt.json");
}

function successReceiptPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6d-success.json");
}

function failureReceiptPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6d-failure.json");
}

function ledgerVersionPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), VERSIONING_DESIGN.markerFile.split("/").pop()!);
}

export function isD6DArmed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[D6D_ARM_ENV] === "1";
}

export function readAgoSourceHash(cwd = process.cwd()): string | null {
  const abs = path.resolve(cwd, D6D_AGO_LIVE_PATH);
  if (!fs.existsSync(abs)) return null;
  return hashFileSha256(abs);
}

function atomicWriteFile(target: string, contents: string | Buffer): void {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.tmp-d6d-${process.pid}-${crypto.randomBytes(6).toString("hex")}`,
  );
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, target);
}

function writeJsonAtomic(target: string, value: unknown): void {
  atomicWriteFile(target, JSON.stringify(value, null, 2) + "\n");
}

function writePartialMarker(cwd: string, detail: string): void {
  fs.mkdirSync(migrationDir(cwd), { recursive: true });
  writeJsonAtomic(partialMarkerPath(cwd), {
    schema: "rick.tenant-data-migration.d6d-partial.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    status: "RECONCILE_REQUIRED",
    detail,
    at: new Date().toISOString(),
  });
}

function writeFailureReceipt(cwd: string, detail: string): void {
  fs.mkdirSync(migrationDir(cwd), { recursive: true });
  writeJsonAtomic(failureReceiptPath(cwd), {
    schema: "rick.tenant-data-migration.d6d-failure.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    status: "FAILURE",
    detail,
    at: new Date().toISOString(),
  });
}

function buildIdempotentKey(sourceHash: string): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        component: "ago_durable_ledger",
        sourceHash,
        migrationVersion: D6D_MIGRATION_VERSION,
      }),
    )
    .digest("hex");
}

export type AgoRow = {
  key: string;
  state?: string;
  tenant_id?: string | null;
  tenantId?: string | null;
  [k: string]: unknown;
};

export type AgoDoc = {
  version?: unknown;
  rows: AgoRow[];
};

export function analyzeAgoDoc(doc: AgoDoc): {
  records: number;
  unknown: number;
  bound: number;
  missingTenant: number;
  duplicateKeys: number;
  corrupt: number;
} {
  const seen = new Set<string>();
  let dups = 0;
  let corrupt = 0;
  let unknown = 0;
  let bound = 0;
  let missingTenant = 0;
  for (const r of doc.rows || []) {
    if (!r || typeof r !== "object" || typeof r.key !== "string" || !r.key) {
      corrupt++;
      continue;
    }
    if (seen.has(r.key)) dups++;
    else seen.add(r.key);
    const tid = r.tenant_id ?? r.tenantId ?? null;
    if (tid == null || tid === "") missingTenant++;
    else bound++;
    if (r.state === "UNKNOWN") unknown++;
  }
  return {
    records: Array.isArray(doc.rows) ? doc.rows.length : 0,
    unknown,
    bound,
    missingTenant,
    duplicateKeys: dups,
    corrupt,
  };
}

/**
 * Plan AGO namespace migration. Never mutates. Never guesses tenant.
 * UNKNOWN state rows stay UNKNOWN in payload.
 */
export function planAgoLedgerMigration(doc: AgoDoc): {
  ok: true;
  envelopes: Array<{
    durableKey: string;
    tenant_id: string | null;
    tenant_binding_status: string;
    payload: AgoRow;
  }>;
  bound: number;
  legacy: number;
  unknownPayload: number;
  duplicateKeys: number;
  corrupt: number;
  ambiguous: number;
} | {
  ok: false;
  reason: string;
  ambiguous: number;
  corrupt: number;
  duplicateKeys: number;
} {
  const seen = new Set<string>();
  let dups = 0;
  let corrupt = 0;
  let ambiguous = 0;
  let bound = 0;
  let legacy = 0;
  let unknownPayload = 0;
  const envelopes: Array<{
    durableKey: string;
    tenant_id: string | null;
    tenant_binding_status: string;
    payload: AgoRow;
  }> = [];

  for (const r of doc.rows || []) {
    if (!r || typeof r !== "object" || typeof r.key !== "string" || !r.key) {
      corrupt++;
      continue;
    }
    if (seen.has(r.key)) dups++;
    else seen.add(r.key);

    const claimed = (r.tenant_id ?? r.tenantId ?? null) as string | null;
    // Never treat missing/empty as bound; never invent rick
    const classified = classifyLedgerRawKey({
      rawKey: r.key,
      claimedTenantId: claimed,
      provenBinding: false, // D6D live packet: no proven bindings on current main
      ambiguous: false,
    });

    if (classified.namespaceClass === "QUARANTINED" || classified.namespaceClass === "UNKNOWN") {
      // Unproven claimed ids → legacy-unbound (fail closed vs guessing). Packet: all unbound.
      // If claimed present but unproven, still legacy-unbound per D4 silent-rick / unproven rules.
      if (classified.tenant_binding_status === "RECONCILE_REQUIRED") {
        ambiguous++;
        continue;
      }
    }

    const identity =
      classified.namespaceClass === "BOUND"
        ? classified
        : deriveLegacyUnboundDurableKey(r.key);

    if (identity.namespaceClass === "BOUND") bound++;
    else legacy++;
    if (r.state === "UNKNOWN") unknownPayload++;

    // Deep-clone payload so migration never mutates source object graph
    const payload = JSON.parse(JSON.stringify(r)) as AgoRow;
    envelopes.push({
      durableKey: identity.durableKey,
      tenant_id: identity.tenant_id,
      tenant_binding_status: identity.tenant_binding_status,
      payload,
    });
  }

  if (ambiguous > 0 || corrupt > 0) {
    return { ok: false, reason: "AMBIGUOUS_OR_CORRUPT", ambiguous, corrupt, duplicateKeys: dups };
  }
  if (dups > 0) {
    return { ok: false, reason: "DUPLICATE_KEYS", ambiguous: 0, corrupt: 0, duplicateKeys: dups };
  }

  // Deterministic order by durableKey
  envelopes.sort((a, b) => a.durableKey.localeCompare(b.durableKey));
  return {
    ok: true,
    envelopes,
    bound,
    legacy,
    unknownPayload,
    duplicateKeys: 0,
    corrupt: 0,
    ambiguous: 0,
  };
}

export function createD6DLedgerBackup(input: {
  backupRoot: string;
  cwd?: string;
}):
  | { ok: true; status: "BACKUP_VERIFIED"; manifest: D6DBackupManifest }
  | {
      ok: false;
      status: "FAILED" | "BLOCKED";
      reason: string;
      manifest: D6DBackupManifest | null;
    } {
  const cwd = input.cwd ?? process.cwd();
  const createdAt = new Date().toISOString();
  fs.mkdirSync(input.backupRoot, { recursive: true });
  const candidates = [
    D6D_AGO_LIVE_PATH,
    ".hermes/memory/workers/store.json",
    D6D_APP_DB_PATH,
  ];
  const records: D6DBackupManifest["records"] = [];

  const copyFileRecord = (rel: string, abs: string) => {
    const dest = path.join(input.backupRoot, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
    const srcHash = hashFileSha256(abs);
    const bakHash = hashFileSha256(dest);
    records.push({
      SOURCE_PATH: rel,
      BACKUP_PATH: dest,
      SOURCE_CHECKSUM: srcHash,
      BACKUP_CHECKSUM: bakHash,
      CHECKSUM_MATCH: srcHash === bakHash,
    });
  };

  const walkDir = (absDir: string, relBase: string) => {
    if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return;
    for (const ent of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, ent.name);
      const rel = path.posix.join(relBase, ent.name);
      if (ent.isDirectory()) walkDir(abs, rel);
      else copyFileRecord(rel, abs);
    }
  };

  for (const rel of candidates) {
    const abs = path.resolve(cwd, rel);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
    copyFileRecord(rel, abs);
  }

  // Required: entire _migration/ tree (D6C markers + version + any receipts)
  walkDir(path.resolve(cwd, ".hermes/memory/_migration"), ".hermes/memory/_migration");

  // recovery tree files if present
  walkDir(
    path.resolve(cwd, LIVE_LEDGER_PATHS.recovery_history),
    LIVE_LEDGER_PATHS.recovery_history.replace(/\/$/, ""),
  );

  if (records.length === 0) {
    return { ok: false, status: "BLOCKED", reason: "NO_SOURCE_FILES", manifest: null };
  }
  if (records.some((r) => !r.CHECKSUM_MATCH)) {
    const manifest: D6DBackupManifest = {
      schema: "rick.tenant-data-migration.d6d-backup.v1",
      migrationVersion: D6D_MIGRATION_VERSION,
      createdAt,
      backupRoot: input.backupRoot,
      status: "FAILED",
      records,
    };
    writeJsonAtomic(path.join(input.backupRoot, "D6D_BACKUP_MANIFEST.json"), manifest);
    return { ok: false, status: "FAILED", reason: "CHECKSUM_MISMATCH", manifest };
  }

  const manifest: D6DBackupManifest = {
    schema: "rick.tenant-data-migration.d6d-backup.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    createdAt,
    backupRoot: input.backupRoot,
    status: "BACKUP_VERIFIED",
    records,
  };
  writeJsonAtomic(path.join(input.backupRoot, "D6D_BACKUP_MANIFEST.json"), manifest);
  return { ok: true, status: "BACKUP_VERIFIED", manifest };
}

export function restoreD6DBackupToIsolatedCopy(input: {
  backupRoot: string;
  restoreRoot: string;
  cwd?: string;
}): { ok: true; restored: number } | { ok: false; reason: string } {
  const cwd = input.cwd ?? process.cwd();
  const manifestPath = path.join(input.backupRoot, "D6D_BACKUP_MANIFEST.json");
  if (!fs.existsSync(manifestPath)) return { ok: false, reason: "MISSING_MANIFEST" };
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as D6DBackupManifest;
  if (manifest.status !== "BACKUP_VERIFIED") {
    return { ok: false, reason: "BACKUP_NOT_VERIFIED" };
  }
  const liveMem = path.resolve(cwd, ".hermes/memory");
  const liveCc = path.resolve(cwd, "control-center/data");
  const restoreAbs = path.resolve(input.restoreRoot);
  if (restoreAbs.startsWith(liveMem) || restoreAbs.startsWith(liveCc)) {
    return { ok: false, reason: "RESTORE_TARGET_IS_LIVE" };
  }
  let restored = 0;
  for (const r of manifest.records) {
    const dest = path.join(input.restoreRoot, r.SOURCE_PATH);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(r.BACKUP_PATH, dest);
    if (hashFileSha256(dest) !== r.BACKUP_CHECKSUM) {
      return { ok: false, reason: `RESTORE_HASH_MISMATCH:${r.SOURCE_PATH}` };
    }
    restored++;
  }
  return { ok: true, restored };
}

function d6cPartitionStillIntact(cwd: string): boolean {
  const complete = path.join(cwd, ".hermes/memory/_migration/d6c-complete.json");
  if (!fs.existsSync(complete)) return false;
  const marker = JSON.parse(fs.readFileSync(complete, "utf8")) as {
    OUTPUT_FILES?: string[];
    TARGET_HASHES?: Record<string, string>;
  };
  if (!Array.isArray(marker.OUTPUT_FILES)) return false;
  for (const f of marker.OUTPUT_FILES) {
    const abs = path.resolve(cwd, f);
    if (!fs.existsSync(abs)) return false;
    const exp = marker.TARGET_HASHES?.[f];
    if (exp && hashFileSha256(abs) !== exp) return false;
  }
  // tenants/ must not appear unless already present from other work — D6C had 0 bound
  return true;
}

function countApprovalRows(cwd: string): number {
  const dbPath = path.resolve(cwd, D6D_APP_DB_PATH);
  if (!fs.existsSync(dbPath)) return 0;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require("node:sqlite") as {
      DatabaseSync: new (
        p: string,
        o?: { readOnly?: boolean },
      ) => {
        prepare: (s: string) => { get: () => { n: number } };
        close: () => void;
      };
    };
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const row = db.prepare("SELECT COUNT(*) AS n FROM approval_consumptions").get();
    db.close();
    return Number(row?.n) || 0;
  } catch {
    return 0;
  }
}

/**
 * Live D6D ledger migration. Requires arm env + APPROVED_TI_D6D_LIVE_EXECUTION.
 */
export function executeD6DLiveLedgerMigration(input?: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  expectedAgoHash?: string;
  simulate?: D6DSimulateHook;
  /** Test-only: inject alternate source text (corrupt ledger). */
  injectCorruptAgo?: boolean;
}): D6DExecutionReceipt {
  const cwd = input?.cwd ?? process.cwd();
  const env = input?.env ?? process.env;
  const expected = input?.expectedAgoHash ?? D6D_EXPECTED_AGO_HASH;
  const simulate = input?.simulate ?? "none";
  const notes: string[] = [];
  const executedAt = new Date().toISOString();

  const baseReceipt = (
    status: D6DExecutionReceipt["status"],
    detail: string,
    extra: Partial<D6DExecutionReceipt> = {},
  ): D6DExecutionReceipt => ({
    schema: "rick.tenant-data-migration.d6d-execution.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    authorization: D6D_AUTHORIZATION,
    ledgerPattern: SELECTED_LEDGER_PATTERN,
    d4DesignVersion: D4_MIGRATION_VERSION,
    executedAt,
    status,
    REAL_LEDGER_MIGRATION:
      status === "PASS" || status === "ALREADY_COMPLETE" ? "YES" : "NO",
    AGO_RECORDS_INPUT: 0,
    AGO_RECORDS_OUTPUT: 0,
    AGO_BOUND: 0,
    AGO_LEGACY_UNBOUND: 0,
    UNKNOWN_ROWS_BEFORE: 0,
    UNKNOWN_ROWS_AFTER: 0,
    UNKNOWN_ROWS_REPLAYED: 0,
    UNKNOWN_ROWS_STATE_CHANGED: 0,
    DUPLICATE_KEYS: 0,
    CORRUPT_RECORDS: 0,
    RECORDS_LOST: 0,
    RECORDS_DUPLICATED: 0,
    WORKER_PROCESSED_KEYS_STATUS: "N/A",
    RECOVERY_HISTORY_STATUS: "N/A",
    APPROVAL_CONSUMPTIONS_ROWS: 0,
    APPROVAL_CONSUMPTIONS_MUTATED: "NO",
    D6C_PARTITION_PRESERVED: "N/A",
    SOURCE_HASH: "",
    TARGET_HASH: "",
    IDEMPOTENT_KEY: "",
    OUTPUT_FILES: [],
    detail,
    notes,
    ...extra,
  });

  if (D6D_AUTHORIZATION !== "APPROVED_TI_D6D_LIVE_EXECUTION") {
    return baseReceipt("BLOCKED", "AUTHORIZATION_CONSTANT_MISMATCH");
  }
  if (!isD6DArmed(env)) {
    return baseReceipt("BLOCKED", "NOT_ARMED — set RICK_TI_D6D_LIVE_LEDGER=1");
  }

  if (fs.existsSync(partialMarkerPath(cwd))) {
    return baseReceipt(
      "RECONCILE_REQUIRED",
      "PARTIAL_MARKER_PRESENT — refuse blind retry",
    );
  }

  const agoAbs = path.resolve(cwd, D6D_AGO_LIVE_PATH);
  if (!fs.existsSync(agoAbs)) {
    return baseReceipt("REVALIDATION_REQUIRED", "AGO_SOURCE_MISSING");
  }

  if (simulate === "corrupt_ledger" || input?.injectCorruptAgo) {
    writePartialMarker(cwd, "corrupt_ledger_simulated");
    writeFailureReceipt(cwd, "corrupt_ledger_simulated");
    return baseReceipt("RECONCILE_REQUIRED", "CORRUPT_LEDGER", {
      CORRUPT_RECORDS: 1,
    });
  }

  const sourceHash = hashFileSha256(agoAbs);
  const idempotentKey = buildIdempotentKey(sourceHash);

  if (fs.existsSync(completeMarkerPath(cwd))) {
    const prior = JSON.parse(fs.readFileSync(completeMarkerPath(cwd), "utf8")) as {
      idempotentKey?: string;
      SOURCE_HASH?: string;
    };
    if (
      prior.idempotentKey === idempotentKey ||
      prior.SOURCE_HASH === sourceHash
    ) {
      return baseReceipt("ALREADY_COMPLETE", "IDEMPOTENT_NO_OP", {
        REAL_LEDGER_MIGRATION: "YES",
        SOURCE_HASH: sourceHash,
        IDEMPOTENT_KEY: idempotentKey,
        D6C_PARTITION_PRESERVED: d6cPartitionStillIntact(cwd) ? "YES" : "NO",
      });
    }
    return baseReceipt("REVALIDATION_REQUIRED", "COMPLETE_MARKER_WITH_SOURCE_DRIFT", {
      SOURCE_HASH: sourceHash,
      IDEMPOTENT_KEY: idempotentKey,
    });
  }

  if (simulate === "source_hash_drift" || sourceHash !== expected) {
    return baseReceipt("REVALIDATION_REQUIRED", "SOURCE_HASH_DRIFT", {
      SOURCE_HASH: sourceHash,
      notes: [...notes, `expected=${expected}`, `actual=${sourceHash}`],
    });
  }

  // Prove cross-tenant collision prevention still holds for sample ids
  if (tenantKeysCollide("tenant-a", "tenant-b", "same-raw-key")) {
    return baseReceipt("RECONCILE_REQUIRED", "CROSS_TENANT_KEY_COLLISION_DESIGN_BROKEN");
  }

  let doc: AgoDoc;
  try {
    doc = JSON.parse(fs.readFileSync(agoAbs, "utf8")) as AgoDoc;
  } catch (e) {
    writePartialMarker(cwd, "ago_parse_failed");
    writeFailureReceipt(cwd, String(e));
    return baseReceipt("RECONCILE_REQUIRED", "CORRUPT_LEDGER_PARSE");
  }

  const beforeStats = analyzeAgoDoc(doc);
  const plan = planAgoLedgerMigration(doc);
  if (!plan.ok) {
    writePartialMarker(cwd, plan.reason);
    writeFailureReceipt(cwd, plan.reason);
    return baseReceipt("RECONCILE_REQUIRED", plan.reason, {
      AGO_RECORDS_INPUT: beforeStats.records,
      UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
      DUPLICATE_KEYS: plan.duplicateKeys,
      CORRUPT_RECORDS: plan.corrupt,
    });
  }

  // Durable attempt receipt
  fs.mkdirSync(migrationDir(cwd), { recursive: true });
  writeJsonAtomic(attemptReceiptPath(cwd), {
    schema: "rick.tenant-data-migration.d6d-attempt.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    status: "ATTEMPT",
    sourceHash,
    idempotentKey,
    recordsPlanned: plan.envelopes.length,
    at: executedAt,
  });

  if (simulate === "crash_after_claim") {
    writePartialMarker(cwd, "crash_after_claim");
    writeFailureReceipt(cwd, "crash_after_claim");
    return baseReceipt("RECONCILE_REQUIRED", "CRASH_AFTER_CLAIM", {
      AGO_RECORDS_INPUT: beforeStats.records,
      UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
      SOURCE_HASH: sourceHash,
      IDEMPOTENT_KEY: idempotentKey,
      REAL_LEDGER_MIGRATION: "NO",
    });
  }

  const outAbs = path.resolve(cwd, D6D_AGO_LEGACY_OUT);
  const migratedDoc = {
    schema: "rick.hermes.legacy-unbound.ago-claims.v1",
    tenant_id: null,
    tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
    migrationVersion: D6D_MIGRATION_VERSION,
    d4DesignVersion: D4_MIGRATION_VERSION,
    sourcePath: D6D_AGO_LIVE_PATH,
    sourceHash,
    version: doc.version ?? null,
    rows: plan.envelopes.map((e) => ({
      durableKey: e.durableKey,
      tenant_id: e.tenant_id,
      tenant_binding_status: e.tenant_binding_status,
      // payload is exact original row — state UNKNOWN preserved
      payload: e.payload,
    })),
  };

  if (simulate === "partial_write") {
    // Write truncated/invalid partial output then stop
    atomicWriteFile(outAbs, "{ partial: true\n");
    writePartialMarker(cwd, "partial_write");
    writeFailureReceipt(cwd, "partial_write");
    return baseReceipt("RECONCILE_REQUIRED", "PARTIAL_WRITE", {
      AGO_RECORDS_INPUT: beforeStats.records,
      UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
      SOURCE_HASH: sourceHash,
      IDEMPOTENT_KEY: idempotentKey,
      REAL_LEDGER_MIGRATION: "YES",
      OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
    });
  }

  writeJsonAtomic(outAbs, migratedDoc);

  if (simulate === "crash_after_mutation") {
    writePartialMarker(cwd, "crash_after_mutation");
    writeFailureReceipt(cwd, "crash_after_mutation");
    return baseReceipt("RECONCILE_REQUIRED", "CRASH_AFTER_MUTATION", {
      AGO_RECORDS_INPUT: beforeStats.records,
      UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
      AGO_RECORDS_OUTPUT: plan.envelopes.length,
      SOURCE_HASH: sourceHash,
      IDEMPOTENT_KEY: idempotentKey,
      REAL_LEDGER_MIGRATION: "YES",
      OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
    });
  }

  if (simulate === "unknown_external_effect") {
    writePartialMarker(cwd, "unknown_external_effect");
    writeFailureReceipt(cwd, "unknown_external_effect");
    return baseReceipt("RECONCILE_REQUIRED", "UNKNOWN_EXTERNAL_EFFECT", {
      AGO_RECORDS_INPUT: beforeStats.records,
      UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
      SOURCE_HASH: sourceHash,
      IDEMPOTENT_KEY: idempotentKey,
      REAL_LEDGER_MIGRATION: "YES",
      OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
    });
  }

  if (simulate === "crash_before_receipt") {
    writePartialMarker(cwd, "crash_before_receipt");
    writeFailureReceipt(cwd, "crash_before_receipt");
    return baseReceipt("RECONCILE_REQUIRED", "CRASH_BEFORE_SUCCESS_RECEIPT", {
      AGO_RECORDS_INPUT: beforeStats.records,
      UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
      AGO_RECORDS_OUTPUT: plan.envelopes.length,
      SOURCE_HASH: sourceHash,
      IDEMPOTENT_KEY: idempotentKey,
      REAL_LEDGER_MIGRATION: "YES",
      OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
    });
  }

  // Verify output
  const targetHash = hashFileSha256(outAbs);
  const outDoc = JSON.parse(fs.readFileSync(outAbs, "utf8")) as {
    rows: Array<{ payload: AgoRow; durableKey: string }>;
  };
  const outCount = outDoc.rows.length;
  const lost = beforeStats.records - outCount;
  if (lost !== 0 || outCount !== plan.envelopes.length) {
    writePartialMarker(cwd, `count_mismatch in=${beforeStats.records} out=${outCount}`);
    writeFailureReceipt(cwd, "RECORD_COUNT_MISMATCH");
    return baseReceipt("RECONCILE_REQUIRED", "RECORD_COUNT_MISMATCH", {
      REAL_LEDGER_MIGRATION: "YES",
      AGO_RECORDS_INPUT: beforeStats.records,
      AGO_RECORDS_OUTPUT: outCount,
      RECORDS_LOST: Math.max(0, lost),
      SOURCE_HASH: sourceHash,
      TARGET_HASH: targetHash,
      IDEMPOTENT_KEY: idempotentKey,
      OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
    });
  }

  // UNKNOWN preservation proof
  let unknownAfter = 0;
  let unknownStateChanged = 0;
  let unknownReplayed = 0;
  const beforeByKey = new Map(
    (doc.rows || [])
      .filter((r) => r && typeof r.key === "string")
      .map((r) => [r.key, r] as const),
  );
  for (const row of outDoc.rows) {
    const payload = row.payload;
    if (payload?.state === "UNKNOWN") unknownAfter++;
    const orig = beforeByKey.get(payload.key);
    if (orig?.state === "UNKNOWN") {
      if (payload.state !== "UNKNOWN") unknownStateChanged++;
      // Replay detection: payload must deep-equal original (no extra execution fields)
      if (JSON.stringify(payload) !== JSON.stringify(orig)) {
        // Allow only if somehow wrapped incorrectly — treat mismatch as state/provenance change
        if (payload.state !== orig.state) unknownStateChanged++;
        else {
          // structural change without state change still forbidden for UNKNOWN
          unknownReplayed++;
        }
      }
    }
    if (!row.durableKey.startsWith("legacy-unbound::") && !row.durableKey.startsWith("tenant/")) {
      writePartialMarker(cwd, "invalid_durable_key");
      return baseReceipt("RECONCILE_REQUIRED", "INVALID_DURABLE_KEY");
    }
    // No silent rick bind
    if (row.durableKey.startsWith("tenant/rick::")) {
      writePartialMarker(cwd, "silent_rick_bind");
      return baseReceipt("RECONCILE_REQUIRED", "SILENT_RICK_BIND_FORBIDDEN");
    }
  }

  if (unknownReplayed > 0 || unknownStateChanged > 0 || unknownAfter !== beforeStats.unknown) {
    writePartialMarker(cwd, "unknown_row_integrity_failed");
    writeFailureReceipt(cwd, "UNKNOWN_ROWS_INTEGRITY");
    return baseReceipt("RECONCILE_REQUIRED", "UNKNOWN_ROWS_INTEGRITY", {
      REAL_LEDGER_MIGRATION: "YES",
      AGO_RECORDS_INPUT: beforeStats.records,
      AGO_RECORDS_OUTPUT: outCount,
      UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
      UNKNOWN_ROWS_AFTER: unknownAfter,
      UNKNOWN_ROWS_REPLAYED: unknownReplayed,
      UNKNOWN_ROWS_STATE_CHANGED: unknownStateChanged,
      SOURCE_HASH: sourceHash,
      TARGET_HASH: targetHash,
      IDEMPOTENT_KEY: idempotentKey,
      OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
    });
  }

  // Source must remain unchanged
  if (hashFileSha256(agoAbs) !== sourceHash) {
    writePartialMarker(cwd, "source_mutated_during_write");
    writeFailureReceipt(cwd, "SOURCE_MUTATED");
    return baseReceipt("RECONCILE_REQUIRED", "SOURCE_MUTATED_DURING_WRITE", {
      REAL_LEDGER_MIGRATION: "YES",
      SOURCE_HASH: sourceHash,
    });
  }

  const workersStore = path.resolve(cwd, ".hermes/memory/workers/store.json");
  const workerStatus = fs.existsSync(workersStore) ? "MIGRATED" : "SKIP_ABSENT";
  // If present we'd migrate processedKeys — current design: not present → skip
  if (workerStatus === "MIGRATED") {
    notes.push("workers/store.json present — processedKeys live path not auto-migrated in v1 without keys; treat as RECONCILE if keys found unexpectedly");
    // For safety in v1: if store exists but we didn't implement full processedKeys migrate, fail closed
    writePartialMarker(cwd, "workers_store_present_unhandled");
    return baseReceipt("RECONCILE_REQUIRED", "WORKER_STORE_PRESENT_UNHANDLED", {
      WORKER_PROCESSED_KEYS_STATUS: "MIGRATED",
    });
  }

  const recoveryRoot = path.resolve(cwd, LIVE_LEDGER_PATHS.recovery_history);
  const recoveryStatus =
    fs.existsSync(recoveryRoot) && fs.statSync(recoveryRoot).isDirectory()
      ? "MIGRATED"
      : "SKIP_ABSENT";
  if (recoveryStatus === "MIGRATED") {
    writePartialMarker(cwd, "recovery_present_unhandled");
    return baseReceipt("RECONCILE_REQUIRED", "RECOVERY_PRESENT_UNHANDLED", {
      RECOVERY_HISTORY_STATUS: "MIGRATED",
    });
  }

  const approvalRows = countApprovalRows(cwd);
  if (approvalRows > 0) {
    writePartialMarker(cwd, "approval_rows_present_unhandled");
    return baseReceipt("RECONCILE_REQUIRED", "APPROVAL_ROWS_PRESENT_UNHANDLED", {
      APPROVAL_CONSUMPTIONS_ROWS: approvalRows,
    });
  }

  const d6cPreserved = d6cPartitionStillIntact(cwd) ? "YES" : "NO";
  if (d6cPreserved !== "YES") {
    writePartialMarker(cwd, "d6c_partition_broken");
    return baseReceipt("RECONCILE_REQUIRED", "D6C_PARTITION_NOT_PRESERVED", {
      D6C_PARTITION_PRESERVED: "NO",
    });
  }

  // Success receipt + completion markers
  writeJsonAtomic(successReceiptPath(cwd), {
    schema: "rick.tenant-data-migration.d6d-success.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    status: "SUCCESS",
    sourceHash,
    targetHash,
    idempotentKey,
    records: outCount,
    at: executedAt,
  });

  writeJsonAtomic(ledgerVersionPath(cwd), {
    schema: "hermes.tenant-ledger.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    d4DesignVersion: D4_MIGRATION_VERSION,
    status: "LEDGER_REPARTITIONED",
    completedAt: executedAt,
  });

  const complete = {
    schema: "rick.tenant-data-migration.d6d-complete.v1",
    migrationVersion: D6D_MIGRATION_VERSION,
    authorization: D6D_AUTHORIZATION,
    status: "PASS",
    completedAt: executedAt,
    idempotentKey,
    SOURCE_HASH: sourceHash,
    TARGET_HASH: targetHash,
    OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
    AGO_RECORDS_INPUT: beforeStats.records,
    AGO_RECORDS_OUTPUT: outCount,
    AGO_BOUND: plan.bound,
    AGO_LEGACY_UNBOUND: plan.legacy,
    UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
    UNKNOWN_ROWS_AFTER: unknownAfter,
    UNKNOWN_ROWS_REPLAYED: 0,
    UNKNOWN_ROWS_STATE_CHANGED: 0,
    WORKER_PROCESSED_KEYS_STATUS: workerStatus,
    RECOVERY_HISTORY_STATUS: recoveryStatus,
    APPROVAL_CONSUMPTIONS_ROWS: approvalRows,
    APPROVAL_CONSUMPTIONS_MUTATED: "NO",
    D6C_PARTITION_PRESERVED: d6cPreserved,
    TENANT_ISOLATION_VERIFIED: "NO",
    TI_D6E_STATUS: "NOT_AUTHORIZED",
  };
  writeJsonAtomic(completeMarkerPath(cwd), complete);

  return baseReceipt("PASS", "D6D_LIVE_LEDGER_MIGRATION_COMPLETE", {
    REAL_LEDGER_MIGRATION: "YES",
    AGO_RECORDS_INPUT: beforeStats.records,
    AGO_RECORDS_OUTPUT: outCount,
    AGO_BOUND: plan.bound,
    AGO_LEGACY_UNBOUND: plan.legacy,
    UNKNOWN_ROWS_BEFORE: beforeStats.unknown,
    UNKNOWN_ROWS_AFTER: unknownAfter,
    UNKNOWN_ROWS_REPLAYED: 0,
    UNKNOWN_ROWS_STATE_CHANGED: 0,
    DUPLICATE_KEYS: 0,
    CORRUPT_RECORDS: 0,
    RECORDS_LOST: 0,
    RECORDS_DUPLICATED: 0,
    WORKER_PROCESSED_KEYS_STATUS: workerStatus,
    RECOVERY_HISTORY_STATUS: recoveryStatus,
    APPROVAL_CONSUMPTIONS_ROWS: approvalRows,
    APPROVAL_CONSUMPTIONS_MUTATED: "NO",
    D6C_PARTITION_PRESERVED: d6cPreserved,
    SOURCE_HASH: sourceHash,
    TARGET_HASH: targetHash,
    IDEMPOTENT_KEY: idempotentKey,
    OUTPUT_FILES: [D6D_AGO_LEGACY_OUT],
  });
}

/** Stale idempotency key detection helper for harness. */
export function isStaleIdempotentKey(
  completeMarker: { idempotentKey?: string; SOURCE_HASH?: string },
  currentSourceHash: string,
): boolean {
  const current = buildIdempotentKey(currentSourceHash);
  if (completeMarker.idempotentKey && completeMarker.idempotentKey !== current) {
    return true;
  }
  if (completeMarker.SOURCE_HASH && completeMarker.SOURCE_HASH !== currentSourceHash) {
    return true;
  }
  return false;
}

export { buildIdempotentKey };
