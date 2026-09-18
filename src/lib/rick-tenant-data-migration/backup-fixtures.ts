/**
 * TI-D6A synthetic backup-surface fixtures.
 * Temp directories only — mirrors inventoried live layout without mutating live sources.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  D6A_MIGRATION_VERSION,
  D6A_FIXTURE_SURFACE_LAYOUT,
  D6A_MARKER_FILENAME,
} from "./backup-design";
import { createD6AMarker, writeD6AMarker } from "./backup-markers";
import { isLiveDurablePath } from "./version-model";

export type D6AFixtureBundle = {
  root: string;
  backupRoot: string;
  restoreRoot: string;
  markerPath: string;
  surfacePaths: Record<string, string>;
  sourceHashes: Record<string, string>;
};

function writeBytes(p: string, data: string | Buffer, mode?: number) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
  if (mode != null) {
    try {
      fs.chmodSync(p, mode);
    } catch {
      /* ignore */
    }
  }
}

function hash(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

export function createD6ASyntheticFixtures(baseDir?: string): D6AFixtureBundle {
  const root =
    baseDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "rick-ti-d6a-fixtures-"));
  fs.mkdirSync(root, { recursive: true });

  const layout = D6A_FIXTURE_SURFACE_LAYOUT;
  const surfacePaths: Record<string, string> = {};

  // Minimal SQLite-like bytes (not a real DB — backup treats as opaque file)
  const appDb = path.join(root, layout.cc_app_db);
  writeBytes(
    appDb,
    Buffer.from("SQLite format 3\0d6a-fixture-app-db-v1\n" + "x".repeat(256)),
    0o600,
  );
  surfacePaths.cc_app_db = appDb;

  writeBytes(
    path.join(root, layout.cc_app_db_wal),
    Buffer.from("wal-fixture"),
    0o600,
  );
  surfacePaths.cc_app_db_wal = path.join(root, layout.cc_app_db_wal);

  writeBytes(
    path.join(root, layout.cc_app_db_shm),
    Buffer.from("shm-fixture"),
    0o600,
  );
  surfacePaths.cc_app_db_shm = path.join(root, layout.cc_app_db_shm);

  writeBytes(
    path.join(root, layout.hermes_json),
    JSON.stringify(
      { schema: "fixture.hermes.json", records: [{ id: 1, tenant_id: null }] },
      null,
      2,
    ),
    0o600,
  );
  surfacePaths.hermes_memory_json = path.join(root, layout.hermes_json);

  writeBytes(
    path.join(root, layout.hermes_jsonl),
    '{"id":"e1","tenant_id":null}\n{"id":"e2","tenant_id":null}\n',
    0o600,
  );
  surfacePaths.hermes_memory_jsonl = path.join(root, layout.hermes_jsonl);

  writeBytes(
    path.join(root, layout.ago_execution_claims),
    JSON.stringify(
      { claims: [{ key: "op:fixture-1", status: "completed" }] },
      null,
      2,
    ),
    0o600,
  );
  surfacePaths.ago_execution_claims = path.join(
    root,
    layout.ago_execution_claims,
  );

  writeBytes(
    path.join(root, layout.worker_processed_keys),
    JSON.stringify(
      { processedKeys: ["pk:fixture-1"], tenant_id: null },
      null,
      2,
    ),
    0o600,
  );
  surfacePaths.worker_processed_keys = path.join(
    root,
    layout.worker_processed_keys,
  );

  writeBytes(
    path.join(root, layout.recovery_state),
    JSON.stringify(
      { lastEffect: "unknown", disposition: "RECONCILE_REQUIRED" },
      null,
      2,
    ),
    0o600,
  );
  surfacePaths.recovery_state = path.join(root, layout.recovery_state);

  writeBytes(path.join(root, layout.migration_marker_roots), "keep\n", 0o600);
  surfacePaths.migration_marker_roots = path.join(
    root,
    layout.migration_marker_roots,
  );

  const backupRoot = path.join(root, "_d6a_backups");
  const restoreRoot = path.join(root, "_d6a_restore_copy");
  fs.mkdirSync(backupRoot, { recursive: true });
  fs.mkdirSync(restoreRoot, { recursive: true });

  const markerPath = path.join(root, D6A_MARKER_FILENAME);
  const marker = createD6AMarker({
    state: "NOT_STARTED",
    fixtureOnly: true,
    locationClass: "FIXTURE",
    notes: [`fixture migrationVersion=${D6A_MIGRATION_VERSION}`],
  });
  writeD6AMarker(markerPath, marker);

  const sourceHashes: Record<string, string> = {};
  for (const [k, p] of Object.entries(surfacePaths)) {
    sourceHashes[k] = hash(p);
  }

  return {
    root,
    backupRoot,
    restoreRoot,
    markerPath,
    surfacePaths,
    sourceHashes,
  };
}

export function destroyD6AFixtures(bundle: D6AFixtureBundle): void {
  fs.rmSync(bundle.root, { recursive: true, force: true });
}

export function d6aFixtureContainsSecrets(bundle: D6AFixtureBundle): boolean {
  // Fixtures are synthetic; never embed real credentials.
  void bundle;
  return false;
}

export function hashD6AFile(filePath: string): string {
  return hash(filePath);
}

export function isForbiddenLiveBackupMutationPath(targetPath: string): boolean {
  return isLiveDurablePath(targetPath);
}

export function assertHarnessForbidsLiveMutation(targetPath: string): void {
  if (isForbiddenLiveBackupMutationPath(targetPath)) {
    // Backup COPY from live is allowed by design; mutation of live is not.
    // This helper flags paths that must not be written as restore targets.
    throw new Error(`LIVE_PATH_FORBIDDEN_AS_MUTATION_TARGET: ${targetPath}`);
  }
}

export function fixtureSourceUnchanged(bundle: D6AFixtureBundle): boolean {
  for (const [k, p] of Object.entries(bundle.surfacePaths)) {
    if (hash(p) !== bundle.sourceHashes[k]) return false;
  }
  return true;
}
