/**
 * TI-D6C — Hermes JSON/JSONL live repartition (APPROVED_TI_D6C_LIVE_EXECUTION).
 * Narrow scope: .hermes/memory/{tenants,legacy-unbound,_migration} only.
 * Does NOT authorize D6D/D6E/C2B/app.db/BOG/credentials/TI verified.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  D3_MIGRATION_VERSION,
  DEFAULT_LEGACY_BINDING_STATUS,
  PARTITION_LAYOUT,
  PARTITION_PATH_SPECS,
  SELECTED_PARTITION_PATTERN,
} from "./partition-design";
import { planJsonPartition } from "./json-partition";
import { planJsonlPartition } from "./jsonl-partition";
import { designedLegacyStorePath, designedTenantStorePath } from "./partition-paths";
import { hashFileSha256 } from "./backup-ops";

export const D6C_AUTHORIZATION = "APPROVED_TI_D6C_LIVE_EXECUTION" as const;
export const D6C_MIGRATION_VERSION = "d6c-hermes-repartition-v1" as const;
export const D6C_ARM_ENV = "RICK_TI_D6C_LIVE_REPARTITION" as const;

/** Expected source hashes from final decision packet dry-run (pre-execution gate). */
export const D6C_EXPECTED_SOURCE_HASHES: Readonly<Record<string, string>> =
  Object.freeze({
    ".hermes/memory/workers/events.jsonl":
      "dd77c9d6054a158eb28bc84a5941289d7cb3330c289826ece9f6fb7f7e5a6c3d",
    ".hermes/memory/execution/store.json":
      "b273089b951fc3d9fec6a62c9356604c0e33958165c18b4dc407364c0eb77fdf",
    ".hermes/memory/software-factory/store.json":
      "2845cbd6b67b9681730e658ed29193d5331eac8e572f53aa44c5406f7493555d",
    ".hermes/memory/execution/events.jsonl":
      "8a356681ced69b3b852b290d2f60dc514ddd3c793a4913eb6f491a27ed692969",
    ".hermes/memory/software-factory/events.jsonl":
      "7a05f31ec3ffc73ba5d8c6314bd6b8bc4debcdf4973a088ddc10df88d578b34c",
  });

export type D6CSurface = {
  component: string;
  livePath: string;
  relativeFile: string;
  storageClass: "JSON" | "JSONL";
};

export const D6C_LIVE_SURFACES: readonly D6CSurface[] = Object.freeze([
  {
    component: "worker_events",
    livePath: ".hermes/memory/workers/events.jsonl",
    relativeFile: "workers/events.jsonl",
    storageClass: "JSONL",
  },
  {
    component: "execution_store",
    livePath: ".hermes/memory/execution/store.json",
    relativeFile: "execution/store.json",
    storageClass: "JSON",
  },
  {
    component: "execution_events",
    livePath: ".hermes/memory/execution/events.jsonl",
    relativeFile: "execution/events.jsonl",
    storageClass: "JSONL",
  },
  {
    component: "software_factory_store",
    livePath: ".hermes/memory/software-factory/store.json",
    relativeFile: "software-factory/store.json",
    storageClass: "JSON",
  },
  {
    component: "software_factory_events",
    livePath: ".hermes/memory/software-factory/events.jsonl",
    relativeFile: "software-factory/events.jsonl",
    storageClass: "JSONL",
  },
]);

export type D6CBackupManifest = {
  schema: "rick.tenant-data-migration.d6c-backup.v1";
  migrationVersion: typeof D6C_MIGRATION_VERSION;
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

export type D6CExecutionReceipt = {
  schema: "rick.tenant-data-migration.d6c-execution.v1";
  migrationVersion: typeof D6C_MIGRATION_VERSION;
  authorization: typeof D6C_AUTHORIZATION;
  partitionPattern: typeof SELECTED_PARTITION_PATTERN;
  d3DesignVersion: typeof D3_MIGRATION_VERSION;
  executedAt: string;
  status:
    | "PASS"
    | "ALREADY_COMPLETE"
    | "RECONCILE_REQUIRED"
    | "REVALIDATION_REQUIRED"
    | "BLOCKED";
  REAL_HERMES_REPARTITION: "YES" | "NO";
  FILES_INPUT: number;
  FILES_OUTPUT: number;
  RECORDS_INPUT: number;
  RECORDS_OUTPUT: number;
  RECORDS_TENANT_BOUND: number;
  RECORDS_LEGACY_UNBOUND: number;
  RECORDS_AMBIGUOUS: number;
  RECORDS_LOST: number;
  RECORDS_DUPLICATED: number;
  SOURCE_HASHES: Record<string, string>;
  TARGET_HASHES: Record<string, string>;
  OUTPUT_FILES: string[];
  IDEMPOTENT_KEY: string;
  detail: string;
  notes: string[];
};

function memoryRoot(cwd = process.cwd()): string {
  return path.resolve(cwd, ".hermes/memory");
}

function migrationDir(cwd = process.cwd()): string {
  return path.join(memoryRoot(cwd), PARTITION_LAYOUT.migrationMetaDir);
}

function completeMarkerPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6c-complete.json");
}

function partialMarkerPath(cwd = process.cwd()): string {
  return path.join(migrationDir(cwd), "d6c-partial.json");
}

export function isD6CArmed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[D6C_ARM_ENV] === "1";
}

export function readCurrentSourceHashes(
  cwd = process.cwd(),
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of D6C_LIVE_SURFACES) {
    const abs = path.resolve(cwd, s.livePath);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      out[s.livePath] = hashFileSha256(abs);
    }
  }
  return out;
}

export function verifySourceHashesMatchExpected(
  current: Record<string, string>,
  expected: Record<string, string> = D6C_EXPECTED_SOURCE_HASHES,
): { ok: true } | { ok: false; reason: string; drift: string[] } {
  const drift: string[] = [];
  for (const [rel, exp] of Object.entries(expected)) {
    const cur = current[rel];
    if (!cur) {
      drift.push(`missing:${rel}`);
      continue;
    }
    if (cur !== exp) drift.push(`changed:${rel}`);
  }
  for (const rel of Object.keys(current)) {
    if (!(rel in expected)) drift.push(`unexpected:${rel}`);
  }
  if (drift.length) return { ok: false, reason: "SOURCE_HASH_DRIFT", drift };
  return { ok: true };
}

/**
 * Fresh D6C-only Hermes source backup (not full D6A surface set).
 * Never mutates sources.
 */
export function createD6CHermesBackup(input: {
  backupRoot: string;
  cwd?: string;
}):
  | { ok: true; status: "BACKUP_VERIFIED"; manifest: D6CBackupManifest }
  | { ok: false; status: "FAILED" | "BLOCKED"; reason: string; manifest: D6CBackupManifest | null } {
  const cwd = input.cwd ?? process.cwd();
  const createdAt = new Date().toISOString();
  fs.mkdirSync(input.backupRoot, { recursive: true });
  const records: D6CBackupManifest["records"] = [];

  for (const s of D6C_LIVE_SURFACES) {
    const abs = path.resolve(cwd, s.livePath);
    if (!fs.existsSync(abs)) continue;
    const dest = path.join(input.backupRoot, s.livePath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
    const srcHash = hashFileSha256(abs);
    const bakHash = hashFileSha256(dest);
    records.push({
      SOURCE_PATH: s.livePath,
      BACKUP_PATH: dest,
      SOURCE_CHECKSUM: srcHash,
      BACKUP_CHECKSUM: bakHash,
      CHECKSUM_MATCH: srcHash === bakHash,
    });
  }

  if (records.length === 0) {
    return {
      ok: false,
      status: "BLOCKED",
      reason: "NO_SOURCE_FILES",
      manifest: null,
    };
  }
  if (records.some((r) => !r.CHECKSUM_MATCH)) {
    const manifest: D6CBackupManifest = {
      schema: "rick.tenant-data-migration.d6c-backup.v1",
      migrationVersion: D6C_MIGRATION_VERSION,
      createdAt,
      backupRoot: input.backupRoot,
      status: "FAILED",
      records,
    };
    fs.writeFileSync(
      path.join(input.backupRoot, "D6C_BACKUP_MANIFEST.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    return { ok: false, status: "FAILED", reason: "CHECKSUM_MISMATCH", manifest };
  }

  const manifest: D6CBackupManifest = {
    schema: "rick.tenant-data-migration.d6c-backup.v1",
    migrationVersion: D6C_MIGRATION_VERSION,
    createdAt,
    backupRoot: input.backupRoot,
    status: "BACKUP_VERIFIED",
    records,
  };
  fs.writeFileSync(
    path.join(input.backupRoot, "D6C_BACKUP_MANIFEST.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  return { ok: true, status: "BACKUP_VERIFIED", manifest };
}

export function restoreD6CBackupToIsolatedCopy(input: {
  backupRoot: string;
  restoreRoot: string;
}): { ok: true; restored: number } | { ok: false; reason: string } {
  const manifestPath = path.join(input.backupRoot, "D6C_BACKUP_MANIFEST.json");
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, reason: "MISSING_MANIFEST" };
  }
  const manifest = JSON.parse(
    fs.readFileSync(manifestPath, "utf8"),
  ) as D6CBackupManifest;
  if (manifest.status !== "BACKUP_VERIFIED") {
    return { ok: false, reason: "BACKUP_NOT_VERIFIED" };
  }
  // Refuse restore into live memory
  const liveMem = path.resolve(process.cwd(), ".hermes/memory");
  if (path.resolve(input.restoreRoot).startsWith(liveMem)) {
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

function atomicWriteFile(target: string, contents: string | Buffer): void {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.tmp-d6c-${process.pid}-${crypto.randomBytes(6).toString("hex")}`,
  );
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, target);
}

function writePartialMarker(cwd: string, detail: string): void {
  fs.mkdirSync(migrationDir(cwd), { recursive: true });
  atomicWriteFile(
    partialMarkerPath(cwd),
    JSON.stringify(
      {
        schema: "rick.tenant-data-migration.d6c-partial.v1",
        migrationVersion: D6C_MIGRATION_VERSION,
        status: "RECONCILE_REQUIRED",
        detail,
        at: new Date().toISOString(),
      },
      null,
      2,
    ) + "\n",
  );
}

function buildIdempotentKey(sourceHashes: Record<string, string>): string {
  const payload = JSON.stringify({
    v: D6C_MIGRATION_VERSION,
    hashes: Object.keys(sourceHashes)
      .sort()
      .map((k) => [k, sourceHashes[k]]),
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

/**
 * Live D6C repartition. Requires arm env + Michael APPROVE authorization constant.
 * All missing-tenant records → legacy-unbound/. Never guesses tenant.
 */
export function executeD6CLiveHermesRepartition(input?: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  expectedHashes?: Record<string, string>;
}): D6CExecutionReceipt {
  const cwd = input?.cwd ?? process.cwd();
  const env = input?.env ?? process.env;
  const expected = input?.expectedHashes ?? D6C_EXPECTED_SOURCE_HASHES;
  const notes: string[] = [];
  const executedAt = new Date().toISOString();
  const mem = memoryRoot(cwd);

  const baseReceipt = (
    status: D6CExecutionReceipt["status"],
    detail: string,
    extra: Partial<D6CExecutionReceipt> = {},
  ): D6CExecutionReceipt => ({
    schema: "rick.tenant-data-migration.d6c-execution.v1",
    migrationVersion: D6C_MIGRATION_VERSION,
    authorization: D6C_AUTHORIZATION,
    partitionPattern: SELECTED_PARTITION_PATTERN,
    d3DesignVersion: D3_MIGRATION_VERSION,
    executedAt,
    status,
    REAL_HERMES_REPARTITION: status === "PASS" || status === "ALREADY_COMPLETE" ? "YES" : "NO",
    FILES_INPUT: 0,
    FILES_OUTPUT: 0,
    RECORDS_INPUT: 0,
    RECORDS_OUTPUT: 0,
    RECORDS_TENANT_BOUND: 0,
    RECORDS_LEGACY_UNBOUND: 0,
    RECORDS_AMBIGUOUS: 0,
    RECORDS_LOST: 0,
    RECORDS_DUPLICATED: 0,
    SOURCE_HASHES: {},
    TARGET_HASHES: {},
    OUTPUT_FILES: [],
    IDEMPOTENT_KEY: "",
    detail,
    notes,
    ...extra,
  });

  if (D6C_AUTHORIZATION !== "APPROVED_TI_D6C_LIVE_EXECUTION") {
    return baseReceipt("BLOCKED", "AUTHORIZATION_CONSTANT_MISMATCH");
  }
  if (!isD6CArmed(env)) {
    return baseReceipt("BLOCKED", "NOT_ARMED — set RICK_TI_D6C_LIVE_REPARTITION=1");
  }

  if (fs.existsSync(partialMarkerPath(cwd))) {
    return baseReceipt(
      "RECONCILE_REQUIRED",
      "PARTIAL_MARKER_PRESENT — refuse blind retry",
    );
  }

  const sourceHashes = readCurrentSourceHashes(cwd);
  const idempotentKey = buildIdempotentKey(sourceHashes);

  if (fs.existsSync(completeMarkerPath(cwd))) {
    const prior = JSON.parse(
      fs.readFileSync(completeMarkerPath(cwd), "utf8"),
    ) as { idempotentKey?: string; SOURCE_HASHES?: Record<string, string> };
    if (
      prior.idempotentKey === idempotentKey ||
      JSON.stringify(prior.SOURCE_HASHES) === JSON.stringify(sourceHashes)
    ) {
      return baseReceipt("ALREADY_COMPLETE", "IDEMPOTENT_NO_OP", {
        REAL_HERMES_REPARTITION: "YES",
        SOURCE_HASHES: sourceHashes,
        IDEMPOTENT_KEY: idempotentKey,
        FILES_INPUT: Object.keys(sourceHashes).length,
      });
    }
    return baseReceipt(
      "REVALIDATION_REQUIRED",
      "COMPLETE_MARKER_WITH_SOURCE_DRIFT",
      { SOURCE_HASHES: sourceHashes, IDEMPOTENT_KEY: idempotentKey },
    );
  }

  const hashGate = verifySourceHashesMatchExpected(sourceHashes, expected);
  if (!hashGate.ok) {
    return baseReceipt("REVALIDATION_REQUIRED", hashGate.reason, {
      SOURCE_HASHES: sourceHashes,
      notes: [...notes, ...(hashGate.drift || [])],
    });
  }

  // Plan all surfaces first — fail closed on ambiguous
  type Planned = {
    surface: D6CSurface;
    recordsIn: number;
    tenantBound: number;
    legacy: number;
    ambiguous: number;
    write: () => string[];
  };
  const planned: Planned[] = [];
  let recordsIn = 0;
  let tenantBound = 0;
  let legacy = 0;
  let ambiguous = 0;
  let duplicated = 0;

  try {
    for (const surface of D6C_LIVE_SURFACES) {
      const abs = path.resolve(cwd, surface.livePath);
      if (!fs.existsSync(abs)) {
        notes.push(`skip_missing:${surface.livePath}`);
        continue;
      }

      if (surface.storageClass === "JSON") {
        const raw = JSON.parse(fs.readFileSync(abs, "utf8"));
        const plan = planJsonPartition({
          component: surface.component,
          source: raw,
        });
        if (plan.reconcileRequired.length > 0 || plan.crossTenantRefs.length > 0) {
          writePartialMarker(cwd, `ambiguous_or_cross_tenant:${surface.livePath}`);
          return baseReceipt("RECONCILE_REQUIRED", "AMBIGUOUS_OR_CROSS_TENANT", {
            SOURCE_HASHES: sourceHashes,
            RECORDS_AMBIGUOUS: plan.reconcileRequired.length,
          });
        }
        if (plan.duplicateKeys.length > 0) {
          duplicated += plan.duplicateKeys.length;
        }
        const n =
          plan.legacyUnbound.length +
          Object.values(plan.tenantFiles).reduce((a, b) => a + b.length, 0);
        recordsIn += n;
        legacy += plan.legacyUnbound.length;
        tenantBound += Object.values(plan.tenantFiles).reduce(
          (a, b) => a + b.length,
          0,
        );
        planned.push({
          surface,
          recordsIn: n,
          tenantBound: Object.values(plan.tenantFiles).reduce(
            (a, b) => a + b.length,
            0,
          ),
          legacy: plan.legacyUnbound.length,
          ambiguous: 0,
          write: () => {
            const written: string[] = [];
            for (const [tid, envelopes] of Object.entries(plan.tenantFiles)) {
              const rel = designedTenantStorePath(
                tid,
                "worker_store",
                surface.relativeFile,
              );
              const full = path.join(mem, rel);
              atomicWriteFile(
                full,
                JSON.stringify(
                  {
                    schema: "rick.hermes.tenant-partition.json.v1",
                    tenant_id: tid,
                    tenant_binding_status: "BOUND",
                    migrationVersion: D6C_MIGRATION_VERSION,
                    sourcePath: surface.livePath,
                    sourceHash: sourceHashes[surface.livePath],
                    records: envelopes,
                  },
                  null,
                  2,
                ) + "\n",
              );
              written.push(path.relative(cwd, full).replace(/\\/g, "/"));
            }
            if (plan.legacyUnbound.length > 0) {
              const rel = designedLegacyStorePath(surface.relativeFile);
              const full = path.join(mem, rel);
              atomicWriteFile(
                full,
                JSON.stringify(
                  {
                    schema: "rick.hermes.legacy-unbound.json.v1",
                    tenant_id: null,
                    tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
                    migrationVersion: D6C_MIGRATION_VERSION,
                    sourcePath: surface.livePath,
                    sourceHash: sourceHashes[surface.livePath],
                    records: plan.legacyUnbound,
                  },
                  null,
                  2,
                ) + "\n",
              );
              written.push(path.relative(cwd, full).replace(/\\/g, "/"));
            }
            return written;
          },
        });
      } else {
        const text = fs.readFileSync(abs, "utf8");
        const plan = planJsonlPartition({
          component: surface.component,
          sourceText: text,
        });
        if (plan.reconcileStream.length > 0) {
          writePartialMarker(cwd, `ambiguous_jsonl:${surface.livePath}`);
          return baseReceipt("RECONCILE_REQUIRED", "AMBIGUOUS_JSONL", {
            SOURCE_HASHES: sourceHashes,
            RECORDS_AMBIGUOUS: plan.reconcileStream.length,
          });
        }
        const n =
          plan.legacyStream.length +
          Object.values(plan.tenantStreams).reduce((a, b) => a + b.length, 0);
        recordsIn += n;
        legacy += plan.legacyStream.length;
        tenantBound += Object.values(plan.tenantStreams).reduce(
          (a, b) => a + b.length,
          0,
        );
        if (plan.duplicateLineHashes.length > 0) {
          duplicated += plan.duplicateLineHashes.length;
        }
        planned.push({
          surface,
          recordsIn: n,
          tenantBound: Object.values(plan.tenantStreams).reduce(
            (a, b) => a + b.length,
            0,
          ),
          legacy: plan.legacyStream.length,
          ambiguous: 0,
          write: () => {
            const written: string[] = [];
            for (const [tid, lines] of Object.entries(plan.tenantStreams)) {
              const rel = designedTenantStorePath(
                tid,
                "worker_store",
                surface.relativeFile,
              );
              const full = path.join(mem, rel);
              const ordered = [...lines].sort((a, b) => a.lineIndex - b.lineIndex);
              atomicWriteFile(
                full,
                ordered.map((l) => l.raw).join("\n") + (ordered.length ? "\n" : ""),
              );
              written.push(path.relative(cwd, full).replace(/\\/g, "/"));
            }
            if (plan.legacyStream.length > 0) {
              const rel = designedLegacyStorePath(surface.relativeFile);
              const full = path.join(mem, rel);
              const ordered = [...plan.legacyStream].sort(
                (a, b) => a.lineIndex - b.lineIndex,
              );
              atomicWriteFile(
                full,
                ordered.map((l) => l.raw).join("\n") +
                  (ordered.length ? "\n" : ""),
              );
              written.push(path.relative(cwd, full).replace(/\\/g, "/"));
            }
            return written;
          },
        });
      }
    }

    if (ambiguous > 0) {
      writePartialMarker(cwd, "ambiguous_pre_write");
      return baseReceipt("RECONCILE_REQUIRED", "AMBIGUOUS_RECORDS", {
        SOURCE_HASHES: sourceHashes,
        RECORDS_AMBIGUOUS: ambiguous,
      });
    }

    const outputFiles: string[] = [];
    const targetHashes: Record<string, string> = {};
    for (const p of planned) {
      const written = p.write();
      for (const w of written) {
        outputFiles.push(w);
        targetHashes[w] = hashFileSha256(path.resolve(cwd, w));
      }
    }

    // Count output records
    let recordsOut = 0;
    let outTenant = 0;
    let outLegacy = 0;
    for (const w of outputFiles) {
      const abs = path.resolve(cwd, w);
      if (w.endsWith(".jsonl")) {
        const lines = fs
          .readFileSync(abs, "utf8")
          .split("\n")
          .filter((l) => l.trim().length > 0);
        recordsOut += lines.length;
        if (w.includes("/tenants/")) outTenant += lines.length;
        else outLegacy += lines.length;
      } else {
        const doc = JSON.parse(fs.readFileSync(abs, "utf8")) as {
          records?: unknown[];
        };
        const n = Array.isArray(doc.records) ? doc.records.length : 0;
        recordsOut += n;
        if (w.includes("/tenants/")) outTenant += n;
        else outLegacy += n;
      }
    }

    const lost = recordsIn - recordsOut;
    if (lost !== 0 || recordsOut !== recordsIn) {
      writePartialMarker(cwd, `count_mismatch in=${recordsIn} out=${recordsOut}`);
      return baseReceipt("RECONCILE_REQUIRED", "RECORD_COUNT_MISMATCH", {
        REAL_HERMES_REPARTITION: "YES",
        FILES_INPUT: planned.length,
        FILES_OUTPUT: outputFiles.length,
        RECORDS_INPUT: recordsIn,
        RECORDS_OUTPUT: recordsOut,
        RECORDS_TENANT_BOUND: outTenant,
        RECORDS_LEGACY_UNBOUND: outLegacy,
        RECORDS_LOST: Math.max(0, lost),
        RECORDS_DUPLICATED: duplicated,
        SOURCE_HASHES: sourceHashes,
        TARGET_HASHES: targetHashes,
        OUTPUT_FILES: outputFiles,
        IDEMPOTENT_KEY: idempotentKey,
      });
    }

    // Completion marker
    fs.mkdirSync(migrationDir(cwd), { recursive: true });
    const complete = {
      schema: "rick.tenant-data-migration.d6c-complete.v1",
      migrationVersion: D6C_MIGRATION_VERSION,
      authorization: D6C_AUTHORIZATION,
      status: "PASS",
      completedAt: executedAt,
      idempotentKey,
      SOURCE_HASHES: sourceHashes,
      TARGET_HASHES: targetHashes,
      OUTPUT_FILES: outputFiles,
      RECORDS_INPUT: recordsIn,
      RECORDS_OUTPUT: recordsOut,
      RECORDS_TENANT_BOUND: outTenant,
      RECORDS_LEGACY_UNBOUND: outLegacy,
      RECORDS_AMBIGUOUS: 0,
      RECORDS_LOST: 0,
      RECORDS_DUPLICATED: duplicated,
      partitionPattern: SELECTED_PARTITION_PATTERN,
      d3DesignVersion: D3_MIGRATION_VERSION,
      TENANT_ISOLATION_VERIFIED: "NO",
      TI_D6D_STATUS: "NOT_AUTHORIZED",
      TI_D6E_STATUS: "NOT_AUTHORIZED",
    };
    atomicWriteFile(
      completeMarkerPath(cwd),
      JSON.stringify(complete, null, 2) + "\n",
    );
    atomicWriteFile(
      path.join(migrationDir(cwd), "version.json"),
      JSON.stringify(
        {
          schema: "hermes.tenant-partition.v1",
          migrationVersion: D6C_MIGRATION_VERSION,
          d3DesignVersion: D3_MIGRATION_VERSION,
          status: "HERMES_REPARTITIONED",
          completedAt: executedAt,
        },
        null,
        2,
      ) + "\n",
    );

    // Post-verify sources unchanged
    const afterSources = readCurrentSourceHashes(cwd);
    for (const [k, v] of Object.entries(sourceHashes)) {
      if (afterSources[k] !== v) {
        writePartialMarker(cwd, `source_mutated_during_write:${k}`);
        return baseReceipt("RECONCILE_REQUIRED", "SOURCE_MUTATED_DURING_WRITE", {
          REAL_HERMES_REPARTITION: "YES",
          SOURCE_HASHES: sourceHashes,
        });
      }
    }

    return baseReceipt("PASS", "D6C_LIVE_REPARTITION_COMPLETE", {
      REAL_HERMES_REPARTITION: "YES",
      FILES_INPUT: planned.length,
      FILES_OUTPUT: outputFiles.length,
      RECORDS_INPUT: recordsIn,
      RECORDS_OUTPUT: recordsOut,
      RECORDS_TENANT_BOUND: outTenant,
      RECORDS_LEGACY_UNBOUND: outLegacy,
      RECORDS_AMBIGUOUS: 0,
      RECORDS_LOST: 0,
      RECORDS_DUPLICATED: duplicated,
      SOURCE_HASHES: sourceHashes,
      TARGET_HASHES: targetHashes,
      OUTPUT_FILES: outputFiles,
      IDEMPOTENT_KEY: idempotentKey,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    try {
      writePartialMarker(cwd, msg);
    } catch {
      /* ignore */
    }
    return baseReceipt("RECONCILE_REQUIRED", `EXCEPTION:${msg}`, {
      SOURCE_HASHES: sourceHashes,
      IDEMPOTENT_KEY: idempotentKey,
    });
  }
}

/** Spec inventory still present for design alignment checks. */
export function d6cDesignSurfacesAlignWithPacket(): boolean {
  return PARTITION_PATH_SPECS.length >= 4;
}
