/**
 * TI-D6E — Historical ownership reconciliation / provenance application
 * (APPROVED_TI_D6E_LIVE_EXECUTION).
 *
 * Under current packet evidence: TENANT_BIND_MUTATIONS = 0.
 * Applies classification + durable reconciliation receipts only.
 * Does NOT authorize C2B/BOG/TI verified/Multi-Agent/ownership guessing.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  D5_MIGRATION_VERSION,
  PROVEN_BOUND_EVIDENCE_CLASSES,
  INSUFFICIENT_EVIDENCE_CLASSES,
  LEGACY_UNBOUND_POLICY,
} from "./reconcile-design";
import { hashFileSha256 } from "./backup-ops";
import {
  D6D_EXPECTED_AGO_HASH,
  D6D_AGO_LIVE_PATH,
  D6D_AGO_LEGACY_OUT,
  D6D_APP_DB_PATH,
} from "./d6d-ops";

export const D6E_AUTHORIZATION = "APPROVED_TI_D6E_LIVE_EXECUTION" as const;
export const D6E_MIGRATION_VERSION = "d6e-historical-reconcile-v1" as const;
export const D6E_ARM_ENV = "RICK_TI_D6E_LIVE_RECONCILE" as const;

export const D6E_EXPECTED_TOTAL = 851 as const;
export const D6E_EXPECTED_PROVEN = 0 as const;
export const D6E_EXPECTED_LEGACY = 800 as const;
export const D6E_EXPECTED_UNKNOWN = 51 as const;
export const D6E_EXPECTED_AUTO_BINDABLE = 0 as const;

export type D6EClass =
  | "PROVEN_TENANT"
  | "LEGACY_UNBOUND"
  | "AMBIGUOUS"
  | "UNKNOWN_EFFECT"
  | "QUARANTINE_REQUIRED";

export type D6ESimulateHook =
  | "none"
  | "partial_write"
  | "crash_during_mutation"
  | "source_hash_drift"
  | "corrupt_record"
  | "ambiguous_evidence"
  | "conflicting_evidence"
  | "unknown_external_effect";

export type D6ECandidate = {
  component: string;
  path: string;
  recordId: string;
  classification: D6EClass;
  evidenceClasses: string[];
  state?: string;
  contentHash: string;
};

export type D6EInventory = {
  TOTAL_CANDIDATES: number;
  PROVEN_TENANT: number;
  LEGACY_UNBOUND: number;
  AMBIGUOUS: number;
  UNKNOWN_EFFECT: number;
  QUARANTINE_REQUIRED: number;
  AUTO_BINDABLE_RECORDS: number;
  candidates: D6ECandidate[];
  inventoryHash: string;
  agoSourceHash: string | null;
  d6dOutHash: string | null;
  DUPLICATE_KEYS: number;
  CORRUPT_RECORDS: number;
};

export type D6EBackupManifest = {
  schema: "rick.tenant-data-migration.d6e-backup.v1";
  migrationVersion: typeof D6E_MIGRATION_VERSION;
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

export type D6EExecutionReceipt = {
  schema: "rick.tenant-data-migration.d6e-execution.v1";
  migrationVersion: typeof D6E_MIGRATION_VERSION;
  authorization: typeof D6E_AUTHORIZATION;
  d5DesignVersion: typeof D5_MIGRATION_VERSION;
  executedAt: string;
  status:
    | "PASS"
    | "ALREADY_COMPLETE"
    | "RECONCILE_REQUIRED"
    | "REVALIDATION_REQUIRED"
    | "BLOCKED";
  REAL_HISTORICAL_RECONCILE: "YES" | "NO";
  TOTAL_CANDIDATES_BEFORE: number;
  TOTAL_CANDIDATES_AFTER: number;
  PROVEN_TENANT_BEFORE: number;
  PROVEN_TENANT_AFTER: number;
  TENANT_BIND_MUTATIONS: number;
  LEGACY_UNBOUND_BEFORE: number;
  LEGACY_UNBOUND_AFTER: number;
  UNKNOWN_EFFECT_BEFORE: number;
  UNKNOWN_EFFECT_AFTER: number;
  UNKNOWN_ROWS_REPLAYED: number;
  UNKNOWN_ROWS_STATE_CHANGED: number;
  UNKNOWN_ROWS_TENANT_BOUND: number;
  AMBIGUOUS: number;
  QUARANTINE_REQUIRED: number;
  RECORDS_LOST: number;
  RECORDS_DUPLICATED: number;
  D6C_PARTITION_PRESERVED: "YES" | "NO" | "N/A";
  D6D_NAMESPACE_PRESERVED: "YES" | "NO" | "N/A";
  OWNERSHIP_GUESSING: "NO";
  INVENTORY_HASH: string;
  IDEMPOTENT_KEY: string;
  OUTPUT_FILES: string[];
  detail: string;
  notes: string[];
};

function memoryRoot(cwd = process.cwd()): string {
  return path.resolve(cwd, ".hermes/memory");
}

function migrationDir(cwd = process.cwd()): string {
  return path.join(memoryRoot(cwd), "_migration");
}

function completeMarkerPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6e-complete.json");
}

function partialMarkerPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6e-partial.json");
}

function attemptReceiptPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6e-attempt.json");
}

function successReceiptPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6e-success.json");
}

function failureReceiptPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6e-failure.json");
}

function reconcileReceiptPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6e-reconciliation-receipt.json");
}

export function isD6EArmed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[D6E_ARM_ENV] === "1";
}

function atomicWriteFile(target: string, contents: string | Buffer): void {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.tmp-d6e-${process.pid}-${crypto.randomBytes(6).toString("hex")}`,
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
    schema: "rick.tenant-data-migration.d6e-partial.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    status: "RECONCILE_REQUIRED",
    detail,
    at: new Date().toISOString(),
  });
}

function writeFailureReceipt(cwd: string, detail: string): void {
  fs.mkdirSync(migrationDir(cwd), { recursive: true });
  writeJsonAtomic(failureReceiptPath(cwd), {
    schema: "rick.tenant-data-migration.d6e-failure.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    status: "FAILURE",
    detail,
    at: new Date().toISOString(),
  });
}

function shaOf(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

function buildIdempotentKey(inventoryHash: string): string {
  return shaOf(
    JSON.stringify({
      component: "ti-d6e-historical-reconcile",
      inventoryHash,
      migrationVersion: D6E_MIGRATION_VERSION,
    }),
  );
}

function countJsonlRecords(
  abs: string,
): { rows: Array<{ id: string; raw: string; obj: Record<string, unknown> }>; dups: number; corrupt: number } {
  if (!fs.existsSync(abs)) return { rows: [], dups: 0, corrupt: 0 };
  const seen = new Set<string>();
  let dups = 0;
  let corrupt = 0;
  const rows: Array<{ id: string; raw: string; obj: Record<string, unknown> }> = [];
  for (const line of fs.readFileSync(abs, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      const id =
        (typeof obj.id === "string" && obj.id) ||
        (typeof obj.key === "string" && obj.key) ||
        shaOf(line);
      if (seen.has(id)) dups++;
      else seen.add(id);
      rows.push({ id, raw: line, obj });
    } catch {
      corrupt++;
    }
  }
  return { rows, dups, corrupt };
}

function classifyRecord(input: {
  obj: Record<string, unknown>;
  provenBinding?: boolean;
  ambiguous?: boolean;
  conflicting?: boolean;
  corrupt?: boolean;
}): { classification: D6EClass; evidenceClasses: string[] } {
  if (input.corrupt) {
    return { classification: "QUARANTINE_REQUIRED", evidenceClasses: ["CORRUPT"] };
  }
  if (input.conflicting || input.ambiguous) {
    return {
      classification: input.conflicting ? "AMBIGUOUS" : "AMBIGUOUS",
      evidenceClasses: ["CONFLICTING_OR_AMBIGUOUS"],
    };
  }
  const payload =
    input.obj.payload && typeof input.obj.payload === "object"
      ? (input.obj.payload as Record<string, unknown>)
      : input.obj;
  if (payload.state === "UNKNOWN") {
    return {
      classification: "UNKNOWN_EFFECT",
      evidenceClasses: ["UNKNOWN_EFFECT_STATE"],
    };
  }
  // Proven only when harness injects provenBinding with explicit D5 class
  if (input.provenBinding === true) {
    return {
      classification: "PROVEN_TENANT",
      evidenceClasses: ["EXPLICIT_TENANT_FIELD_WITH_DURABLE_PROVENANCE"],
    };
  }
  // Insufficient: missing tenant, location, etc. — never auto-bind
  const tid = (input.obj.tenant_id ??
    input.obj.tenantId ??
    payload.tenant_id ??
    payload.tenantId ??
    null) as string | null;
  if (tid != null && tid !== "" && input.provenBinding !== true) {
    // Claimed but unproven → still LEGACY_UNBOUND (no guessing)
    return {
      classification: "LEGACY_UNBOUND",
      evidenceClasses: ["INSUFFICIENT_CLAIMED_WITHOUT_PROOF", ...INSUFFICIENT_EVIDENCE_CLASSES.slice(0, 3)],
    };
  }
  return {
    classification: "LEGACY_UNBOUND",
    evidenceClasses: ["MISSING_TENANT_FIELD", "FILE_LOCATION_ALONE"],
  };
}

/**
 * Deterministic inventory of D6E candidates (D6C legacy + D6D AGO envelopes).
 * Does not double-count AGO source.
 */
export function inventoryD6ECandidates(input?: {
  cwd?: string;
  injectProvenIds?: string[];
  injectAmbiguousIds?: string[];
  injectConflictIds?: string[];
  injectCorrupt?: boolean;
}): D6EInventory {
  const cwd = input?.cwd ?? process.cwd();
  const candidates: D6ECandidate[] = [];
  let dups = 0;
  let corrupt = 0;

  const jsonlSurfaces: Array<{ component: string; rel: string }> = [
    {
      component: "hermes_execution_events_legacy",
      rel: ".hermes/memory/legacy-unbound/execution/events.jsonl",
    },
    {
      component: "hermes_software_factory_events_legacy",
      rel: ".hermes/memory/legacy-unbound/software-factory/events.jsonl",
    },
    {
      component: "hermes_workers_events_legacy",
      rel: ".hermes/memory/legacy-unbound/workers/events.jsonl",
    },
  ];

  for (const s of jsonlSurfaces) {
    const abs = path.resolve(cwd, s.rel);
    const { rows, dups: d, corrupt: c } = countJsonlRecords(abs);
    dups += d;
    corrupt += c;
    if (input?.injectCorrupt && s.component === "hermes_execution_events_legacy") {
      corrupt += 1;
      candidates.push({
        component: s.component,
        path: s.rel,
        recordId: "__corrupt__",
        classification: "QUARANTINE_REQUIRED",
        evidenceClasses: ["CORRUPT"],
        contentHash: "corrupt",
      });
    }
    for (const row of rows) {
      const proven = input?.injectProvenIds?.includes(row.id) === true;
      const ambiguous = input?.injectAmbiguousIds?.includes(row.id) === true;
      const conflicting = input?.injectConflictIds?.includes(row.id) === true;
      const cls = classifyRecord({
        obj: row.obj,
        provenBinding: proven,
        ambiguous,
        conflicting,
      });
      candidates.push({
        component: s.component,
        path: s.rel,
        recordId: row.id,
        classification: cls.classification,
        evidenceClasses: cls.evidenceClasses,
        state: typeof row.obj.state === "string" ? row.obj.state : undefined,
        contentHash: shaOf(row.raw),
      });
    }
  }

  const storeSurfaces: Array<{ component: string; rel: string; key: string }> = [
    {
      component: "hermes_execution_store_legacy",
      rel: ".hermes/memory/legacy-unbound/execution/store.json",
      key: "records",
    },
    {
      component: "hermes_software_factory_store_legacy",
      rel: ".hermes/memory/legacy-unbound/software-factory/store.json",
      key: "records",
    },
  ];

  for (const s of storeSurfaces) {
    const abs = path.resolve(cwd, s.rel);
    if (!fs.existsSync(abs)) continue;
    const doc = JSON.parse(fs.readFileSync(abs, "utf8")) as Record<string, unknown>;
    const rows = Array.isArray(doc[s.key]) ? (doc[s.key] as unknown[]) : [];
    const seen = new Set<string>();
    for (const r of rows) {
      if (!r || typeof r !== "object") {
        corrupt++;
        continue;
      }
      const obj = r as Record<string, unknown>;
      const id =
        (typeof obj.id === "string" && obj.id) ||
        (typeof obj.key === "string" && obj.key) ||
        shaOf(JSON.stringify(obj));
      if (seen.has(id)) dups++;
      else seen.add(id);
      const proven = input?.injectProvenIds?.includes(id) === true;
      const ambiguous = input?.injectAmbiguousIds?.includes(id) === true;
      const conflicting = input?.injectConflictIds?.includes(id) === true;
      const cls = classifyRecord({
        obj,
        provenBinding: proven,
        ambiguous,
        conflicting,
      });
      candidates.push({
        component: s.component,
        path: s.rel,
        recordId: id,
        classification: cls.classification,
        evidenceClasses: cls.evidenceClasses,
        contentHash: shaOf(JSON.stringify(obj)),
      });
    }
  }

  // D6D AGO envelopes
  const agoOutRel = D6D_AGO_LEGACY_OUT;
  const agoOutAbs = path.resolve(cwd, agoOutRel);
  if (fs.existsSync(agoOutAbs)) {
    const doc = JSON.parse(fs.readFileSync(agoOutAbs, "utf8")) as {
      rows?: Array<Record<string, unknown>>;
    };
    const seen = new Set<string>();
    for (const row of doc.rows || []) {
      const payload =
        row.payload && typeof row.payload === "object"
          ? (row.payload as Record<string, unknown>)
          : {};
      const id =
        (typeof row.durableKey === "string" && row.durableKey) ||
        (typeof payload.key === "string" && `legacy-unbound::${payload.key}`) ||
        shaOf(JSON.stringify(row));
      if (seen.has(id)) dups++;
      else seen.add(id);
      const proven = input?.injectProvenIds?.includes(id) === true;
      const ambiguous = input?.injectAmbiguousIds?.includes(id) === true;
      const conflicting = input?.injectConflictIds?.includes(id) === true;
      const cls = classifyRecord({
        obj: row,
        provenBinding: proven,
        ambiguous,
        conflicting,
      });
      // Force UNKNOWN_EFFECT when payload.state is UNKNOWN (even if proven inject —
      // effect class wins for UNKNOWN rows unless harness explicitly overrides)
      let classification = cls.classification;
      // Ambiguous/conflict fail-closed takes precedence over effect class
      if (ambiguous || conflicting) {
        classification = "AMBIGUOUS";
      } else if (payload.state === "UNKNOWN" && !proven) {
        classification = "UNKNOWN_EFFECT";
      } else if (payload.state === "UNKNOWN" && proven) {
        // Proven ownership ≠ effect resolution; keep UNKNOWN_EFFECT for effect,
        // but authorization forbids using new proven for bind under live — inventory
        // still reports PROVEN only when proven inject without UNKNOWN, or separate.
        // Per packet: UNKNOWN_EFFECT is exclusive class for these 51.
        classification = "UNKNOWN_EFFECT";
      }
      candidates.push({
        component: "ago_durable_ledger_d6d_legacy",
        path: agoOutRel,
        recordId: id,
        classification,
        evidenceClasses:
          classification === "UNKNOWN_EFFECT"
            ? ["UNKNOWN_EFFECT_STATE"]
            : cls.evidenceClasses,
        state: typeof payload.state === "string" ? payload.state : undefined,
        contentHash: shaOf(JSON.stringify(row)),
      });
    }
  }

  candidates.sort((a, b) =>
    `${a.component}:${a.recordId}`.localeCompare(`${b.component}:${b.recordId}`),
  );

  let PROVEN_TENANT = 0;
  let LEGACY_UNBOUND = 0;
  let AMBIGUOUS = 0;
  let UNKNOWN_EFFECT = 0;
  let QUARANTINE_REQUIRED = 0;
  for (const c of candidates) {
    if (c.classification === "PROVEN_TENANT") PROVEN_TENANT++;
    else if (c.classification === "LEGACY_UNBOUND") LEGACY_UNBOUND++;
    else if (c.classification === "AMBIGUOUS") AMBIGUOUS++;
    else if (c.classification === "UNKNOWN_EFFECT") UNKNOWN_EFFECT++;
    else if (c.classification === "QUARANTINE_REQUIRED") QUARANTINE_REQUIRED++;
  }

  const agoSrcAbs = path.resolve(cwd, D6D_AGO_LIVE_PATH);
  const inventoryHash = shaOf(
    JSON.stringify(
      candidates.map((c) => ({
        c: c.component,
        id: c.recordId,
        class: c.classification,
        h: c.contentHash,
      })),
    ),
  );

  return {
    TOTAL_CANDIDATES: candidates.length,
    PROVEN_TENANT,
    LEGACY_UNBOUND,
    AMBIGUOUS,
    UNKNOWN_EFFECT,
    QUARANTINE_REQUIRED,
    AUTO_BINDABLE_RECORDS: 0, // never auto-bind under D5 without human acceptance path
    candidates,
    inventoryHash,
    agoSourceHash: fs.existsSync(agoSrcAbs) ? hashFileSha256(agoSrcAbs) : null,
    d6dOutHash: fs.existsSync(agoOutAbs) ? hashFileSha256(agoOutAbs) : null,
    DUPLICATE_KEYS: dups,
    CORRUPT_RECORDS: corrupt,
  };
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
  return true;
}

function d6dNamespaceStillIntact(cwd: string): boolean {
  const complete = path.join(cwd, ".hermes/memory/_migration/d6d-complete.json");
  if (!fs.existsSync(complete)) return false;
  const out = path.resolve(cwd, D6D_AGO_LEGACY_OUT);
  if (!fs.existsSync(out)) return false;
  const marker = JSON.parse(fs.readFileSync(complete, "utf8")) as {
    TARGET_HASH?: string;
    SOURCE_HASH?: string;
  };
  if (marker.TARGET_HASH && hashFileSha256(out) !== marker.TARGET_HASH) return false;
  const src = path.resolve(cwd, D6D_AGO_LIVE_PATH);
  if (marker.SOURCE_HASH && fs.existsSync(src) && hashFileSha256(src) !== marker.SOURCE_HASH) {
    return false;
  }
  // No silent tenant/rick binds in output
  const doc = JSON.parse(fs.readFileSync(out, "utf8")) as {
    rows?: Array<{ durableKey?: string; payload?: { state?: string } }>;
  };
  for (const row of doc.rows || []) {
    if (String(row.durableKey || "").startsWith("tenant/rick::")) return false;
  }
  return true;
}

export function createD6EReconcileBackup(input: {
  backupRoot: string;
  cwd?: string;
}):
  | { ok: true; status: "BACKUP_VERIFIED"; manifest: D6EBackupManifest }
  | {
      ok: false;
      status: "FAILED" | "BLOCKED";
      reason: string;
      manifest: D6EBackupManifest | null;
    } {
  const cwd = input.cwd ?? process.cwd();
  const createdAt = new Date().toISOString();
  fs.mkdirSync(input.backupRoot, { recursive: true });
  const records: D6EBackupManifest["records"] = [];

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

  for (const rel of [D6D_AGO_LIVE_PATH, D6D_APP_DB_PATH, ".hermes/memory/workers/store.json"]) {
    const abs = path.resolve(cwd, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) copyFileRecord(rel, abs);
  }
  walkDir(path.resolve(cwd, ".hermes/memory/legacy-unbound"), ".hermes/memory/legacy-unbound");
  walkDir(path.resolve(cwd, ".hermes/memory/tenants"), ".hermes/memory/tenants");
  walkDir(path.resolve(cwd, ".hermes/memory/_migration"), ".hermes/memory/_migration");
  walkDir(path.resolve(cwd, ".hermes/development/recovery"), ".hermes/development/recovery");

  if (records.length === 0) {
    return { ok: false, status: "BLOCKED", reason: "NO_SOURCE_FILES", manifest: null };
  }
  if (records.some((r) => !r.CHECKSUM_MATCH)) {
    const manifest: D6EBackupManifest = {
      schema: "rick.tenant-data-migration.d6e-backup.v1",
      migrationVersion: D6E_MIGRATION_VERSION,
      createdAt,
      backupRoot: input.backupRoot,
      status: "FAILED",
      records,
    };
    writeJsonAtomic(path.join(input.backupRoot, "D6E_BACKUP_MANIFEST.json"), manifest);
    return { ok: false, status: "FAILED", reason: "CHECKSUM_MISMATCH", manifest };
  }
  const manifest: D6EBackupManifest = {
    schema: "rick.tenant-data-migration.d6e-backup.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    createdAt,
    backupRoot: input.backupRoot,
    status: "BACKUP_VERIFIED",
    records,
  };
  writeJsonAtomic(path.join(input.backupRoot, "D6E_BACKUP_MANIFEST.json"), manifest);
  return { ok: true, status: "BACKUP_VERIFIED", manifest };
}

export function restoreD6EBackupToIsolatedCopy(input: {
  backupRoot: string;
  restoreRoot: string;
  cwd?: string;
}): { ok: true; restored: number } | { ok: false; reason: string } {
  const cwd = input.cwd ?? process.cwd();
  const manifestPath = path.join(input.backupRoot, "D6E_BACKUP_MANIFEST.json");
  if (!fs.existsSync(manifestPath)) return { ok: false, reason: "MISSING_MANIFEST" };
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as D6EBackupManifest;
  if (manifest.status !== "BACKUP_VERIFIED") {
    return { ok: false, reason: "BACKUP_NOT_VERIFIED" };
  }
  const liveMem = path.resolve(cwd, ".hermes/memory");
  const liveCc = path.resolve(cwd, "control-center/data");
  const processLiveMem = path.resolve(process.cwd(), ".hermes/memory");
  const processLiveCc = path.resolve(process.cwd(), "control-center/data");
  const restoreAbs = path.resolve(input.restoreRoot);
  const under = (root: string) =>
    restoreAbs === root || restoreAbs.startsWith(root + path.sep);
  if (
    under(liveMem) ||
    under(liveCc) ||
    under(processLiveMem) ||
    under(processLiveCc)
  ) {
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

/**
 * Live D6E reconciliation. Default: 0 tenant binds under current evidence.
 * If inventory finds PROVEN_TENANT > 0 without harnessAllowProvenBind → REVALIDATION_REQUIRED.
 */
export function executeD6ELiveReconciliation(input?: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  expectedInventoryHash?: string;
  expectedTotal?: number;
  expectedProven?: number;
  expectedUnknown?: number;
  simulate?: D6ESimulateHook;
  /** Harness-only: allow proven bind path for fixture test #1 */
  harnessAllowProvenBind?: boolean;
  injectProvenIds?: string[];
  injectAmbiguousIds?: string[];
  injectConflictIds?: string[];
}): D6EExecutionReceipt {
  const cwd = input?.cwd ?? process.cwd();
  const env = input?.env ?? process.env;
  const simulate = input?.simulate ?? "none";
  const notes: string[] = [];
  const executedAt = new Date().toISOString();

  const baseReceipt = (
    status: D6EExecutionReceipt["status"],
    detail: string,
    extra: Partial<D6EExecutionReceipt> = {},
  ): D6EExecutionReceipt => ({
    schema: "rick.tenant-data-migration.d6e-execution.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    authorization: D6E_AUTHORIZATION,
    d5DesignVersion: D5_MIGRATION_VERSION,
    executedAt,
    status,
    REAL_HISTORICAL_RECONCILE:
      status === "PASS" || status === "ALREADY_COMPLETE" ? "YES" : "NO",
    TOTAL_CANDIDATES_BEFORE: 0,
    TOTAL_CANDIDATES_AFTER: 0,
    PROVEN_TENANT_BEFORE: 0,
    PROVEN_TENANT_AFTER: 0,
    TENANT_BIND_MUTATIONS: 0,
    LEGACY_UNBOUND_BEFORE: 0,
    LEGACY_UNBOUND_AFTER: 0,
    UNKNOWN_EFFECT_BEFORE: 0,
    UNKNOWN_EFFECT_AFTER: 0,
    UNKNOWN_ROWS_REPLAYED: 0,
    UNKNOWN_ROWS_STATE_CHANGED: 0,
    UNKNOWN_ROWS_TENANT_BOUND: 0,
    AMBIGUOUS: 0,
    QUARANTINE_REQUIRED: 0,
    RECORDS_LOST: 0,
    RECORDS_DUPLICATED: 0,
    D6C_PARTITION_PRESERVED: "N/A",
    D6D_NAMESPACE_PRESERVED: "N/A",
    OWNERSHIP_GUESSING: "NO",
    INVENTORY_HASH: "",
    IDEMPOTENT_KEY: "",
    OUTPUT_FILES: [],
    detail,
    notes,
    ...extra,
  });

  if (D6E_AUTHORIZATION !== "APPROVED_TI_D6E_LIVE_EXECUTION") {
    return baseReceipt("BLOCKED", "AUTHORIZATION_CONSTANT_MISMATCH");
  }
  if (!isD6EArmed(env)) {
    return baseReceipt("BLOCKED", "NOT_ARMED — set RICK_TI_D6E_LIVE_RECONCILE=1");
  }
  if (fs.existsSync(partialMarkerPath(cwd))) {
    return baseReceipt(
      "RECONCILE_REQUIRED",
      "PARTIAL_MARKER_PRESENT — refuse blind retry",
    );
  }

  if (simulate === "source_hash_drift") {
    return baseReceipt("REVALIDATION_REQUIRED", "SOURCE_HASH_DRIFT");
  }

  const inv = inventoryD6ECandidates({
    cwd,
    injectProvenIds: input?.injectProvenIds,
    injectAmbiguousIds: input?.injectAmbiguousIds,
    injectConflictIds: input?.injectConflictIds,
    injectCorrupt: simulate === "corrupt_record",
  });

  if (simulate === "ambiguous_evidence" || inv.AMBIGUOUS > 0) {
    if (simulate === "ambiguous_evidence" || !input?.harnessAllowProvenBind) {
      writePartialMarker(cwd, "ambiguous_evidence");
      writeFailureReceipt(cwd, "AMBIGUOUS");
      return baseReceipt("RECONCILE_REQUIRED", "AMBIGUOUS_EVIDENCE", {
        TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
        AMBIGUOUS: Math.max(inv.AMBIGUOUS, 1),
        INVENTORY_HASH: inv.inventoryHash,
      });
    }
  }

  if (simulate === "conflicting_evidence") {
    writePartialMarker(cwd, "conflicting_evidence");
    writeFailureReceipt(cwd, "CONFLICTING");
    return baseReceipt("RECONCILE_REQUIRED", "CONFLICTING_EVIDENCE", {
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      AMBIGUOUS: 1,
      INVENTORY_HASH: inv.inventoryHash,
    });
  }

  if (simulate === "corrupt_record" || inv.QUARANTINE_REQUIRED > 0) {
    writePartialMarker(cwd, "corrupt_or_quarantine");
    writeFailureReceipt(cwd, "QUARANTINE_REQUIRED");
    return baseReceipt("RECONCILE_REQUIRED", "QUARANTINE_REQUIRED", {
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      QUARANTINE_REQUIRED: Math.max(inv.QUARANTINE_REQUIRED, 1),
      INVENTORY_HASH: inv.inventoryHash,
    });
  }

  if (inv.DUPLICATE_KEYS > 0 || inv.CORRUPT_RECORDS > 0) {
    writePartialMarker(cwd, "dup_or_corrupt");
    return baseReceipt("RECONCILE_REQUIRED", "DUPLICATE_OR_CORRUPT", {
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      RECORDS_DUPLICATED: inv.DUPLICATE_KEYS,
    });
  }

  // New proven evidence on live path → revalidation (do not bind under this auth)
  if (inv.PROVEN_TENANT > 0 && !input?.harnessAllowProvenBind) {
    return baseReceipt("REVALIDATION_REQUIRED", "NEW_PROVEN_TENANT_EVIDENCE", {
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      PROVEN_TENANT_BEFORE: inv.PROVEN_TENANT,
      INVENTORY_HASH: inv.inventoryHash,
      notes: [
        ...notes,
        "Do not bind under this authorization — prepare new human decision packet",
      ],
    });
  }

  // Expected packet counts for live (when not harness-injecting)
  if (
    !input?.harnessAllowProvenBind &&
    !input?.injectProvenIds &&
    !input?.injectAmbiguousIds
  ) {
    const expTotal = input?.expectedTotal ?? D6E_EXPECTED_TOTAL;
    const expProven = input?.expectedProven ?? D6E_EXPECTED_PROVEN;
    const expUnknown = input?.expectedUnknown ?? D6E_EXPECTED_UNKNOWN;
    if (
      inv.TOTAL_CANDIDATES !== expTotal ||
      inv.PROVEN_TENANT !== expProven ||
      inv.UNKNOWN_EFFECT !== expUnknown
    ) {
      return baseReceipt("REVALIDATION_REQUIRED", "INVENTORY_COUNT_DRIFT", {
        TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
        PROVEN_TENANT_BEFORE: inv.PROVEN_TENANT,
        UNKNOWN_EFFECT_BEFORE: inv.UNKNOWN_EFFECT,
        INVENTORY_HASH: inv.inventoryHash,
        notes: [
          ...notes,
          `expected total=${expTotal} proven=${expProven} unknown=${expUnknown}`,
        ],
      });
    }
    if (inv.agoSourceHash && inv.agoSourceHash !== D6D_EXPECTED_AGO_HASH) {
      return baseReceipt("REVALIDATION_REQUIRED", "AGO_SOURCE_HASH_DRIFT", {
        INVENTORY_HASH: inv.inventoryHash,
      });
    }
  }

  const idempotentKey = buildIdempotentKey(inv.inventoryHash);

  if (fs.existsSync(completeMarkerPath(cwd))) {
    const prior = JSON.parse(fs.readFileSync(completeMarkerPath(cwd), "utf8")) as {
      idempotentKey?: string;
      INVENTORY_HASH?: string;
    };
    if (
      prior.idempotentKey === idempotentKey ||
      prior.INVENTORY_HASH === inv.inventoryHash
    ) {
      return baseReceipt("ALREADY_COMPLETE", "IDEMPOTENT_NO_OP", {
        REAL_HISTORICAL_RECONCILE: "YES",
        TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
        TOTAL_CANDIDATES_AFTER: inv.TOTAL_CANDIDATES,
        LEGACY_UNBOUND_BEFORE: inv.LEGACY_UNBOUND,
        LEGACY_UNBOUND_AFTER: inv.LEGACY_UNBOUND,
        UNKNOWN_EFFECT_BEFORE: inv.UNKNOWN_EFFECT,
        UNKNOWN_EFFECT_AFTER: inv.UNKNOWN_EFFECT,
        INVENTORY_HASH: inv.inventoryHash,
        IDEMPOTENT_KEY: idempotentKey,
        D6C_PARTITION_PRESERVED: d6cPartitionStillIntact(cwd) ? "YES" : "NO",
        D6D_NAMESPACE_PRESERVED: d6dNamespaceStillIntact(cwd) ? "YES" : "NO",
      });
    }
    return baseReceipt("REVALIDATION_REQUIRED", "COMPLETE_MARKER_WITH_INVENTORY_DRIFT", {
      INVENTORY_HASH: inv.inventoryHash,
      IDEMPOTENT_KEY: idempotentKey,
    });
  }

  // Attempt receipt
  fs.mkdirSync(migrationDir(cwd), { recursive: true });
  writeJsonAtomic(attemptReceiptPath(cwd), {
    schema: "rick.tenant-data-migration.d6e-attempt.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    status: "ATTEMPT",
    inventoryHash: inv.inventoryHash,
    idempotentKey,
    totals: {
      TOTAL: inv.TOTAL_CANDIDATES,
      PROVEN: inv.PROVEN_TENANT,
      LEGACY: inv.LEGACY_UNBOUND,
      UNKNOWN: inv.UNKNOWN_EFFECT,
    },
    at: executedAt,
  });

  if (simulate === "crash_during_mutation") {
    writePartialMarker(cwd, "crash_during_mutation");
    writeFailureReceipt(cwd, "crash_during_mutation");
    return baseReceipt("RECONCILE_REQUIRED", "CRASH_DURING_MUTATION", {
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      INVENTORY_HASH: inv.inventoryHash,
      IDEMPOTENT_KEY: idempotentKey,
    });
  }

  // Snapshot UNKNOWN payloads for preservation proof
  const agoOutAbs = path.resolve(cwd, D6D_AGO_LEGACY_OUT);
  const beforeAgo = fs.existsSync(agoOutAbs)
    ? (JSON.parse(fs.readFileSync(agoOutAbs, "utf8")) as {
        rows: Array<{ durableKey?: string; payload?: Record<string, unknown> }>;
      })
    : { rows: [] };
  const unknownBefore = beforeAgo.rows.filter((r) => r.payload?.state === "UNKNOWN");

  let tenantBindMutations = 0;

  // Harness-only proven bind path
  if (input?.harnessAllowProvenBind && inv.PROVEN_TENANT > 0) {
    for (const c of inv.candidates.filter((x) => x.classification === "PROVEN_TENANT")) {
      const dest = path.join(
        cwd,
        `.hermes/memory/tenants/harness-proven/${c.component.replace(/\//g, "_")}/${c.recordId}.json`,
      );
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      writeJsonAtomic(dest, {
        schema: "rick.d6e.proven-bind.fixture.v1",
        durableKey: `tenant/harness-proven::${c.recordId}`,
        tenant_id: "harness-proven",
        source: c,
        note: "HARNESS_ONLY — not used in live D6E under current authorization",
      });
      tenantBindMutations++;
    }
  }

  if (simulate === "partial_write") {
    atomicWriteFile(reconcileReceiptPath(cwd), "{ partial: true\n");
    writePartialMarker(cwd, "partial_write");
    writeFailureReceipt(cwd, "partial_write");
    return baseReceipt("RECONCILE_REQUIRED", "PARTIAL_WRITE", {
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      INVENTORY_HASH: inv.inventoryHash,
      IDEMPOTENT_KEY: idempotentKey,
      REAL_HISTORICAL_RECONCILE: "YES",
      OUTPUT_FILES: [".hermes/memory/_migration/d6e-reconciliation-receipt.json"],
    });
  }

  if (simulate === "unknown_external_effect") {
    writePartialMarker(cwd, "unknown_external_effect");
    writeFailureReceipt(cwd, "unknown_external_effect");
    return baseReceipt("RECONCILE_REQUIRED", "UNKNOWN_EXTERNAL_EFFECT", {
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      INVENTORY_HASH: inv.inventoryHash,
      IDEMPOTENT_KEY: idempotentKey,
    });
  }

  // Additive reconciliation receipt (no rewrite of original record bodies)
  const receiptDoc = {
    schema: "rick.tenant-data-migration.d6e-reconciliation-receipt.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    d5DesignVersion: D5_MIGRATION_VERSION,
    authorization: D6E_AUTHORIZATION,
    inventoryHash: inv.inventoryHash,
    idempotentKey,
    completedAt: executedAt,
    TENANT_BIND_MUTATIONS: tenantBindMutations,
    OWNERSHIP_GUESSING: "NO" as const,
    policy: {
      legacyUnbound: LEGACY_UNBOUND_POLICY,
      provenBoundClasses: PROVEN_BOUND_EVIDENCE_CLASSES,
      insufficientClasses: INSUFFICIENT_EVIDENCE_CLASSES,
    },
    totals: {
      TOTAL_CANDIDATES: inv.TOTAL_CANDIDATES,
      PROVEN_TENANT: inv.PROVEN_TENANT,
      LEGACY_UNBOUND: inv.LEGACY_UNBOUND,
      AMBIGUOUS: inv.AMBIGUOUS,
      UNKNOWN_EFFECT: inv.UNKNOWN_EFFECT,
      QUARANTINE_REQUIRED: inv.QUARANTINE_REQUIRED,
      AUTO_BINDABLE_RECORDS: 0,
    },
    // Compact classification index (ids only) — originals untouched
    classifications: inv.candidates.map((c) => ({
      component: c.component,
      recordId: c.recordId,
      classification: c.classification,
      contentHash: c.contentHash,
      evidenceClasses: c.evidenceClasses,
    })),
  };
  writeJsonAtomic(reconcileReceiptPath(cwd), receiptDoc);

  // Verify AGO UNKNOWN preservation (source files untouched)
  const afterAgo = fs.existsSync(agoOutAbs)
    ? (JSON.parse(fs.readFileSync(agoOutAbs, "utf8")) as {
        rows: Array<{ durableKey?: string; payload?: Record<string, unknown> }>;
      })
    : { rows: [] };
  const unknownAfter = afterAgo.rows.filter((r) => r.payload?.state === "UNKNOWN");
  let unknownReplayed = 0;
  let unknownStateChanged = 0;
  let unknownTenantBound = 0;
  const beforeByKey = new Map(
    unknownBefore.map((r) => [String(r.durableKey || r.payload?.key), r] as const),
  );
  for (const row of unknownAfter) {
    const key = String(row.durableKey || row.payload?.key);
    const orig = beforeByKey.get(key);
    if (!orig) continue;
    if (row.payload?.state !== "UNKNOWN") unknownStateChanged++;
    if (JSON.stringify(row.payload) !== JSON.stringify(orig.payload)) {
      // any payload change counts as replay/provenance change
      if (row.payload?.state === orig.payload?.state) unknownReplayed++;
      else unknownStateChanged++;
    }
    if (String(row.durableKey || "").startsWith("tenant/")) unknownTenantBound++;
  }
  if (unknownAfter.length !== unknownBefore.length) {
    unknownStateChanged += Math.abs(unknownAfter.length - unknownBefore.length);
  }

  if (
    unknownReplayed > 0 ||
    unknownStateChanged > 0 ||
    unknownTenantBound > 0 ||
    unknownAfter.length !== inv.UNKNOWN_EFFECT
  ) {
    writePartialMarker(cwd, "unknown_integrity_failed");
    writeFailureReceipt(cwd, "UNKNOWN_ROWS_INTEGRITY");
    return baseReceipt("RECONCILE_REQUIRED", "UNKNOWN_ROWS_INTEGRITY", {
      REAL_HISTORICAL_RECONCILE: "YES",
      TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
      UNKNOWN_EFFECT_BEFORE: inv.UNKNOWN_EFFECT,
      UNKNOWN_EFFECT_AFTER: unknownAfter.length,
      UNKNOWN_ROWS_REPLAYED: unknownReplayed,
      UNKNOWN_ROWS_STATE_CHANGED: unknownStateChanged,
      UNKNOWN_ROWS_TENANT_BOUND: unknownTenantBound,
      INVENTORY_HASH: inv.inventoryHash,
      IDEMPOTENT_KEY: idempotentKey,
      OUTPUT_FILES: [".hermes/memory/_migration/d6e-reconciliation-receipt.json"],
    });
  }

  // Cross-tenant leakage check: no tenants/rick created; no durableKey tenant/rick
  const tenantsRick = path.resolve(cwd, ".hermes/memory/tenants/rick");
  if (fs.existsSync(tenantsRick) && !input?.harnessAllowProvenBind) {
    writePartialMarker(cwd, "silent_rick_bind");
    return baseReceipt("RECONCILE_REQUIRED", "SILENT_RICK_BIND_FORBIDDEN");
  }

  const d6cOk = d6cPartitionStillIntact(cwd) ? "YES" : "NO";
  const d6dOk = d6dNamespaceStillIntact(cwd) ? "YES" : "NO";
  if (d6cOk !== "YES" || d6dOk !== "YES") {
    writePartialMarker(cwd, "partition_or_namespace_broken");
    return baseReceipt("RECONCILE_REQUIRED", "D6C_OR_D6D_PRESERVATION_FAILED", {
      D6C_PARTITION_PRESERVED: d6cOk,
      D6D_NAMESPACE_PRESERVED: d6dOk,
    });
  }

  // Verify inventory stable after receipt write
  const afterInv = inventoryD6ECandidates({
    cwd,
    injectProvenIds: input?.injectProvenIds,
  });
  if (
    afterInv.TOTAL_CANDIDATES !== inv.TOTAL_CANDIDATES ||
    afterInv.LEGACY_UNBOUND !== inv.LEGACY_UNBOUND ||
    afterInv.UNKNOWN_EFFECT !== inv.UNKNOWN_EFFECT
  ) {
    writePartialMarker(cwd, "count_mismatch_after");
    return baseReceipt("RECONCILE_REQUIRED", "RECORD_COUNT_MISMATCH", {
      RECORDS_LOST: Math.max(0, inv.TOTAL_CANDIDATES - afterInv.TOTAL_CANDIDATES),
      RECORDS_DUPLICATED: Math.max(0, afterInv.TOTAL_CANDIDATES - inv.TOTAL_CANDIDATES),
    });
  }

  writeJsonAtomic(successReceiptPath(cwd), {
    schema: "rick.tenant-data-migration.d6e-success.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    status: "SUCCESS",
    inventoryHash: inv.inventoryHash,
    idempotentKey,
    tenantBindMutations,
    at: executedAt,
  });

  const complete = {
    schema: "rick.tenant-data-migration.d6e-complete.v1",
    migrationVersion: D6E_MIGRATION_VERSION,
    authorization: D6E_AUTHORIZATION,
    status: "PASS",
    completedAt: executedAt,
    idempotentKey,
    INVENTORY_HASH: inv.inventoryHash,
    TENANT_BIND_MUTATIONS: tenantBindMutations,
    TOTAL_CANDIDATES: inv.TOTAL_CANDIDATES,
    PROVEN_TENANT: inv.PROVEN_TENANT,
    LEGACY_UNBOUND: inv.LEGACY_UNBOUND,
    UNKNOWN_EFFECT: inv.UNKNOWN_EFFECT,
    UNKNOWN_ROWS_REPLAYED: 0,
    UNKNOWN_ROWS_STATE_CHANGED: 0,
    UNKNOWN_ROWS_TENANT_BOUND: 0,
    D6C_PARTITION_PRESERVED: d6cOk,
    D6D_NAMESPACE_PRESERVED: d6dOk,
    OWNERSHIP_GUESSING: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D",
    OUTPUT_FILES: [".hermes/memory/_migration/d6e-reconciliation-receipt.json"],
  };
  writeJsonAtomic(completeMarkerPath(cwd), complete);

  return baseReceipt("PASS", "D6E_LIVE_RECONCILIATION_COMPLETE", {
    REAL_HISTORICAL_RECONCILE: "YES",
    TOTAL_CANDIDATES_BEFORE: inv.TOTAL_CANDIDATES,
    TOTAL_CANDIDATES_AFTER: afterInv.TOTAL_CANDIDATES,
    PROVEN_TENANT_BEFORE: inv.PROVEN_TENANT,
    PROVEN_TENANT_AFTER: afterInv.PROVEN_TENANT,
    TENANT_BIND_MUTATIONS: tenantBindMutations,
    LEGACY_UNBOUND_BEFORE: inv.LEGACY_UNBOUND,
    LEGACY_UNBOUND_AFTER: afterInv.LEGACY_UNBOUND,
    UNKNOWN_EFFECT_BEFORE: inv.UNKNOWN_EFFECT,
    UNKNOWN_EFFECT_AFTER: afterInv.UNKNOWN_EFFECT,
    UNKNOWN_ROWS_REPLAYED: 0,
    UNKNOWN_ROWS_STATE_CHANGED: 0,
    UNKNOWN_ROWS_TENANT_BOUND: 0,
    AMBIGUOUS: 0,
    QUARANTINE_REQUIRED: 0,
    RECORDS_LOST: 0,
    RECORDS_DUPLICATED: 0,
    D6C_PARTITION_PRESERVED: d6cOk,
    D6D_NAMESPACE_PRESERVED: d6dOk,
    INVENTORY_HASH: inv.inventoryHash,
    IDEMPOTENT_KEY: idempotentKey,
    OUTPUT_FILES: [".hermes/memory/_migration/d6e-reconciliation-receipt.json"],
  });
}

export {
  buildIdempotentKey,
  completeMarkerPath,
  reconcileReceiptPath,
};
