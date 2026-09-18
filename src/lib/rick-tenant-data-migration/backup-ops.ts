/**
 * TI-D6A backup / checksum / restore-to-copy operations.
 * Source mutation by backup = FORBIDDEN.
 * Restore over live sources = FORBIDDEN.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  D6A_MIGRATION_VERSION,
  D6A_SCHEMA_VERSION,
  D6A_MANIFEST_FILENAME,
  D6A_CHECKSUM_ALGORITHM,
  D6A_FIXTURE_SURFACE_LAYOUT,
  PARTIAL_STATE_BEHAVIOR,
  RESTORE_POLICY,
  DATA_PROTECTION_POLICY,
  type AccessClass,
} from "./backup-design";
import { isLiveDurablePath } from "./version-model";

export type BackupRecord = {
  SOURCE_PATH: string;
  BACKUP_PATH: string;
  SOURCE_SIZE: number;
  BACKUP_SIZE: number;
  SOURCE_CHECKSUM: string;
  BACKUP_CHECKSUM: string;
  CHECKSUM_MATCH: boolean;
  BACKUP_TIMESTAMP: string;
  BACKUP_VERSION: string;
  ACCESS_CLASS: AccessClass;
  surfaceId: string;
};

export type BackupManifest = {
  schema: typeof D6A_SCHEMA_VERSION;
  migrationVersion: typeof D6A_MIGRATION_VERSION;
  createdAt: string;
  sourceRoot: string;
  backupRoot: string;
  records: BackupRecord[];
  complete: boolean;
  status: "BACKUP_VERIFIED" | "PARTIAL" | "FAILED" | "BLOCKED";
  notes: string[];
};

export type BackupResult =
  | { ok: true; status: "BACKUP_VERIFIED"; manifest: BackupManifest }
  | {
      ok: false;
      status: "BLOCKED" | "PARTIAL" | "FAILED";
      reason: string;
      manifest: BackupManifest | null;
    };

export type RestoreTestResult = {
  RESTORE_TEST_STATUS: "PASS" | "FAIL" | "BLOCKED";
  RESTORE_TARGET_IS_LIVE: "NO" | "YES";
  SOURCE_MUTATED_BY_RESTORE_TEST: "NO" | "YES";
  restoredFiles: number;
  checksumMatches: number;
  detail: string;
};

/** Absolute live roots under the workspace that must never be restore targets. */
function liveWorkspaceRoots(): string[] {
  const cwd = process.cwd();
  return [
    path.resolve(cwd, "control-center/data"),
    path.resolve(cwd, ".hermes/memory"),
    path.resolve(cwd, ".hermes/development/recovery"),
  ];
}

export function hashFileSha256(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash(D6A_CHECKSUM_ALGORITHM).update(buf).digest("hex");
}

export function fileAccessClass(filePath: string): AccessClass {
  try {
    const mode = fs.statSync(filePath).mode & 0o777;
    if ((mode & 0o077) === 0) return "OWNER_ONLY";
    if ((mode & 0o022) === 0 && (mode & 0o007) === 0) {
      return "OWNER_READWRITE_GROUP_NONE_OTHER_NONE";
    }
  } catch {
    /* fixture */
  }
  return "FIXTURE_TEMP";
}

function chmodNoBroader(sourcePath: string, destPath: string): void {
  try {
    const srcMode = fs.statSync(sourcePath).mode & 0o777;
    const destMode = fs.statSync(destPath).mode & 0o777;
    // Never widen: take the intersection (more restrictive wins).
    const restricted = srcMode & destMode & 0o777;
    // Prefer source mode when it is stricter or equal.
    const finalMode = (srcMode & ~0o022) | (srcMode & 0o100); // ensure owner read kept via src
    const apply = Math.min(srcMode, restricted || srcMode);
    fs.chmodSync(destPath, apply || finalMode || srcMode);
  } catch {
    /* best-effort on platforms without chmod semantics */
  }
}

function copyFilePreservingAccess(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  chmodNoBroader(src, dest);
}

function listRelativeFiles(root: string, rel: string): string[] {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return [];
  const st = fs.statSync(abs);
  if (st.isFile()) return [rel.replace(/\\/g, "/")];
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const r = path.join(prefix, name).replace(/\\/g, "/");
      if (fs.statSync(p).isDirectory()) walk(p, r);
      else out.push(r);
    }
  };
  walk(abs, rel.replace(/\\/g, "/"));
  return out.sort();
}

/** Surfaces to back up under a fixture/source root. */
export function resolveBackupCandidates(sourceRoot: string): Array<{
  surfaceId: string;
  relativePath: string;
}> {
  const layout = D6A_FIXTURE_SURFACE_LAYOUT;
  const candidates = [
    { surfaceId: "cc_app_db", relativePath: layout.cc_app_db },
    { surfaceId: "cc_app_db_wal", relativePath: layout.cc_app_db_wal },
    { surfaceId: "cc_app_db_shm", relativePath: layout.cc_app_db_shm },
    { surfaceId: "hermes_memory_json", relativePath: layout.hermes_json },
    { surfaceId: "hermes_memory_jsonl", relativePath: layout.hermes_jsonl },
    {
      surfaceId: "ago_execution_claims",
      relativePath: layout.ago_execution_claims,
    },
    {
      surfaceId: "worker_processed_keys",
      relativePath: layout.worker_processed_keys,
    },
    { surfaceId: "recovery_state", relativePath: layout.recovery_state },
    {
      surfaceId: "migration_marker_roots",
      relativePath: layout.migration_marker_roots,
    },
  ];
  return candidates.filter((c) =>
    fs.existsSync(path.join(sourceRoot, c.relativePath)),
  );
}

export function requiredBackupSurfaceIds(): string[] {
  return [
    "cc_app_db",
    "hermes_memory_json",
    "hermes_memory_jsonl",
    "ago_execution_claims",
    "worker_processed_keys",
    "recovery_state",
    "migration_marker_roots",
  ];
}

/**
 * Create protected backups. Does not mutate source contents.
 * Incomplete / checksum mismatch → BLOCKED (no best effort).
 */
export function createProtectedBackups(input: {
  sourceRoot: string;
  backupRoot: string;
  /** When true, refuse if a prior verified backup exists and would be overwritten blindly */
  preserveKnownGood?: boolean;
}): BackupResult {
  const notes: string[] = [];
  const timestamp = new Date().toISOString();
  const candidates = resolveBackupCandidates(input.sourceRoot);
  const required = requiredBackupSurfaceIds();
  const presentIds = new Set(candidates.map((c) => c.surfaceId));

  // Sidecars are optional; map wal/shm under cc_app_db family for required check.
  const presentForRequired = new Set(
    [...presentIds].map((id) =>
      id === "cc_app_db_wal" || id === "cc_app_db_shm" ? "cc_app_db" : id,
    ),
  );

  const missing = required.filter((id) => !presentForRequired.has(id));
  if (missing.length > 0) {
    const manifest: BackupManifest = {
      schema: D6A_SCHEMA_VERSION,
      migrationVersion: D6A_MIGRATION_VERSION,
      createdAt: timestamp,
      sourceRoot: input.sourceRoot,
      backupRoot: input.backupRoot,
      records: [],
      complete: false,
      status: "BLOCKED",
      notes: [`missing required surfaces: ${missing.join(",")}`],
    };
    return {
      ok: false,
      status: "BLOCKED",
      reason: `incomplete inventory — missing: ${missing.join(",")}`,
      manifest,
    };
  }

  const manifestPath = path.join(input.backupRoot, D6A_MANIFEST_FILENAME);
  if (input.preserveKnownGood !== false && fs.existsSync(manifestPath)) {
    try {
      const prior = JSON.parse(
        fs.readFileSync(manifestPath, "utf8"),
      ) as BackupManifest;
      if (prior.status === "BACKUP_VERIFIED" && prior.complete) {
        // Idempotent re-run: verify existing backups still match sources.
        const recheck = validateBackupCompleteness(prior);
        if (recheck.ok) {
          return { ok: true, status: "BACKUP_VERIFIED", manifest: prior };
        }
        notes.push(
          "prior verified backup no longer matches — marking RECONCILE without blind overwrite",
        );
        return {
          ok: false,
          status: "PARTIAL",
          reason: PARTIAL_STATE_BEHAVIOR.overwriteKnownGoodBlindly,
          manifest: {
            ...prior,
            status: "PARTIAL",
            notes: [...prior.notes, ...notes],
          },
        };
      }
    } catch {
      notes.push("prior manifest unreadable — reconcile required");
      return {
        ok: false,
        status: "PARTIAL",
        reason: "prior manifest corrupt/unreadable",
        manifest: null,
      };
    }
  }

  fs.mkdirSync(input.backupRoot, { recursive: true });
  const sourceHashesBefore = new Map<string, string>();
  for (const c of candidates) {
    const src = path.join(input.sourceRoot, c.relativePath);
    sourceHashesBefore.set(c.relativePath, hashFileSha256(src));
  }

  const records: BackupRecord[] = [];
  for (const c of candidates) {
    const src = path.join(input.sourceRoot, c.relativePath);
    const dest = path.join(input.backupRoot, "files", c.relativePath);
    const sourceChecksum = hashFileSha256(src);
    const sourceSize = fs.statSync(src).size;
    copyFilePreservingAccess(src, dest);
    const backupChecksum = hashFileSha256(dest);
    const backupSize = fs.statSync(dest).size;
    const match =
      sourceChecksum === backupChecksum && sourceSize === backupSize;
    records.push({
      SOURCE_PATH: src,
      BACKUP_PATH: dest,
      SOURCE_SIZE: sourceSize,
      BACKUP_SIZE: backupSize,
      SOURCE_CHECKSUM: sourceChecksum,
      BACKUP_CHECKSUM: backupChecksum,
      CHECKSUM_MATCH: match,
      BACKUP_TIMESTAMP: timestamp,
      BACKUP_VERSION: D6A_MIGRATION_VERSION,
      ACCESS_CLASS: fileAccessClass(dest),
      surfaceId: c.surfaceId,
    });
  }

  // Source unchanged check
  for (const c of candidates) {
    const src = path.join(input.sourceRoot, c.relativePath);
    const after = hashFileSha256(src);
    if (after !== sourceHashesBefore.get(c.relativePath)) {
      return {
        ok: false,
        status: "FAILED",
        reason: `source mutated during backup: ${c.relativePath}`,
        manifest: null,
      };
    }
  }

  const mismatches = records.filter((r) => !r.CHECKSUM_MATCH);
  if (mismatches.length > 0) {
    const manifest: BackupManifest = {
      schema: D6A_SCHEMA_VERSION,
      migrationVersion: D6A_MIGRATION_VERSION,
      createdAt: timestamp,
      sourceRoot: input.sourceRoot,
      backupRoot: input.backupRoot,
      records,
      complete: false,
      status: "BLOCKED",
      notes: [
        ...notes,
        `checksum mismatch on: ${mismatches.map((m) => m.surfaceId).join(",")}`,
      ],
    };
    writeManifest(manifestPath, manifest);
    return {
      ok: false,
      status: "BLOCKED",
      reason: "checksum mismatch — D6A_STATUS=BLOCKED",
      manifest,
    };
  }

  const manifest: BackupManifest = {
    schema: D6A_SCHEMA_VERSION,
    migrationVersion: D6A_MIGRATION_VERSION,
    createdAt: timestamp,
    sourceRoot: input.sourceRoot,
    backupRoot: input.backupRoot,
    records,
    complete: true,
    status: "BACKUP_VERIFIED",
    notes,
  };
  writeManifest(manifestPath, manifest);
  return { ok: true, status: "BACKUP_VERIFIED", manifest };
}

function writeManifest(manifestPath: string, manifest: BackupManifest): void {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
}

export function validateBackupCompleteness(manifest: BackupManifest): {
  ok: boolean;
  reason: string;
} {
  if (!manifest.complete) {
    return { ok: false, reason: "manifest.complete=false" };
  }
  if (manifest.status !== "BACKUP_VERIFIED") {
    return { ok: false, reason: `status=${manifest.status}` };
  }
  for (const r of manifest.records) {
    if (!fs.existsSync(r.BACKUP_PATH)) {
      return { ok: false, reason: `missing backup file: ${r.BACKUP_PATH}` };
    }
    if (!r.CHECKSUM_MATCH) {
      return { ok: false, reason: `checksum mismatch recorded: ${r.surfaceId}` };
    }
    const live = hashFileSha256(r.BACKUP_PATH);
    if (live !== r.BACKUP_CHECKSUM) {
      return { ok: false, reason: `backup corrupt: ${r.surfaceId}` };
    }
    if (fs.existsSync(r.SOURCE_PATH)) {
      const src = hashFileSha256(r.SOURCE_PATH);
      if (src !== r.SOURCE_CHECKSUM) {
        return {
          ok: false,
          reason: `source drifted since backup: ${r.surfaceId}`,
        };
      }
    }
  }
  const required = requiredBackupSurfaceIds();
  const ids = new Set(
    manifest.records.map((r) =>
      r.surfaceId === "cc_app_db_wal" || r.surfaceId === "cc_app_db_shm"
        ? "cc_app_db"
        : r.surfaceId,
    ),
  );
  const missing = required.filter((id) => !ids.has(id));
  if (missing.length > 0) {
    return { ok: false, reason: `incomplete: ${missing.join(",")}` };
  }
  return { ok: true, reason: "complete" };
}

/**
 * True only when target resolves under real workspace live durable roots.
 * Fixture/temp trees that merely mirror relative layout (control-center/data/…)
 * are allowed restore destinations.
 */
export function isForbiddenLiveRestoreTarget(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  for (const root of liveWorkspaceRoots()) {
    if (resolved === root || resolved.startsWith(root + path.sep)) {
      return true;
    }
  }
  // Also refuse bare live durable classification when path is inside cwd live areas
  // via isLiveDurablePath AND under process.cwd() (not /tmp fixtures).
  const cwd = path.resolve(process.cwd());
  if (resolved.startsWith(cwd + path.sep) && isLiveDurablePath(resolved)) {
    return true;
  }
  return false;
}

/**
 * Restore backup into TEMP / FIXTURE / ISOLATED copy only.
 * Never restores over live sources.
 */
export function restoreBackupToIsolatedCopy(input: {
  manifest: BackupManifest;
  restoreRoot: string;
}): RestoreTestResult {
  if (isForbiddenLiveRestoreTarget(input.restoreRoot)) {
    return {
      RESTORE_TEST_STATUS: "BLOCKED",
      RESTORE_TARGET_IS_LIVE: "YES",
      SOURCE_MUTATED_BY_RESTORE_TEST: "NO",
      restoredFiles: 0,
      checksumMatches: 0,
      detail: "restore target classified as live — FORBIDDEN under D6A",
    };
  }

  // Capture source hashes before restore to prove no mutation.
  const sourceHashes = new Map<string, string>();
  for (const r of input.manifest.records) {
    if (fs.existsSync(r.SOURCE_PATH)) {
      sourceHashes.set(r.SOURCE_PATH, hashFileSha256(r.SOURCE_PATH));
    }
  }

  fs.mkdirSync(input.restoreRoot, { recursive: true });
  let restored = 0;
  let matches = 0;
  for (const r of input.manifest.records) {
    if (!fs.existsSync(r.BACKUP_PATH)) {
      return {
        RESTORE_TEST_STATUS: "FAIL",
        RESTORE_TARGET_IS_LIVE: "NO",
        SOURCE_MUTATED_BY_RESTORE_TEST: "NO",
        restoredFiles: restored,
        checksumMatches: matches,
        detail: `missing backup: ${r.BACKUP_PATH}`,
      };
    }
    const rel = path.relative(
      path.join(input.manifest.backupRoot, "files"),
      r.BACKUP_PATH,
    );
    const dest = path.join(input.restoreRoot, rel);
    if (isForbiddenLiveRestoreTarget(dest)) {
      return {
        RESTORE_TEST_STATUS: "BLOCKED",
        RESTORE_TARGET_IS_LIVE: "YES",
        SOURCE_MUTATED_BY_RESTORE_TEST: "NO",
        restoredFiles: restored,
        checksumMatches: matches,
        detail: `dest would hit live path: ${dest}`,
      };
    }
    copyFilePreservingAccess(r.BACKUP_PATH, dest);
    restored++;
    const h = hashFileSha256(dest);
    if (h === r.SOURCE_CHECKSUM && h === r.BACKUP_CHECKSUM) matches++;
  }

  let sourceMutated: "NO" | "YES" = "NO";
  for (const [p, before] of sourceHashes) {
    if (hashFileSha256(p) !== before) {
      sourceMutated = "YES";
      break;
    }
  }

  const ok =
    matches === input.manifest.records.length &&
    sourceMutated === "NO" &&
    RESTORE_POLICY.restoreOverLiveSources === "FORBIDDEN";

  return {
    RESTORE_TEST_STATUS: ok ? "PASS" : "FAIL",
    RESTORE_TARGET_IS_LIVE: "NO",
    SOURCE_MUTATED_BY_RESTORE_TEST: sourceMutated,
    restoredFiles: restored,
    checksumMatches: matches,
    detail: ok
      ? "restore-to-copy reproduced structure and checksums"
      : "restore validation failed",
  };
}

export function detectPartialBackup(manifest: BackupManifest | null): {
  partial: boolean;
  disposition: "PARTIAL" | "RECONCILE_REQUIRED" | "OK";
} {
  if (!manifest) {
    return { partial: true, disposition: "RECONCILE_REQUIRED" };
  }
  if (manifest.status === "PARTIAL" || !manifest.complete) {
    return { partial: true, disposition: "RECONCILE_REQUIRED" };
  }
  if (manifest.status === "FAILED" || manifest.status === "BLOCKED") {
    return { partial: true, disposition: "RECONCILE_REQUIRED" };
  }
  return { partial: false, disposition: "OK" };
}

export function mayAuthorizeDownstreamMutation(manifest: BackupManifest | null): false {
  void manifest;
  return false;
}

export function mayUploadBackupExternally(): false {
  return false;
}

export function mayPublishBackup(): false {
  return false;
}

export function mayBroadenBackupAccess(): false {
  return false;
}

export function dataProtectionPolicy() {
  return DATA_PROTECTION_POLICY;
}

export function listRelativeFilesUnder(
  root: string,
  rel: string,
): string[] {
  return listRelativeFiles(root, rel);
}
