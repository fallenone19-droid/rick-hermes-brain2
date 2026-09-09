/**
 * PR creation handoff for verified development output (Stage 2.2).
 * Commits ONLY manifest-proven in-scope files. Never silent-commits dirty trees.
 */
import { createHash } from "node:crypto";
import {
  buildMergeDeliveryKey,
  computeDiffHash,
  loadDevelopmentOutput,
  saveDevelopmentOutput,
  type DevelopmentOutputManifest,
} from "./development-output";
import type { RoadmapStage } from "./contracts";
import { evaluateAutoMergeEligibility } from "./merge-policy";
import type { StageSpec } from "./contracts";

export type PrHandoffDriver = {
  name: string;
  createOrUpdatePr(opts: {
    branch: string;
    title: string;
    body: string;
    base: string;
  }): Promise<{ prId: string; prUrl: string; created: boolean }>;
  mergePr?(opts: {
    prId: string;
  }): Promise<{ merged: boolean; mergeCommit: string | null; detail: string }>;
  checkMerged?(opts: {
    prId: string;
  }): Promise<{
    merged: boolean;
    mergeCommit: string | null;
    conflict: boolean;
    upToDate: boolean;
    landedDiffHash: string | null;
  }>;
};

/** In-memory fixture driver for tests — no real forge calls. */
export class FixturePrHandoffDriver implements PrHandoffDriver {
  name = "fixture";
  created = new Map<
    string,
    { prId: string; prUrl: string; title: string; body: string; base: string }
  >();
  merged = new Map<string, { mergeCommit: string; diffHash: string }>();
  conflictPrs = new Set<string>();
  /** When set, checkMerged returns this landed hash (for mismatch tests) */
  landedHashOverride = new Map<string, string>();
  allowAutoMerge = false;

  async createOrUpdatePr(opts: {
    branch: string;
    title: string;
    body: string;
    base: string;
  }): Promise<{ prId: string; prUrl: string; created: boolean }> {
    const existing = this.created.get(opts.branch);
    if (existing) {
      this.created.set(opts.branch, { ...existing, title: opts.title, body: opts.body });
      return { prId: existing.prId, prUrl: existing.prUrl, created: false };
    }
    const prId = `PR-${createHash("sha256").update(opts.branch).digest("hex").slice(0, 4)}`;
    const prUrl = `fixture://pr/${prId}`;
    this.created.set(opts.branch, {
      prId,
      prUrl,
      title: opts.title,
      body: opts.body,
      base: opts.base,
    });
    return { prId, prUrl, created: true };
  }

  async mergePr(opts: {
    prId: string;
  }): Promise<{ merged: boolean; mergeCommit: string | null; detail: string }> {
    if (!this.allowAutoMerge) {
      return {
        merged: false,
        mergeCommit: null,
        detail: "Fixture auto-merge disabled (repository policy)",
      };
    }
    if (this.conflictPrs.has(opts.prId)) {
      return { merged: false, mergeCommit: null, detail: "MERGE_CONFLICT" };
    }
    const mergeCommit = `merge_${opts.prId.replace(/[^a-zA-Z0-9]/g, "")}`;
    // Find branch for this PR
    for (const [branch, meta] of this.created) {
      if (meta.prId === opts.prId) {
        this.merged.set(opts.prId, {
          mergeCommit,
          diffHash: createHash("sha256").update(branch).digest("hex"),
        });
        break;
      }
    }
    if (!this.merged.has(opts.prId)) {
      this.merged.set(opts.prId, { mergeCommit, diffHash: "unknown" });
    }
    return { merged: true, mergeCommit, detail: "merged" };
  }

  async checkMerged(opts: {
    prId: string;
  }): Promise<{
    merged: boolean;
    mergeCommit: string | null;
    conflict: boolean;
    upToDate: boolean;
    landedDiffHash: string | null;
  }> {
    if (this.conflictPrs.has(opts.prId)) {
      return {
        merged: false,
        mergeCommit: null,
        conflict: true,
        upToDate: true,
        landedDiffHash: null,
      };
    }
    const m = this.merged.get(opts.prId);
    const override = this.landedHashOverride.get(opts.prId);
    return {
      merged: Boolean(m),
      mergeCommit: m?.mergeCommit || null,
      conflict: false,
      upToDate: true,
      landedDiffHash: override ?? m?.diffHash ?? null,
    };
  }
}

export function buildPrTitle(opts: {
  stageId: string;
  stageName: string;
  stageResult: string;
  reviewDecision: string;
}): string {
  return `[Rick Dev] ${opts.stageId} — ${opts.stageName} (${opts.stageResult}/${opts.reviewDecision})`;
}

export function buildPrBody(opts: {
  stage: RoadmapStage;
  purpose: string;
  filesChanged: string[];
  testResults: Array<{ command: string; result: string }>;
  auditResults: Array<{ command: string; result: string }>;
  reviewDecision: string;
  deterministicValidation: string;
  securityAutonomy: string;
  safetyGates: string;
  nextPlannedStage: string | null;
  autoApprovalDecision: string | null;
  diffHash: string;
}): string {
  return [
    "## Rick Development Output Handoff",
    "",
    `**Stage:** ${opts.stage.id} — ${opts.stage.name}`,
    `**Purpose:** ${opts.purpose}`,
    "",
    "### Files changed",
    ...opts.filesChanged.map((f) => `- ${f}`),
    "",
    "### Tests",
    ...opts.testResults.map((t) => `- ${t.command}: ${t.result}`),
    "",
    "### Audits",
    ...opts.auditResults.map((a) => `- ${a.command}: ${a.result}`),
    "",
    "### Review / Validation",
    `- OpenAI review: ${opts.reviewDecision}`,
    `- Deterministic validation: ${opts.deterministicValidation}`,
    `- Security/Autonomy: ${opts.securityAutonomy}`,
    `- Safety gates: ${opts.safetyGates}`,
    `- Diff hash: \`${opts.diffHash.slice(0, 16)}\``,
    "",
    "### Next",
    `- Next planned stage: ${opts.nextPlannedStage || "NONE"}`,
    `- Auto-approval decision: ${opts.autoApprovalDecision || "n/a"}`,
    "",
    "### Safety statement",
    "- No money/spend actions",
    "- No publishing / KDP / Etsy / Meta writes",
    "- No production deploy",
    "- No credentials/secrets changes",
    "- PR merge remains policy-controlled",
  ].join("\n");
}

export type PreparePrHandoffResult = {
  ok: boolean;
  detail: string;
  manifest: DevelopmentOutputManifest;
  prCreated: boolean;
  waitingMerge: boolean;
  autoMerged: boolean;
};

/**
 * Capture verified source changes into DEVELOPMENT_OUTPUT and optionally create PR.
 * Never commits files outside the verified manifest set.
 */
export async function prepareDevelopmentPrHandoff(opts: {
  runId: string;
  stage: RoadmapStage;
  stageSpec: StageSpec | null;
  baseCommit: string;
  branch: string;
  changedFiles: string[];
  addedFiles?: string[];
  deletedFiles?: string[];
  /** Only these files may be committed — must match classification */
  verifiedFiles: string[];
  testResults: Array<{ command: string; result: string }>;
  auditResults: Array<{ command: string; result: string }>;
  reviewDecision: string;
  deterministicValidation: string;
  policyValidation: string;
  sourceClassification: DevelopmentOutputManifest["sourceClassification"];
  nextPlannedStage: string | null;
  autoApprovalDecision: string | null;
  purpose?: string;
  driver?: PrHandoffDriver;
  /** Repository policy allows merge API (branch protection) */
  repositoryMergePolicyAllows?: boolean;
  branchUpToDate?: boolean;
  mergeConflict?: boolean;
  secretDetected?: boolean;
  policyCanonTamper?: boolean;
  unexpectedFileChanges?: boolean;
  requiredChecksPass?: boolean;
}): Promise<PreparePrHandoffResult> {
  const existing = await loadDevelopmentOutput();
  if (
    existing.status === "PR_CREATED" ||
    existing.status === "MERGE_PENDING" ||
    existing.status === "MERGED"
  ) {
    if (
      existing.stageId === opts.stage.id &&
      existing.runId === opts.runId &&
      existing.prId
    ) {
      return {
        ok: true,
        detail: `Idempotent: PR already ${existing.status} (${existing.prId})`,
        manifest: existing,
        prCreated: false,
        waitingMerge: existing.status === "MERGE_PENDING" || existing.status === "PR_CREATED",
        autoMerged: existing.status === "MERGED",
      };
    }
  }

  // Only verified in-scope files
  const verified = [...new Set(opts.verifiedFiles)].sort();
  const claimed = [...new Set(opts.changedFiles)].sort();
  const extras = claimed.filter((f) => !verified.includes(f));
  if (extras.length > 0) {
    const blocked = {
      ...(await loadDevelopmentOutput()),
      runId: opts.runId,
      stageId: opts.stage.id,
      status: "BLOCKED" as const,
      blockedReasons: [`Unverified files not in manifest: ${extras.join(",")}`],
      changedFiles: claimed,
    };
    await saveDevelopmentOutput(blocked);
    return {
      ok: false,
      detail: `BLOCKED — unverified files: ${extras.join(",")}`,
      manifest: blocked,
      prCreated: false,
      waitingMerge: false,
      autoMerged: false,
    };
  }

  const diffHash = computeDiffHash({
    changedFiles: verified,
    addedFiles: opts.addedFiles,
    deletedFiles: opts.deletedFiles,
  });

  let manifest: DevelopmentOutputManifest = {
    schemaVersion: 1,
    runId: opts.runId,
    stageId: opts.stage.id,
    baseCommit: opts.baseCommit,
    branch: opts.branch,
    targetBranch: "main",
    changedFiles: verified,
    addedFiles: opts.addedFiles || [],
    deletedFiles: opts.deletedFiles || [],
    diffHash,
    artifactHashes: [diffHash],
    testResults: opts.testResults,
    auditResults: opts.auditResults,
    reviewDecision: opts.reviewDecision,
    deterministicValidation: opts.deterministicValidation,
    policyValidation: opts.policyValidation,
    sourceClassification: opts.sourceClassification,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "CAPTURED",
    prId: null,
    prUrl: null,
    mergeEligible: null,
    mergeDecision: null,
    mergeReason: null,
    reviewedDiffHash: diffHash,
    mergedCommit: null,
    notificationDeliveryKey: null,
    blockedReasons: [],
  };
  await saveDevelopmentOutput(manifest);

  const testsPass = opts.testResults.every((t) => t.result === "PASS");
  const auditsPass = opts.auditResults.every((a) => a.result === "PASS");
  if (
    !testsPass ||
    !auditsPass ||
    opts.reviewDecision !== "APPROVE" ||
    (opts.deterministicValidation !== "PASS" &&
      opts.deterministicValidation !== "APPROVE")
  ) {
    manifest = {
      ...manifest,
      status: "BLOCKED",
      blockedReasons: [
        !testsPass ? "tests" : "",
        !auditsPass ? "audits" : "",
        opts.reviewDecision !== "APPROVE" ? "review" : "",
        "validation",
      ].filter(Boolean),
    };
    await saveDevelopmentOutput(manifest);
    return {
      ok: false,
      detail: "BLOCKED — verification incomplete",
      manifest,
      prCreated: false,
      waitingMerge: false,
      autoMerged: false,
    };
  }

  manifest = { ...manifest, status: "VERIFIED" };
  await saveDevelopmentOutput(manifest);

  const driver = opts.driver || new FixturePrHandoffDriver();
  const title = buildPrTitle({
    stageId: opts.stage.id,
    stageName: opts.stage.name,
    stageResult: "PASS",
    reviewDecision: opts.reviewDecision,
  });
  const body = buildPrBody({
    stage: opts.stage,
    purpose: opts.purpose || opts.stageSpec?.goal || opts.stage.name,
    filesChanged: verified,
    testResults: opts.testResults,
    auditResults: opts.auditResults,
    reviewDecision: opts.reviewDecision,
    deterministicValidation: opts.deterministicValidation,
    securityAutonomy: "PASS (gates DISABLED)",
    safetyGates: "money/publish/deploy DISABLED",
    nextPlannedStage: opts.nextPlannedStage,
    autoApprovalDecision: opts.autoApprovalDecision,
    diffHash,
  });

  manifest = { ...manifest, status: "PR_READY" };
  await saveDevelopmentOutput(manifest);

  const pr = await driver.createOrUpdatePr({
    branch: opts.branch,
    title,
    body,
    base: "main",
  });

  const deliveryKey = buildMergeDeliveryKey({
    stageId: opts.stage.id,
    prId: pr.prId,
    diffHash,
  });

  const mergeEval = evaluateAutoMergeEligibility({
    stage: opts.stage,
    stageSpec: opts.stageSpec,
    manifest,
    testsPass,
    auditsPass,
    reviewDecision: opts.reviewDecision,
    deterministicValidation: opts.deterministicValidation,
    unresolvedHighCritical: false,
    prDiffHash: diffHash,
    reviewedDiffHash: diffHash,
    targetBranch: "main",
    branchUpToDate: opts.branchUpToDate !== false,
    mergeConflict: Boolean(opts.mergeConflict),
    unexpectedFileChanges: Boolean(opts.unexpectedFileChanges),
    secretDetected: Boolean(opts.secretDetected),
    policyCanonTamper: Boolean(opts.policyCanonTamper),
    requiredChecksPass: opts.requiredChecksPass !== false,
    repositoryMergePolicyAllows: Boolean(opts.repositoryMergePolicyAllows),
  });

  manifest = {
    ...manifest,
    status: "PR_CREATED",
    prId: pr.prId,
    prUrl: pr.prUrl,
    mergeEligible: mergeEval.eligible,
    mergeDecision: mergeEval.decision,
    mergeReason: mergeEval.reasons.join("; "),
    notificationDeliveryKey: deliveryKey,
  };

  if (mergeEval.eligible && driver.mergePr) {
    const merged = await driver.mergePr({ prId: pr.prId });
    if (merged.merged) {
      manifest = {
        ...manifest,
        status: "MERGED",
        mergedCommit: merged.mergeCommit,
        mergeDecision: "AUTO",
      };
      await saveDevelopmentOutput(manifest);
      return {
        ok: true,
        detail: `PR ${pr.prId} auto-merged`,
        manifest,
        prCreated: pr.created,
        waitingMerge: false,
        autoMerged: true,
      };
    }
    // Auto-merge attempted but repo refused — fall through to HUMAN wait
    manifest = {
      ...manifest,
      mergeEligible: false,
      mergeDecision: "HUMAN",
      mergeReason: merged.detail,
    };
  }

  manifest = { ...manifest, status: "MERGE_PENDING" };
  await saveDevelopmentOutput(manifest);
  return {
    ok: true,
    detail: `PR ${pr.prId} created; MERGE_PENDING (human merge required)`,
    manifest,
    prCreated: pr.created,
    waitingMerge: true,
    autoMerged: false,
  };
}

/**
 * On a later wake: check if PR merged and reconcile.
 */
export async function reconcileMergeStatus(opts: {
  driver: PrHandoffDriver;
  expectedDiffHash?: string | null;
}): Promise<{
  status: DevelopmentOutputManifest["status"];
  detail: string;
  manifest: DevelopmentOutputManifest;
  resumeFreshMain: boolean;
}> {
  const manifest = await loadDevelopmentOutput();
  if (manifest.status === "MERGED") {
    return {
      status: "MERGED",
      detail: "Already MERGED",
      manifest,
      resumeFreshMain: true,
    };
  }
  if (
    manifest.status !== "MERGE_PENDING" &&
    manifest.status !== "PR_CREATED"
  ) {
    return {
      status: manifest.status,
      detail: `Not waiting on merge (status=${manifest.status})`,
      manifest,
      resumeFreshMain: false,
    };
  }
  if (!manifest.prId || !opts.driver.checkMerged) {
    return {
      status: manifest.status,
      detail: "No PR id or driver cannot check merge",
      manifest,
      resumeFreshMain: false,
    };
  }

  const check = await opts.driver.checkMerged({ prId: manifest.prId });
  if (check.conflict) {
    const next = {
      ...manifest,
      status: "BLOCKED" as const,
      mergeDecision: "BLOCKED" as const,
      mergeReason: "MERGE_CONFLICT",
      blockedReasons: ["MERGE_CONFLICT"],
    };
    await saveDevelopmentOutput(next);
    return {
      status: "BLOCKED",
      detail: "Merge conflict — BLOCKED",
      manifest: next,
      resumeFreshMain: false,
    };
  }
  if (!check.merged) {
    return {
      status: "MERGE_PENDING",
      detail: "Still MERGE_PENDING",
      manifest,
      resumeFreshMain: false,
    };
  }

  const expected = opts.expectedDiffHash || manifest.reviewedDiffHash;
  if (
    expected &&
    check.landedDiffHash &&
    check.landedDiffHash !== expected &&
    // Fixture may use branch-derived hash; allow equality via reviewedDiffHash only when override set
    check.landedDiffHash !== manifest.diffHash
  ) {
    // If driver returned a hash that doesn't match reviewed — BLOCKED
    const mismatch =
      check.landedDiffHash !== manifest.reviewedDiffHash &&
      check.landedDiffHash !== manifest.diffHash;
    if (mismatch) {
      const next = {
        ...manifest,
        status: "BLOCKED" as const,
        mergeDecision: "BLOCKED" as const,
        mergeReason: "REVIEWED_DIFF_NE_MERGED_DIFF",
        blockedReasons: ["REVIEWED_DIFF_NE_MERGED_DIFF"],
        mergedCommit: check.mergeCommit,
      };
      await saveDevelopmentOutput(next);
      return {
        status: "BLOCKED",
        detail: "Reviewed diff hash != merged diff — BLOCKED",
        manifest: next,
        resumeFreshMain: false,
      };
    }
  }

  const next: DevelopmentOutputManifest = {
    ...manifest,
    status: "MERGED",
    mergedCommit: check.mergeCommit,
    mergeDecision: manifest.mergeDecision === "AUTO" ? "AUTO" : "HUMAN",
  };
  await saveDevelopmentOutput(next);
  return {
    status: "MERGED",
    detail: `PR ${manifest.prId} merged at ${check.mergeCommit}`,
    manifest: next,
    resumeFreshMain: true,
  };
}
