/**
 * DEVELOPMENT_OUTPUT.json — durable manifest for stage-produced code (Stage 2.2).
 */
import path from "node:path";
import { createHash } from "node:crypto";
import { writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";
import type { SourceOutputClass } from "./source-output";

export const DEVELOPMENT_OUTPUT_PATH = path.join(
  DEV_ROOT,
  "DEVELOPMENT_OUTPUT.json",
);

export type DevelopmentOutputStatus =
  | "NONE"
  | "CAPTURED"
  | "VERIFIED"
  | "PR_READY"
  | "PR_CREATED"
  | "MERGE_POLICY_PASS"
  | "AUTO_MERGE_REQUESTED"
  | "MERGE_PENDING"
  | "MERGED"
  | "FRESH_MAIN_RECONCILED"
  | "REJECTED"
  | "BLOCKED";

export type DevelopmentOutputManifest = {
  schemaVersion: 1;
  runId: string | null;
  stageId: string | null;
  baseCommit: string | null;
  /** Explicit source-output baseline (same as baseCommit when captured at run start). */
  sourceBaseCommit: string | null;
  sourceBaseTreeHash: string | null;
  sourceFinalCommit: string | null;
  sourceDiffHash: string | null;
  branch: string | null;
  targetBranch: string;
  changedFiles: string[];
  addedFiles: string[];
  deletedFiles: string[];
  diffHash: string | null;
  artifactHashes: string[];
  testResults: Array<{ command: string; result: string }>;
  auditResults: Array<{ command: string; result: string }>;
  reviewDecision: string | null;
  deterministicValidation: string | null;
  policyValidation: string | null;
  sourceClassification: SourceOutputClass | null;
  createdAt: string | null;
  updatedAt: string;
  status: DevelopmentOutputStatus;
  prId: string | null;
  prUrl: string | null;
  mergeEligible: boolean | null;
  mergeDecision: "AUTO" | "HUMAN" | "BLOCKED" | null;
  mergeReason: string | null;
  reviewedDiffHash: string | null;
  mergedCommit: string | null;
  notificationDeliveryKey: string | null;
  blockedReasons: string[];
  /** Stage 2.3 operator-facing merge lifecycle */
  mergeState: "NONE" | "WAITING" | "REQUESTED" | "MERGED" | "BLOCKED";
  autoMergeEnabled: boolean;
  mergePolicyVersion: string | null;
  safeMergeClass: string | null;
  autoMergeRequestedAt: string | null;
  mergedAt: string | null;
};

export function emptyDevelopmentOutput(
  partial?: Partial<DevelopmentOutputManifest>,
): DevelopmentOutputManifest {
  return {
    schemaVersion: 1,
    runId: null,
    stageId: null,
    baseCommit: null,
    sourceBaseCommit: null,
    sourceBaseTreeHash: null,
    sourceFinalCommit: null,
    sourceDiffHash: null,
    branch: null,
    targetBranch: "main",
    changedFiles: [],
    addedFiles: [],
    deletedFiles: [],
    diffHash: null,
    artifactHashes: [],
    testResults: [],
    auditResults: [],
    reviewDecision: null,
    deterministicValidation: null,
    policyValidation: null,
    sourceClassification: null,
    createdAt: null,
    updatedAt: new Date().toISOString(),
    status: "NONE",
    prId: null,
    prUrl: null,
    mergeEligible: null,
    mergeDecision: null,
    mergeReason: null,
    reviewedDiffHash: null,
    mergedCommit: null,
    notificationDeliveryKey: null,
    blockedReasons: [],
    mergeState: "NONE",
    autoMergeEnabled: false,
    mergePolicyVersion: null,
    safeMergeClass: null,
    autoMergeRequestedAt: null,
    mergedAt: null,
    ...partial,
  };
}

export async function loadDevelopmentOutput(): Promise<DevelopmentOutputManifest> {
  const existing = await readJson<DevelopmentOutputManifest>(
    DEVELOPMENT_OUTPUT_PATH,
  );
  if (!existing || existing.schemaVersion !== 1) {
    return emptyDevelopmentOutput();
  }
  return emptyDevelopmentOutput(existing);
}

export async function saveDevelopmentOutput(
  m: DevelopmentOutputManifest,
): Promise<void> {
  await writeAtomicJson(DEVELOPMENT_OUTPUT_PATH, {
    ...m,
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  });
}

export function computeDiffHash(opts: {
  changedFiles: string[];
  addedFiles?: string[];
  deletedFiles?: string[];
  /** Optional unified diff text for stability */
  diffText?: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        changed: [...opts.changedFiles].sort(),
        added: [...(opts.addedFiles || [])].sort(),
        deleted: [...(opts.deletedFiles || [])].sort(),
        diff: opts.diffText || "",
      }),
    )
    .digest("hex");
}

export function buildMergeDeliveryKey(opts: {
  stageId: string;
  prId: string;
  diffHash: string;
}): string {
  return createHash("sha256")
    .update(["merge-required", opts.stageId, opts.prId, opts.diffHash].join("|"))
    .digest("hex");
}

export async function clearDevelopmentOutputIfMerged(): Promise<void> {
  const m = await loadDevelopmentOutput();
  if (m.status === "MERGED" || m.status === "FRESH_MAIN_RECONCILED") {
    await saveDevelopmentOutput(
      emptyDevelopmentOutput({
        status: "NONE",
        stageId: m.stageId,
        mergedCommit: m.mergedCommit,
        reviewedDiffHash: m.reviewedDiffHash,
        mergeState: "MERGED",
        autoMergeEnabled: m.autoMergeEnabled,
        mergePolicyVersion: m.mergePolicyVersion,
        safeMergeClass: m.safeMergeClass,
        mergedAt: m.mergedAt,
      }),
    );
  }
}

export function deriveMergeState(
  m: DevelopmentOutputManifest,
): DevelopmentOutputManifest["mergeState"] {
  if (m.status === "BLOCKED" || m.mergeDecision === "BLOCKED") return "BLOCKED";
  if (m.status === "MERGED" || m.status === "FRESH_MAIN_RECONCILED") return "MERGED";
  if (m.status === "AUTO_MERGE_REQUESTED") return "REQUESTED";
  if (
    m.status === "MERGE_PENDING" ||
    m.status === "PR_CREATED" ||
    m.status === "MERGE_POLICY_PASS"
  ) {
    return "WAITING";
  }
  return m.mergeState || "NONE";
}

export async function __resetDevelopmentOutput(): Promise<void> {
  const fs = await import("node:fs/promises");
  try {
    await fs.unlink(DEVELOPMENT_OUTPUT_PATH);
  } catch {
    /* ok */
  }
}
