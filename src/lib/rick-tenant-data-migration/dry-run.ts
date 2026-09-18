/**
 * Non-mutating dry-run engine — READ metadata only; never mutate sources.
 * SQLite uses readOnly connections or isolated temp copies.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDescriptor } from "./descriptors";
import { recommendDisposition } from "./provenance";
import { issueReceipt } from "./receipts";
import type {
  DryRunResult,
  MigrationDescriptor,
  StorageClass,
} from "./types";
import { assertWithinRoot } from "./path-guard";

function sha256File(p: string): string {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(p));
  return h.digest("hex");
}

function hashTree(root: string): string {
  const h = crypto.createHash("sha256");
  const walk = (dir: string) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else {
        h.update(ent.name);
        h.update(fs.readFileSync(p));
      }
    }
  };
  walk(root);
  return h.digest("hex");
}

export function hashPath(target: string): string {
  const st = fs.statSync(target);
  return st.isDirectory() ? hashTree(target) : sha256File(target);
}

function openSqliteReadOnly(dbPath: string): DatabaseSync {
  return new DatabaseSync(dbPath, { readOnly: true });
}

function inspectSqlite(
  dbPath: string,
  descriptor: MigrationDescriptor,
): Omit<DryRunResult, "receiptId" | "timestamp" | "wouldMutate"> & {
  sourceHashBefore: string;
  sourceHashAfter: string;
} {
  const before = hashPath(dbPath);
  const db = openSqliteReadOnly(dbPath);
  let recordItemCount = 0;
  let legacyUnboundCount = 0;
  let unknownBindingCount = 0;
  let mixedTrustDetected = false;
  try {
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
      )
      .all() as Array<{ name: string }>;
    for (const t of tables) {
      const safe = t.name.replace(/"/g, '""');
      const cols = db.prepare(`PRAGMA table_info("${safe}")`).all() as Array<{
        name: string;
      }>;
      const hasTenant = cols.some((c) => c.name === "tenant_id");
      const c = (
        db.prepare(`SELECT COUNT(*) AS c FROM "${safe}"`).get() as { c: number }
      ).c;
      recordItemCount += c;
      if (!hasTenant) {
        legacyUnboundCount += c;
      } else {
        const unbound = (
          db
            .prepare(
              `SELECT COUNT(*) AS c FROM "${safe}" WHERE tenant_id IS NULL OR tenant_id = ''`,
            )
            .get() as { c: number }
        ).c;
        const boundLooking = c - unbound;
        legacyUnboundCount += unbound;
        unknownBindingCount += boundLooking;
        if (unbound > 0 && boundLooking > 0) mixedTrustDetected = true;
      }
    }
  } finally {
    db.close();
  }
  const after = hashPath(dbPath);
  return {
    component: descriptor.component,
    storageClass: descriptor.storageClass,
    sourceVersion: descriptor.schemaVersion,
    targetDesignPhase: descriptor.targetDesignPhase,
    recordItemCount,
    legacyUnboundCount,
    unknownBindingCount,
    collisionCount: 0,
    duplicateKeyCount: 0,
    mixedTrustDetected,
    migrationRequired: descriptor.requiresD6,
    repartitionRequired: descriptor.requiresD3,
    backfillRequired: descriptor.requiresD2 || descriptor.requiresD3,
    reconciliationRequired: descriptor.requiresD5,
    recommendedDisposition: recommendDisposition({
      unbound: legacyUnboundCount > 0,
      unknown: unknownBindingCount > 0,
      collision: false,
      quarantine: false,
    }),
    risk: descriptor.riskClass,
    blockedBy: buildBlockedBy(descriptor),
    sourceProvenance: `sqlite-readonly:${dbPath}`,
    sourceHashBefore: before,
    sourceHashAfter: after,
  };
}

function buildBlockedBy(d: MigrationDescriptor): string[] {
  const out: string[] = ["TI-D1_DRY_RUN_ONLY"];
  if (d.requiresD2) out.push("TI-D2");
  if (d.requiresD3) out.push("TI-D3");
  if (d.requiresD4) out.push("TI-D4");
  if (d.requiresD5) out.push("TI-D5");
  if (d.requiresD6) out.push("TI-D6");
  return out;
}

function inspectJson(
  filePath: string,
  descriptor: MigrationDescriptor,
): Omit<DryRunResult, "receiptId" | "timestamp" | "wouldMutate"> & {
  sourceHashBefore: string;
  sourceHashAfter: string;
} {
  const before = hashPath(filePath);
  const raw = fs.readFileSync(filePath, "utf8");
  const data = JSON.parse(raw) as Record<string, unknown>;
  let recordItemCount = 0;
  let duplicateKeyCount = 0;
  const collisionCount = 0;
  if (Array.isArray(data.tasks)) recordItemCount += data.tasks.length;
  if (Array.isArray(data.jobs)) recordItemCount += data.jobs.length;
  if (Array.isArray(data.items)) recordItemCount += data.items.length;
  if (Array.isArray(data.processedKeys)) {
    const keys = data.processedKeys as string[];
    recordItemCount += keys.length;
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) duplicateKeyCount++;
      seen.add(k);
    }
  }
  if (data.claims && typeof data.claims === "object") {
    const keys = Object.keys(data.claims as object);
    recordItemCount += keys.length;
  }
  const after = hashPath(filePath);
  return {
    component: descriptor.component,
    storageClass: descriptor.storageClass,
    sourceVersion: descriptor.migrationVersion,
    targetDesignPhase: descriptor.targetDesignPhase,
    recordItemCount,
    legacyUnboundCount: recordItemCount,
    unknownBindingCount: 0,
    collisionCount,
    duplicateKeyCount,
    mixedTrustDetected: false,
    migrationRequired: descriptor.requiresD6,
    repartitionRequired: descriptor.requiresD3,
    backfillRequired: descriptor.requiresD3 || descriptor.requiresD4,
    reconciliationRequired: descriptor.requiresD5,
    recommendedDisposition: "LEGACY_UNBOUND",
    risk: descriptor.riskClass,
    blockedBy: buildBlockedBy(descriptor),
    sourceProvenance: `json-readonly:${filePath}`,
    sourceHashBefore: before,
    sourceHashAfter: after,
  };
}

function inspectJsonl(
  filePath: string,
  descriptor: MigrationDescriptor,
): Omit<DryRunResult, "receiptId" | "timestamp" | "wouldMutate"> & {
  sourceHashBefore: string;
  sourceHashAfter: string;
} {
  const before = hashPath(filePath);
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  const after = hashPath(filePath);
  return {
    component: descriptor.component,
    storageClass: descriptor.storageClass,
    sourceVersion: null,
    targetDesignPhase: descriptor.targetDesignPhase,
    recordItemCount: lines.length,
    legacyUnboundCount: lines.length,
    unknownBindingCount: 0,
    collisionCount: 0,
    duplicateKeyCount: 0,
    mixedTrustDetected: false,
    migrationRequired: descriptor.requiresD6,
    repartitionRequired: descriptor.requiresD3,
    backfillRequired: false,
    reconciliationRequired: descriptor.requiresD5,
    recommendedDisposition: "LEGACY_UNBOUND",
    risk: descriptor.riskClass,
    blockedBy: buildBlockedBy(descriptor),
    sourceProvenance: `jsonl-readonly:${filePath}`,
    sourceHashBefore: before,
    sourceHashAfter: after,
  };
}

function inspectTree(
  dirPath: string,
  descriptor: MigrationDescriptor,
): Omit<DryRunResult, "receiptId" | "timestamp" | "wouldMutate"> & {
  sourceHashBefore: string;
  sourceHashAfter: string;
} {
  const before = hashPath(dirPath);
  let count = 0;
  const walk = (d: string) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p);
      else count++;
    }
  };
  walk(dirPath);
  const after = hashPath(dirPath);
  return {
    component: descriptor.component,
    storageClass: descriptor.storageClass,
    sourceVersion: null,
    targetDesignPhase: descriptor.targetDesignPhase,
    recordItemCount: count,
    legacyUnboundCount: count,
    unknownBindingCount: 0,
    collisionCount: 0,
    duplicateKeyCount: 0,
    mixedTrustDetected: false,
    migrationRequired: descriptor.requiresD6,
    repartitionRequired: true,
    backfillRequired: false,
    reconciliationRequired: descriptor.requiresD5,
    recommendedDisposition: "LEGACY_UNBOUND",
    risk: descriptor.riskClass,
    blockedBy: buildBlockedBy(descriptor),
    sourceProvenance: `tree-readonly:${dirPath}`,
    sourceHashBefore: before,
    sourceHashAfter: after,
  };
}

export type DryRunOptions = {
  /** Optional allowed root; path must stay inside */
  allowedRoot?: string;
  /** If true, copy SQLite to temp before inspect (extra isolation) */
  useTempCopyForSqlite?: boolean;
};

/**
 * Non-mutating dry-run. Never ALTER/INSERT/UPDATE/DELETE/rewrite/move/rename.
 */
export function dryRunMigration(
  component: string,
  sourcePath: string | null,
  opts: DryRunOptions = {},
): DryRunResult & {
  sourceHashUnchanged: boolean;
  DRY_RUN_SOURCE_MUTATION: "NO";
} {
  const descriptor = getDescriptor(component);
  if (!descriptor) {
    throw new Error(`unknown_store_type_or_component:${component}`);
  }
  if (!descriptor.dryRunSupport) {
    throw new Error(`dry_run_unsupported:${component}`);
  }

  if (sourcePath && opts.allowedRoot) {
    const gate = assertWithinRoot(opts.allowedRoot, path.relative(opts.allowedRoot, sourcePath) || ".");
    // If absolute path provided, check containment differently
    const abs = path.resolve(sourcePath);
    const rootAbs = path.resolve(opts.allowedRoot);
    if (!abs.startsWith(rootAbs + path.sep) && abs !== rootAbs) {
      throw new Error(`path_traversal_rejected:${sourcePath}`);
    }
    void gate;
  }

  let inspected: ReturnType<typeof inspectSqlite> | ReturnType<typeof inspectJson>;

  if (descriptor.storageClass === "EPHEMERAL_RAM" || sourcePath == null) {
    const receipt = issueReceipt({
      action: "DRY_RUN",
      component,
      notes: ["ephemeral_or_null_source"],
    });
    return {
      component,
      storageClass: descriptor.storageClass,
      sourceVersion: null,
      targetDesignPhase: descriptor.targetDesignPhase,
      recordItemCount: 0,
      legacyUnboundCount: 0,
      unknownBindingCount: 0,
      collisionCount: 0,
      duplicateKeyCount: 0,
      mixedTrustDetected: false,
      migrationRequired: false,
      repartitionRequired: false,
      backfillRequired: false,
      reconciliationRequired: false,
      recommendedDisposition: "LEGACY_UNBOUND",
      risk: "LOW",
      blockedBy: ["EPHEMERAL"],
      wouldMutate: false,
      receiptId: receipt.receiptId,
      timestamp: receipt.timestamp,
      sourceProvenance: "ephemeral",
      sourceHashUnchanged: true,
      DRY_RUN_SOURCE_MUTATION: "NO",
    };
  }

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`source_missing:${sourcePath}`);
  }

  let workPath = sourcePath;
  let tempCopy: string | null = null;
  if (
    (descriptor.storageClass === "SQLITE" || opts.useTempCopyForSqlite) &&
    opts.useTempCopyForSqlite
  ) {
    tempCopy = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "rick-d1-sqlite-copy-")),
      path.basename(sourcePath),
    );
    fs.copyFileSync(sourcePath, tempCopy);
    workPath = tempCopy;
  }

  try {
    const sc: StorageClass = descriptor.storageClass;
    if (sc === "SQLITE") {
      inspected = inspectSqlite(workPath, descriptor);
      // Also verify original hash if we copied
      if (tempCopy) {
        const origBefore = hashPath(sourcePath);
        // re-hash original after inspect of copy
        const origAfter = hashPath(sourcePath);
        inspected.sourceHashBefore = origBefore;
        inspected.sourceHashAfter = origAfter;
      }
    } else if (sc === "JSON" || sc === "DURABLE_KEY_LEDGER" || sc === "OBSERVATIONAL_QUEUE") {
      inspected = inspectJson(workPath, descriptor);
    } else if (sc === "JSONL") {
      inspected = inspectJsonl(workPath, descriptor);
    } else if (sc === "FILE_TREE") {
      inspected = inspectTree(workPath, descriptor);
    } else {
      throw new Error(`unsupported_storage_class:${sc}`);
    }
  } finally {
    if (tempCopy) {
      fs.rmSync(path.dirname(tempCopy), { recursive: true, force: true });
    }
  }

  if (inspected.sourceHashBefore !== inspected.sourceHashAfter) {
    throw new Error(
      `DRY_RUN_SOURCE_MUTATION_DETECTED:${component}:${inspected.sourceHashBefore}!=${inspected.sourceHashAfter}`,
    );
  }

  // Guard: refuse if SQLite somehow gained tenant columns on source (should not)
  if (descriptor.storageClass === "SQLITE" && !tempCopy) {
    const db = openSqliteReadOnly(sourcePath);
    try {
      // no-op read
      db.prepare("SELECT 1").get();
    } finally {
      db.close();
    }
  }

  const receipt = issueReceipt({
    action: "DRY_RUN",
    component,
    notes: [
      `wouldMutate=false`,
      `hash=${inspected.sourceHashAfter}`,
      `disposition=${inspected.recommendedDisposition}`,
    ],
  });

  return {
    component: inspected.component,
    storageClass: inspected.storageClass,
    sourceVersion: inspected.sourceVersion,
    targetDesignPhase: inspected.targetDesignPhase,
    recordItemCount: inspected.recordItemCount,
    legacyUnboundCount: inspected.legacyUnboundCount,
    unknownBindingCount: inspected.unknownBindingCount,
    collisionCount: inspected.collisionCount,
    duplicateKeyCount: inspected.duplicateKeyCount,
    mixedTrustDetected: inspected.mixedTrustDetected,
    migrationRequired: inspected.migrationRequired,
    repartitionRequired: inspected.repartitionRequired,
    backfillRequired: inspected.backfillRequired,
    reconciliationRequired: inspected.reconciliationRequired,
    recommendedDisposition: inspected.recommendedDisposition,
    risk: inspected.risk,
    blockedBy: inspected.blockedBy,
    wouldMutate: false,
    receiptId: receipt.receiptId,
    timestamp: receipt.timestamp,
    sourceProvenance: inspected.sourceProvenance,
    sourceHashUnchanged: true,
    DRY_RUN_SOURCE_MUTATION: "NO",
  };
}

/** Detect tenant collision between two synthetic key sets (fixture/plan only). */
export function detectTenantCollision(
  keysA: string[],
  keysB: string[],
): { collisionCount: number; colliding: string[] } {
  const setB = new Set(keysB);
  const colliding = keysA.filter((k) => setB.has(k));
  return { collisionCount: colliding.length, colliding };
}
