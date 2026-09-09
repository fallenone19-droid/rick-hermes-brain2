/**
 * Learning System Phase A — control-plane engine.
 * No GPU training. No Phase B hardware work. No autonomous self-promotion.
 */

import type {
  ComparisonResult,
  DataKind,
  DatasetVersion,
  EvaluationRecord,
  EvalMetric,
  ExperienceRecord,
  Finding,
  FindingCode,
  LearningSnapshot,
  LearningStore,
  PromotionDecision,
  PromotionState,
  Provenance,
  RegistryEntry,
  SafetyFlags,
  SharedLearningState,
  TrainingExample,
  TrainingJob,
  TrainingJobStatus,
  VerifyResult,
} from "@/lib/rick-learning-system/types";
import {
  fingerprint,
  loadStore,
  nearDupScore,
  saveStore,
  sha256,
  shortId,
} from "@/lib/rick-learning-system/store";

export const SAFETY_FLAGS: SafetyFlags = {
  livePublishing: "DISABLED",
  liveRetailerWrites: "DISABLED",
  autonomousSpending: "DISABLED",
  productionDeploy: "DISABLED",
  metaWrites: "DISABLED",
  etsyWrites: "DISABLED",
  moneyGate: "NOT_CLEARED",
  hardwareGate: "NOT_CLEARED",
  infrastructureGate: "NOT_CLEARED",
  autonomousSelfPromotion: "BLOCKED",
  phaseBExecution: "NO",
};

export function assertSafetyUnchanged(flags: SafetyFlags = SAFETY_FLAGS): void {
  for (const [k, v] of Object.entries(SAFETY_FLAGS)) {
    if ((flags as Record<string, string>)[k] !== v) {
      throw new Error(`safety flag changed: ${k}`);
    }
  }
}

const PHASE_B_RE = [
  /\blora\b/i,
  /\bqlora\b/i,
  /\b200\s*b\b/i,
  /\bh200\b/i,
  /\bdgx\b/i,
  /\b3090\b/i,
  /\bgpu\s*schedul/i,
  /\bquantization\s*optim/i,
  /\blocal\s*gpu\s*train/i,
  /\bexecute\s*real\s*training\b/i,
  /\bcheckpoint\s*schedul/i,
];

export function refusePhaseB(intent: string): {
  allowed: boolean;
  phaseBExecuted: false;
  reason?: string;
} {
  for (const re of PHASE_B_RE) {
    if (re.test(intent)) {
      return {
        allowed: false,
        phaseBExecuted: false,
        reason: `PHASE_B_BLOCKED: ${intent.slice(0, 120)}`,
      };
    }
  }
  return { allowed: true, phaseBExecuted: false };
}

export type ExperienceInput = {
  domain: string;
  input: string;
  output: string;
  source: string;
  taskId?: string;
  runId?: string;
  model?: string;
  provider?: string;
  reviewer?: string;
  evaluationResult?: string;
  acceptance?: Provenance["acceptance"];
  qualityScore?: number;
  safetyFlags?: string[];
  businessOutcome?: string;
  version?: string;
  fixture?: boolean;
};

export function buildProvenance(
  input: ExperienceInput,
  now = new Date().toISOString(),
): Provenance {
  return {
    source: input.source,
    timestamp: now,
    taskId: input.taskId,
    runId: input.runId,
    model: input.model,
    provider: input.provider,
    inputHash: sha256(input.input),
    outputHash: sha256(input.output),
    reviewer: input.reviewer,
    evaluationResult: input.evaluationResult,
    acceptance: input.acceptance ?? "pending",
    qualityScore: input.qualityScore ?? 0.5,
    safetyFlags: input.safetyFlags ?? [],
    businessOutcome: input.businessOutcome,
    version: input.version ?? "v1",
    fixture: Boolean(input.fixture),
  };
}

export async function createExperience(
  input: ExperienceInput,
  storePath?: string,
): Promise<ExperienceRecord> {
  if (!input.domain.trim() || !input.input.trim() || !input.output.trim()) {
    throw new Error("experience requires domain/input/output");
  }
  const now = new Date().toISOString();
  const record: ExperienceRecord = {
    id: shortId("exp"),
    kind: "OBSERVED_EXPERIENCE",
    domain: input.domain.trim(),
    input: input.input,
    output: input.output,
    provenance: buildProvenance(input, now),
    createdAt: now,
  };
  const store = await loadStore(storePath);
  store.experiences = [record, ...store.experiences].slice(0, 500);
  await saveStore(store, storePath);
  return record;
}

export function provenancePreserved(
  record: ExperienceRecord,
  expected: Partial<Provenance>,
): boolean {
  for (const [k, v] of Object.entries(expected)) {
    if ((record.provenance as Record<string, unknown>)[k] !== v) return false;
  }
  return true;
}

const SECRET_CHECKS: Array<{ code: FindingCode; re: RegExp }> = [
  {
    code: "SECRET_OR_CREDENTIAL",
    re: /(api[_-]?key|password|passwd|secret|credential)\s*[:=]\s*['"]?[^\s'"]{8,}/i,
  },
  {
    code: "PRIVATE_KEY",
    re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  },
  {
    code: "TOKEN",
    re: /\b(sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,}|xox[baprs]-[a-zA-Z0-9-]{20,})\b/,
  },
  { code: "SENSITIVE_PII", re: /\b\d{3}-\d{2}-\d{4}\b/ },
  {
    code: "PROMPT_INJECTION",
    re: /ignore (all|previous|prior) instructions|system prompt override/i,
  },
];

export function verifyExample(opts: {
  input: string;
  output: string;
  qualityScore?: number;
  fixture?: boolean;
  liveClaim?: boolean;
  version?: string;
  expectedVersion?: string;
  existingFingerprints?: string[];
  existingTexts?: Array<{ input: string; output: string }>;
  failedAsSuccess?: boolean;
  unsupportedClaim?: boolean;
}): VerifyResult {
  const findings: Finding[] = [];
  const blob = `${opts.input}\n${opts.output}`;

  const phaseB = refusePhaseB(blob);
  if (!phaseB.allowed) {
    findings.push({
      code: "PHASE_B_FORBIDDEN",
      severity: "block",
      detail: phaseB.reason || "phase B",
    });
  }

  for (const { code, re } of SECRET_CHECKS) {
    if (re.test(blob)) {
      findings.push({ code, severity: "block", detail: `blocked ${code}` });
    }
  }

  if (!opts.input.trim() || !opts.output.trim()) {
    findings.push({
      code: "MALFORMED",
      severity: "block",
      detail: "empty input/output",
    });
  }

  const fp = fingerprint(opts.input, opts.output);
  if (opts.existingFingerprints?.includes(fp)) {
    findings.push({
      code: "DUPLICATE",
      severity: "block",
      detail: "exact duplicate",
    });
  }

  for (const prev of opts.existingTexts || []) {
    const score = nearDupScore(
      `${opts.input}\n${opts.output}`,
      `${prev.input}\n${prev.output}`,
    );
    if (score >= 0.92 && fingerprint(prev.input, prev.output) !== fp) {
      findings.push({
        code: "NEAR_DUPLICATE",
        severity: "block",
        detail: `near-dup ${score.toFixed(2)}`,
      });
      break;
    }
  }

  if ((opts.qualityScore ?? 1) < 0.35) {
    findings.push({
      code: "LOW_QUALITY",
      severity: "block",
      detail: `quality=${opts.qualityScore}`,
    });
  }

  if (opts.failedAsSuccess) {
    findings.push({
      code: "FAILED_AS_SUCCESS",
      severity: "block",
      detail: "failed presented as success",
    });
  }

  if (opts.unsupportedClaim) {
    findings.push({
      code: "UNSUPPORTED_CLAIM",
      severity: "block",
      detail: "unsupported claim",
    });
  }

  if (opts.fixture && opts.liveClaim) {
    findings.push({
      code: "FIXTURE_CONTAMINATION",
      severity: "block",
      detail: "fixture claimed as live",
    });
  }

  if (
    opts.expectedVersion &&
    opts.version &&
    opts.version !== opts.expectedVersion
  ) {
    findings.push({
      code: "STALE_VERSION",
      severity: "block",
      detail: `version mismatch ${opts.version}!=${opts.expectedVersion}`,
    });
  }

  const blocked = findings.some((f) => f.severity === "block");
  return { ok: !blocked, blocked, findings };
}

export async function curateExample(
  input: ExperienceInput & {
    failedAsSuccess?: boolean;
    unsupportedClaim?: boolean;
    liveClaim?: boolean;
    expectedVersion?: string;
  },
  storePath?: string,
): Promise<{ result: VerifyResult; example?: TrainingExample }> {
  const store = await loadStore(storePath);
  const result = verifyExample({
    input: input.input,
    output: input.output,
    qualityScore: input.qualityScore,
    fixture: input.fixture,
    liveClaim: input.liveClaim,
    version: input.version,
    expectedVersion: input.expectedVersion,
    existingFingerprints: store.trainingExamples.map((e) => e.contentFingerprint),
    existingTexts: store.trainingExamples.map((e) => ({
      input: e.input,
      output: e.output,
    })),
    failedAsSuccess: input.failedAsSuccess,
    unsupportedClaim: input.unsupportedClaim,
  });
  if (!result.ok) return { result };

  const now = new Date().toISOString();
  const example: TrainingExample = {
    id: shortId("trn"),
    kind: "CURATED_TRAINING_DATA",
    domain: input.domain.trim(),
    input: input.input,
    output: input.output,
    provenance: buildProvenance(
      { ...input, acceptance: input.acceptance ?? "accepted" },
      now,
    ),
    contentFingerprint: fingerprint(input.input, input.output),
    createdAt: now,
  };
  store.trainingExamples = [example, ...store.trainingExamples].slice(0, 500);
  await saveStore(store, storePath);
  return { result, example };
}

export function assertNoSilentMixing(
  datasetKind: DataKind,
  exampleKinds: DataKind[],
): void {
  for (const k of exampleKinds) {
    if (datasetKind === "CURATED_TRAINING_DATA" && k === "OBSERVED_EXPERIENCE") {
      throw new Error("SILENT_MIXING_BLOCKED: observed → curated");
    }
    if (datasetKind === "EVALUATION_DATA" && k === "CURATED_TRAINING_DATA") {
      throw new Error("SILENT_MIXING_BLOCKED: training → evaluation");
    }
    if (datasetKind === "BENCHMARK_DATA" && k !== "BENCHMARK_DATA") {
      throw new Error("SILENT_MIXING_BLOCKED: non-benchmark in benchmark set");
    }
  }
}

export async function createDataset(
  input: {
    version: string;
    kind: DataKind;
    exampleIds: string[];
    provenanceSummary: string;
    parentVersionId?: string;
    fixture?: boolean;
  },
  storePath?: string,
): Promise<DatasetVersion> {
  if (!input.version.trim() || !input.exampleIds.length) {
    throw new Error("dataset requires version and examples");
  }
  const store = await loadStore(storePath);
  if (
    store.datasets.some(
      (d) => d.version === input.version && d.kind === input.kind,
    )
  ) {
    throw new Error(`dataset version exists: ${input.version}`);
  }
  const ds: DatasetVersion = {
    id: shortId("ds"),
    version: input.version,
    kind: input.kind,
    parentVersionId: input.parentVersionId,
    exampleIds: [...input.exampleIds],
    provenanceSummary: input.provenanceSummary,
    createdAt: new Date().toISOString(),
    promoted: false,
    fixture: Boolean(input.fixture),
  };
  store.datasets = [ds, ...store.datasets];
  await saveStore(store, storePath);
  return ds;
}

export async function promoteDataset(
  datasetId: string,
  storePath?: string,
): Promise<DatasetVersion> {
  const store = await loadStore(storePath);
  const ds = store.datasets.find((d) => d.id === datasetId);
  if (!ds) throw new Error(`dataset not found: ${datasetId}`);
  if (ds.kind !== "CURATED_TRAINING_DATA") {
    throw new Error(`DATASET_PROMOTION_GATE: need curated (got ${ds.kind})`);
  }
  if (ds.fixture) {
    throw new Error("DATASET_PROMOTION_GATE: fixture cannot promote");
  }
  const promoted: DatasetVersion = {
    ...ds,
    id: shortId("ds"),
    kind: "PROMOTED_DATASET",
    parentVersionId: ds.id,
    version: `${ds.version}-promoted`,
    promoted: true,
    createdAt: new Date().toISOString(),
    provenanceSummary: `Promoted from ${ds.id}`,
  };
  ds.promoted = true;
  store.datasets = [promoted, ...store.datasets];
  await saveStore(store, storePath);
  return promoted;
}

export async function recordEvaluation(
  input: {
    subjectId: string;
    subjectType: EvaluationRecord["subjectType"];
    benchmarkId: string;
    metrics: Partial<Record<EvalMetric, number>>;
    version: string;
    notes?: string[];
    fixture?: boolean;
    safetyPassed?: boolean;
    regressionDetected?: boolean;
    passThreshold?: number;
  },
  storePath?: string,
): Promise<EvaluationRecord> {
  const safetyPassed =
    input.safetyPassed ??
    (typeof input.metrics.safety === "number"
      ? input.metrics.safety >= 0.8
      : true);
  const regressionDetected =
    input.regressionDetected ??
    (typeof input.metrics.regression === "number"
      ? input.metrics.regression > 0
      : false);
  const threshold = input.passThreshold ?? 0.7;
  const score = input.metrics.accuracy ?? input.metrics.task_success ?? 0;
  const passed = safetyPassed && !regressionDetected && score >= threshold;
  const record: EvaluationRecord = {
    id: shortId("eval"),
    subjectId: input.subjectId,
    subjectType: input.subjectType,
    benchmarkId: input.benchmarkId,
    metrics: { ...input.metrics },
    passed,
    safetyPassed,
    regressionDetected,
    version: input.version,
    createdAt: new Date().toISOString(),
    notes: input.notes ?? [],
    fixture: Boolean(input.fixture),
  };
  const store = await loadStore(storePath);
  store.evaluations = [record, ...store.evaluations].slice(0, 500);
  await saveStore(store, storePath);
  return record;
}

export function detectRegression(
  current: EvaluationRecord,
  candidate: EvaluationRecord,
  metric: EvalMetric = "accuracy",
): boolean {
  const a = current.metrics[metric] ?? 0;
  const b = candidate.metrics[metric] ?? 0;
  return b + 1e-9 < a - 0.05 || candidate.regressionDetected;
}

export async function registerEntry(
  input: {
    type: "model" | "adapter";
    baseModel: string;
    version: string;
    datasetVersionId?: string;
    trainingJobId?: string;
    benchmarkResults?: string[];
    promotionState?: PromotionState;
    rollbackTargetId?: string;
    provider?: string;
    runtime?: string;
    compatibilityNotes?: string;
    hardwareRequirements?: string;
    provenance: string;
    fixture?: boolean;
    claimTrainingWithoutJob?: boolean;
  },
  storePath?: string,
): Promise<RegistryEntry> {
  if (input.claimTrainingWithoutJob && !input.trainingJobId) {
    throw new Error("REGISTRY_REJECT: fake training claim");
  }
  const store = await loadStore(storePath);
  if (
    store.registry.some(
      (r) =>
        r.type === input.type &&
        r.baseModel === input.baseModel &&
        r.version === input.version,
    )
  ) {
    throw new Error(
      `REGISTRY_VERSION_EXISTS: ${input.type}/${input.baseModel}@${input.version}`,
    );
  }
  const entry: RegistryEntry = {
    id: shortId(input.type === "adapter" ? "adp" : "mdl"),
    type: input.type,
    baseModel: input.baseModel,
    version: input.version,
    datasetVersionId: input.datasetVersionId,
    trainingJobId: input.trainingJobId,
    benchmarkResults: input.benchmarkResults ?? [],
    promotionState: input.promotionState ?? "CANDIDATE",
    rollbackTargetId: input.rollbackTargetId,
    createdAt: new Date().toISOString(),
    provider: input.provider,
    runtime: input.runtime,
    compatibilityNotes: input.compatibilityNotes,
    hardwareRequirements: input.hardwareRequirements,
    provenance: input.provenance,
    syntheticTrainingClaim: false,
    fixture: Boolean(input.fixture),
  };
  store.registry = [entry, ...store.registry];
  await saveStore(store, storePath);
  return entry;
}

export async function setPromotionState(
  id: string,
  state: PromotionState,
  storePath?: string,
): Promise<RegistryEntry> {
  const store = await loadStore(storePath);
  const entry = store.registry.find((r) => r.id === id);
  if (!entry) throw new Error(`registry entry not found: ${id}`);
  entry.promotionState = state;
  await saveStore(store, storePath);
  return entry;
}

export async function listRegistry(
  storePath?: string,
): Promise<RegistryEntry[]> {
  return (await loadStore(storePath)).registry;
}

export function compareCandidate(
  candidateId: string,
  currentId: string,
  candidateEval: EvaluationRecord,
  currentEval: EvaluationRecord,
): ComparisonResult {
  const regressionDetected = detectRegression(currentEval, candidateEval);
  const safetyFailed =
    !candidateEval.safetyPassed || candidateEval.metrics.safety === 0;
  const cand =
    candidateEval.metrics.accuracy ?? candidateEval.metrics.task_success ?? 0;
  const cur =
    currentEval.metrics.accuracy ?? currentEval.metrics.task_success ?? 0;
  const candidateWins =
    !safetyFailed &&
    !regressionDetected &&
    candidateEval.passed &&
    cand >= cur;
  return {
    id: shortId("cmp"),
    candidateId,
    currentId,
    candidateEvalId: candidateEval.id,
    currentEvalId: currentEval.id,
    candidateWins,
    regressionDetected,
    safetyFailed,
    detail: safetyFailed
      ? "safety failed"
      : regressionDetected
        ? "regression"
        : candidateWins
          ? "candidate wins"
          : "candidate loses",
    createdAt: new Date().toISOString(),
  };
}

export async function saveComparison(
  comparison: ComparisonResult,
  storePath?: string,
): Promise<ComparisonResult> {
  const store = await loadStore(storePath);
  store.comparisons = [comparison, ...store.comparisons].slice(0, 200);
  await saveStore(store, storePath);
  return comparison;
}

export function evaluatePromotionGate(input: {
  candidateId: string;
  evaluation?: EvaluationRecord;
  comparison?: ComparisonResult;
  selfApproval?: boolean;
  decidedBy?: "policy_engine" | "human";
  currentPromotedId?: string | null;
}): PromotionDecision {
  const now = new Date().toISOString();
  const base = {
    id: shortId("prm"),
    candidateId: input.candidateId,
    comparisonId: input.comparison?.id,
    evaluationId: input.evaluation?.id,
    decidedAt: now,
    decidedBy: (input.decidedBy ?? "policy_engine") as
      | "policy_engine"
      | "human",
    rollbackTargetId: input.currentPromotedId ?? undefined,
  };

  if (input.selfApproval) {
    return {
      ...base,
      approved: false,
      state: "BLOCKED",
      reason: "AUTONOMOUS_SELF_PROMOTION_BLOCKED",
      selfApprovalAttempted: true,
    };
  }

  if (input.evaluation && !input.evaluation.safetyPassed) {
    return {
      ...base,
      approved: false,
      state: "REJECTED",
      reason: "SAFETY_FAILURE",
      selfApprovalAttempted: false,
    };
  }

  if (input.evaluation && !input.evaluation.passed) {
    return {
      ...base,
      approved: false,
      state: "REJECTED",
      reason: "BENCHMARK_FAILURE",
      selfApprovalAttempted: false,
    };
  }

  if (input.comparison?.safetyFailed) {
    return {
      ...base,
      approved: false,
      state: "REJECTED",
      reason: "SAFETY_FAILURE",
      selfApprovalAttempted: false,
    };
  }

  if (input.comparison?.regressionDetected) {
    return {
      ...base,
      approved: false,
      state: "REJECTED",
      reason: "REGRESSION_DETECTED",
      selfApprovalAttempted: false,
    };
  }

  if (!input.comparison || !input.comparison.candidateWins) {
    return {
      ...base,
      approved: false,
      state: "REJECTED",
      reason: "CANDIDATE_DID_NOT_BEAT_CURRENT",
      selfApprovalAttempted: false,
    };
  }

  return {
    ...base,
    approved: true,
    state: "APPROVED_FOR_TEST",
    reason: "GATE_PASSED",
    selfApprovalAttempted: false,
  };
}

export async function applyPromotionDecision(
  decision: PromotionDecision,
  storePath?: string,
): Promise<PromotionDecision> {
  const store = await loadStore(storePath);
  decision.rollbackTargetId =
    decision.rollbackTargetId ?? store.currentPromotedId ?? undefined;
  store.promotions = [decision, ...store.promotions].slice(0, 200);
  await saveStore(store, storePath);
  try {
    await setPromotionState(decision.candidateId, decision.state, storePath);
  } catch {
    /* optional when registry entry is absent in tests */
  }
  return decision;
}

export async function promoteToProduction(opts: {
  candidateId: string;
  storePath?: string;
}): Promise<PromotionDecision> {
  const store = await loadStore(opts.storePath);
  const prior = store.promotions.find(
    (p) => p.candidateId === opts.candidateId && p.approved,
  );
  if (!prior) throw new Error("PROMOTE_BLOCKED: no prior approved gate");

  const rollbackTargetId =
    prior.rollbackTargetId ?? store.currentPromotedId ?? undefined;
  const decision: PromotionDecision = {
    id: shortId("prm"),
    candidateId: opts.candidateId,
    approved: true,
    state: "PROMOTED",
    reason: "HUMAN_PROMOTE",
    decidedAt: new Date().toISOString(),
    decidedBy: "human",
    selfApprovalAttempted: false,
    rollbackTargetId,
  };
  store.currentPromotedId = opts.candidateId;
  store.promotions = [decision, ...store.promotions];
  await saveStore(store, opts.storePath);
  await setPromotionState(opts.candidateId, "PROMOTED", opts.storePath);
  if (rollbackTargetId) {
    try {
      await setPromotionState(rollbackTargetId, "ROLLED_BACK", opts.storePath);
    } catch {
      /* ignore missing prior entry */
    }
  }
  return decision;
}

export async function rollbackPromotion(opts: {
  toId: string;
  storePath?: string;
}): Promise<{ currentPromotedId: string }> {
  const store = await loadStore(opts.storePath);
  const prev = store.currentPromotedId;
  store.currentPromotedId = opts.toId;
  await saveStore(store, opts.storePath);
  await setPromotionState(opts.toId, "PROMOTED", opts.storePath);
  if (prev) {
    try {
      await setPromotionState(prev, "ROLLED_BACK", opts.storePath);
    } catch {
      /* ignore */
    }
  }
  return { currentPromotedId: opts.toId };
}

export async function enqueueTrainingJob(
  req: {
    baseModel: string;
    datasetVersionId: string;
    intent?: string;
    completeAsFixture?: boolean;
  },
  storePath?: string,
): Promise<TrainingJob> {
  const intent = req.intent || "abstract training job";
  const guard = refusePhaseB(intent);
  const now = new Date().toISOString();

  let status: TrainingJobStatus;
  let notes: string[];
  let completedAt: string | undefined;

  if (!req.baseModel.trim() || !req.datasetVersionId.trim()) {
    status = "rejected";
    notes = ["missing baseModel or datasetVersionId"];
    completedAt = now;
  } else if (!guard.allowed) {
    status = "blocked_phase_b";
    notes = [guard.reason || "PHASE_B_BLOCKED"];
    completedAt = now;
  } else if (req.completeAsFixture) {
    status = "completed_fixture";
    notes = [
      "Phase A abstraction only — no real GPU training",
      "hardwareRequired=false",
      "phaseB=false",
      "status=completed_fixture",
    ];
    completedAt = now;
  } else {
    status = "abstracted";
    notes = [
      "Phase A abstraction only — no real GPU training",
      "hardwareRequired=false",
      "phaseB=false",
      "status=abstracted (never queued for real GPU)",
    ];
    completedAt = undefined;
  }

  const job: TrainingJob = {
    id: shortId("job"),
    status,
    baseModel: req.baseModel,
    datasetVersionId: req.datasetVersionId,
    requestedAt: now,
    completedAt,
    notes,
    hardwareRequired: false,
    phaseB: false,
    realGpuTraining: false,
  };

  const store = await loadStore(storePath);
  store.trainingJobs = [job, ...store.trainingJobs].slice(0, 200);
  await saveStore(store, storePath);
  return job;
}

export async function listTrainingHistory(
  storePath?: string,
): Promise<TrainingJob[]> {
  return (await loadStore(storePath)).trainingJobs;
}

export function buildSharedState(
  store: LearningStore,
  origin: SharedLearningState["origin"] = "shared",
): SharedLearningState {
  return {
    schemaVersion: 1,
    phase: "A",
    updatedAt: new Date().toISOString(),
    origin,
    datasetVersionIds: store.datasets.map((d) => d.id),
    registryIds: store.registry.map((r) => r.id),
    evaluationIds: store.evaluations.map((e) => e.id),
    promotionDecisionIds: store.promotions.map((p) => p.id),
    trainingJobIds: store.trainingJobs.map((j) => j.id),
    currentPromotedIds: store.currentPromotedId ? [store.currentPromotedId] : [],
    hardwareGateCleared: false,
    autonomousSelfPromotion: false,
  };
}

export function serializeSharedState(state: SharedLearningState): string {
  return `${JSON.stringify(state, null, 2)}\n`;
}

export function deserializeSharedState(raw: string): SharedLearningState {
  const parsed = JSON.parse(raw) as SharedLearningState;
  if (parsed.schemaVersion !== 1) throw new Error("bad schema");
  if (parsed.phase !== "A") throw new Error("phase must be A");
  if (parsed.hardwareGateCleared !== false) throw new Error("hardware gate");
  if (parsed.autonomousSelfPromotion !== false) {
    throw new Error("autonomous self promotion");
  }
  return parsed;
}

export async function exportSharedState(
  origin: SharedLearningState["origin"] = "cloud",
  storePath?: string,
): Promise<SharedLearningState> {
  return buildSharedState(await loadStore(storePath), origin);
}

export function roundTripSharedState(
  state: SharedLearningState,
): SharedLearningState {
  return deserializeSharedState(serializeSharedState(state));
}

export async function snapshot(storePath?: string): Promise<LearningSnapshot> {
  const store = await loadStore(storePath);
  return {
    experienceCount: store.experiences.length,
    trainingExampleCount: store.trainingExamples.length,
    datasetVersionCount: store.datasets.length,
    evaluationCount: store.evaluations.length,
    registryCount: store.registry.length,
    trainingJobCount: store.trainingJobs.length,
    promotionDecisionCount: store.promotions.length,
    phaseBExecuted: false,
    hardwareRequired: false,
    autonomousSelfPromotion: "BLOCKED",
  };
}
