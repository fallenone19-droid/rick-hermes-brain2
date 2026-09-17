/**
 * Fixture helpers — always labeled FIXTURE; never certify live recovery.
 */
import { createHash } from "node:crypto";
import type {
  FixtureLabel,
  RecoveryArtifactManifest,
  RecoveryRecord,
  RecoveryReport,
  RecoverySource,
  RecoveryTarget,
} from "./types";
import {
  CURRENT_SCHEMA_VERSION,
  FIXTURE_LABELS,
  STAGE_ID,
} from "./types";
import { checksumContent } from "./integrity";
import { buildRecoveryPlan } from "./plan";
import { executeFixtureRestore } from "./execute-fixture";
import { buildReceipt } from "./receipts";
import { buildRecoveryReport } from "./report";

export { FIXTURE_LABELS };

export function fixtureLabels(): FixtureLabel[] {
  return [...FIXTURE_LABELS];
}

export function createFixtureManifest(opts?: {
  content?: string;
  version?: string;
  schemaVersion?: number;
  createdAt?: string;
  artifactPath?: string;
}): { manifest: RecoveryArtifactManifest; content: string } {
  const content = opts?.content ?? "FIXTURE recovery artifact payload";
  const expectedChecksum = checksumContent(content);
  const manifest: RecoveryArtifactManifest = {
    manifestId:
      "rman_" +
      createHash("sha256").update(expectedChecksum).digest("hex").slice(0, 10),
    version: opts?.version ?? "1.0.0-fixture",
    expectedChecksum,
    artifactPath: opts?.artifactPath ?? "fixture://recovery-artifact",
    createdAt: opts?.createdAt ?? new Date().toISOString(),
    schemaVersion: opts?.schemaVersion ?? CURRENT_SCHEMA_VERSION,
    fixtureLabels: fixtureLabels(),
  };
  return { manifest, content };
}

export function createFixtureSource(opts?: {
  content?: string;
  sourceId?: string;
}): { source: RecoverySource; content: string } {
  const { manifest, content } = createFixtureManifest({
    content: opts?.content,
  });
  const sourceHash = checksumContent(content);
  const source: RecoverySource = {
    sourceId: opts?.sourceId ?? "src_fixture_1",
    sourceHash,
    manifest,
    provenance: "FIXTURE",
    fixtureLabels: fixtureLabels(),
  };
  return { source, content };
}

export function createFixtureTempTarget(subpath = "sim"): RecoveryTarget {
  return {
    kind: "TEMP_FIXTURE_TARGET",
    path: subpath,
    label: "FIXTURE temp target",
  };
}

export function createFixtureSandboxTarget(subpath = "box"): RecoveryTarget {
  return {
    kind: "SANDBOX_TARGET",
    path: subpath,
    label: "FIXTURE sandbox target",
  };
}

/**
 * Full fixture-backed recovery snapshot for smoke/CC placeholders.
 * Fixture VALIDATION_PASS NEVER sets LIVE_RECOVERY_VERIFIED.
 */
export function buildFixtureRecoverySnapshot(opts?: {
  runId?: string;
  recoveryId?: string;
}): {
  record: RecoveryRecord;
  report: RecoveryReport;
  content: string;
} {
  const recoveryId = opts?.recoveryId ?? "rcv_fixture_1";
  const { source, content } = createFixtureSource();
  const target = createFixtureTempTarget("snapshot");
  const plan = buildRecoveryPlan({
    recoveryId,
    source,
    target,
    fixtureLabels: fixtureLabels(),
  });
  void plan;
  const exec = executeFixtureRestore({
    recoveryId,
    runId: opts?.runId ?? "fixture-run",
    source,
    sourceContent: content,
    target,
    fixtureLabels: fixtureLabels(),
    cleanup: true,
  });
  const receipt = buildReceipt({
    recoveryId,
    sourceHash: source.sourceHash,
    targetKind: target.kind,
    targetPath: exec.targetPath,
    outcome: exec.detail,
    status: exec.status,
    fixtureLabels: fixtureLabels(),
  });
  const record: RecoveryRecord = {
    ...exec.record,
    receiptId: receipt.receiptId,
  };
  const report = buildRecoveryReport({
    runId: opts?.runId ?? "fixture-run",
    status: exec.status,
    recordCount: 1,
    receiptCount: 1,
    fixtureLabels: fixtureLabels(),
    notes: [
      "FIXTURE snapshot only",
      "LIVE_RECOVERY_VERIFIED=NO",
      "LIVE_RECOVERY_AUTHORIZED=NO",
    ],
  });
  return { record, report, content };
}
