/**
 * Fixture restore simulation — isolated temp only.
 * Never mutates source artifacts. Always cleans up unless keepTemp requested for tests.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import type {
  FixtureLabel,
  RecoveryRecord,
  RecoverySource,
  RecoveryStatus,
  RecoveryTarget,
} from "./types";
import { STAGE_ID, LIVE_RECOVERY_VERIFIED } from "./types";
import { acceptRecoveryTarget, approvedTempRoot } from "./targets";
import { checksumContent, evaluateIntegrity } from "./integrity";

export type FixtureExecuteResult = {
  ok: boolean;
  status: RecoveryStatus;
  recoveryId: string;
  targetPath: string;
  restoredContent?: string;
  sourceMutated: false;
  liveRecoveryVerified: false;
  cleanedUp: boolean;
  detail: string;
  record: RecoveryRecord;
};

export function createIsolatedTempDir(prefix = "rick-rcv-"): string {
  const base = approvedTempRoot();
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, prefix));
}

/**
 * Simulate restore of fixture source content into an isolated temp target.
 * Source path is read-only for this function — never written.
 */
export function executeFixtureRestore(opts: {
  recoveryId: string;
  runId?: string;
  source: RecoverySource;
  sourceContent: string;
  target?: RecoveryTarget;
  fixtureLabels?: FixtureLabel[];
  cleanup?: boolean;
  keepTemp?: boolean;
}): FixtureExecuteResult {
  const labels = opts.fixtureLabels ?? (["FIXTURE", "FIXTURE_ONLY", "NOT_LIVE"] as FixtureLabel[]);
  const target: RecoveryTarget = opts.target ?? {
    kind: "TEMP_FIXTURE_TARGET",
    path: "restore-sim",
    label: "FIXTURE temp",
  };

  const acceptance = acceptRecoveryTarget(target);
  if (!acceptance.ok || !acceptance.resolvedPath) {
    const record = makeRecord({
      recoveryId: opts.recoveryId,
      runId: opts.runId,
      source: opts.source,
      target,
      status: acceptance.status,
      labels,
      outcome: acceptance.reason,
    });
    return {
      ok: false,
      status: acceptance.status,
      recoveryId: opts.recoveryId,
      targetPath: target.path,
      sourceMutated: false,
      liveRecoveryVerified: LIVE_RECOVERY_VERIFIED,
      cleanedUp: true,
      detail: acceptance.reason,
      record,
    };
  }

  const actualChecksum = checksumContent(opts.sourceContent);
  const integrity = evaluateIntegrity({
    manifest: opts.source.manifest,
    artifactExists: true,
    actualChecksum,
  });
  if (integrity.verdict !== "OK") {
    const record = makeRecord({
      recoveryId: opts.recoveryId,
      runId: opts.runId,
      source: opts.source,
      target,
      status: integrity.status,
      labels,
      outcome: integrity.detail,
    });
    return {
      ok: false,
      status: integrity.status,
      recoveryId: opts.recoveryId,
      targetPath: acceptance.resolvedPath,
      sourceMutated: false,
      liveRecoveryVerified: LIVE_RECOVERY_VERIFIED,
      cleanedUp: true,
      detail: integrity.detail,
      record,
    };
  }

  const destDir = createIsolatedTempDir();
  const destFile = path.join(destDir, "restored.artifact");
  fs.writeFileSync(destFile, opts.sourceContent, "utf8");

  let cleanedUp = false;
  if (opts.cleanup !== false && !opts.keepTemp) {
    cleanupTempDir(destDir);
    cleanedUp = true;
  }

  const record = makeRecord({
    recoveryId: opts.recoveryId,
    runId: opts.runId,
    source: opts.source,
    target: { ...target, path: destFile },
    status: "VALIDATION_PASS",
    labels,
    outcome: "fixture restore simulation ok",
    executedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    status: "VALIDATION_PASS",
    recoveryId: opts.recoveryId,
    targetPath: destFile,
    restoredContent: opts.keepTemp ? opts.sourceContent : undefined,
    sourceMutated: false,
    liveRecoveryVerified: LIVE_RECOVERY_VERIFIED,
    cleanedUp,
    detail: "fixture restore simulation into isolated temp",
    record,
  };
}

export function cleanupTempDir(dir: string): void {
  const root = approvedTempRoot();
  const resolved = path.resolve(dir);
  if (!resolved.startsWith(path.resolve(root))) {
    throw new Error("cleanup refused: path outside approved temp root");
  }
  fs.rmSync(resolved, { recursive: true, force: true });
}

function makeRecord(opts: {
  recoveryId: string;
  runId?: string;
  source: RecoverySource;
  target: RecoveryTarget;
  status: RecoveryStatus;
  labels: FixtureLabel[];
  outcome: string;
  executedAt?: string;
}): RecoveryRecord {
  return {
    recoveryId: opts.recoveryId,
    stageId: STAGE_ID,
    runId: opts.runId ?? "fixture-run",
    status: opts.status,
    source: opts.source,
    target: opts.target,
    sourceHash: opts.source.sourceHash,
    plannedAt: new Date().toISOString(),
    executedAt: opts.executedAt,
    outcome: opts.outcome,
    provenance: "FIXTURE",
    liveRecoveryVerified: false,
    fixtureLabels: opts.labels,
    notes: ["FIXTURE simulation — LIVE_RECOVERY_VERIFIED=NO"],
  };
}

export function neverMutateSourceProof(): false {
  return false;
}

export function executeLiveRestoreForbidden(): false {
  return false;
}
