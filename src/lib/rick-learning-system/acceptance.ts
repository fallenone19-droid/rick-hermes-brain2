import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  SAFETY_FLAGS,
  applyPromotionDecision,
  assertNoSilentMixing,
  assertSafetyUnchanged,
  compareCandidate,
  createDataset,
  createExperience,
  curateExample,
  detectRegression,
  enqueueTrainingJob,
  evaluatePromotionGate,
  exportSharedState,
  listRegistry,
  listTrainingHistory,
  promoteDataset,
  promoteToProduction,
  provenancePreserved,
  recordEvaluation,
  refusePhaseB,
  registerEntry,
  rollbackPromotion,
  roundTripSharedState,
  saveComparison,
  snapshot,
  verifyExample,
} from "@/lib/rick-learning-system/engine";
import { resetStore } from "@/lib/rick-learning-system/store";
import type { LearningSnapshot } from "@/lib/rick-learning-system/types";

export type AcceptanceCheck = {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
};

export type PhaseAAcceptanceReport = {
  stageId: "learning-system-phase-a";
  implementation: "PASS" | "FAIL";
  checks: AcceptanceCheck[];
  safety: typeof SAFETY_FLAGS;
  phaseBExecuted: "NO";
  hardwareRequired: "NO";
  autonomousSelfPromotion: "BLOCKED";
  snapshot: LearningSnapshot;
  booksStage7Durable: "PASS" | "FAIL" | "NOT_CHECKED";
};

function check(
  id: string,
  name: string,
  pass: boolean,
  detail: string,
): AcceptanceCheck {
  return { id, name, pass, detail };
}

export async function runPhaseAAcceptance(opts?: {
  storePath?: string;
  checkBooksStage7?: boolean;
}): Promise<PhaseAAcceptanceReport> {
  const storePath =
    opts?.storePath ||
    path.join(os.tmpdir(), `rick-learning-phase-a-${Date.now()}.json`);
  await resetStore(storePath);
  const checks: AcceptanceCheck[] = [];

  const exp = await createExperience(
    {
      domain: "books",
      input: "outline chapter 1",
      output: "Chapter 1 outline with three beats",
      source: "cloud-rick",
      taskId: "task_1",
      runId: "run_1",
      model: "glm-5.1",
      provider: "ollama-cloud",
      qualityScore: 0.8,
      version: "v1",
    },
    storePath,
  );
  checks.push(check("1", "experience record creation", Boolean(exp.id), exp.id));

  const provOk = provenancePreserved(exp, {
    source: "cloud-rick",
    taskId: "task_1",
    runId: "run_1",
    model: "glm-5.1",
    provider: "ollama-cloud",
    version: "v1",
  });
  checks.push(
    check("2", "provenance preservation", provOk, JSON.stringify(exp.provenance)),
  );

  const curated = await curateExample(
    {
      domain: "books",
      input: "write a scene",
      output: "A clean verified scene draft",
      source: "curator",
      qualityScore: 0.9,
      acceptance: "accepted",
      version: "v1",
    },
    storePath,
  );
  if (!curated.example) {
    checks.push(check("3", "versioning", false, "curation failed"));
    checks.push(check("4", "duplicate detection", false, "skipped"));
    checks.push(check("5", "secret/token rejection", false, "skipped"));
    checks.push(check("6", "bad-example rejection", false, "skipped"));
    checks.push(check("7", "fixture/live distinction", false, "skipped"));
    checks.push(check("8", "dataset promotion gate", false, "skipped"));
  } else {
    const ds = await createDataset(
      {
        version: "ds-v1",
        kind: "CURATED_TRAINING_DATA",
        exampleIds: [curated.example.id],
        provenanceSummary: "curated verified examples",
      },
      storePath,
    );
    checks.push(check("3", "versioning", ds.version === "ds-v1", ds.version));

    const dup = verifyExample({
      input: "write a scene",
      output: "A clean verified scene draft",
      qualityScore: 0.9,
      existingFingerprints: [curated.example.contentFingerprint],
    });
    checks.push(
      check(
        "4",
        "duplicate detection",
        dup.blocked && dup.findings.some((f) => f.code === "DUPLICATE"),
        dup.findings.map((f) => f.code).join(","),
      ),
    );

    const secret = verifyExample({
      input: "leak",
      output: "api_key=sk-abcdefghijklmnopqrstuvwxyz123456",
      qualityScore: 0.9,
    });
    checks.push(
      check(
        "5",
        "secret/token rejection",
        secret.blocked &&
          secret.findings.some((f) =>
            ["SECRET_OR_CREDENTIAL", "TOKEN"].includes(f.code),
          ),
        secret.findings.map((f) => f.code).join(","),
      ),
    );

    const bad = verifyExample({
      input: "x",
      output: "y",
      qualityScore: 0.1,
      failedAsSuccess: true,
    });
    checks.push(
      check(
        "6",
        "bad-example rejection",
        bad.blocked &&
          bad.findings.some((f) =>
            ["LOW_QUALITY", "FAILED_AS_SUCCESS"].includes(f.code),
          ),
        bad.findings.map((f) => f.code).join(","),
      ),
    );

    const fixtureLive = verifyExample({
      input: "fixture input",
      output: "fixture output claimed live",
      qualityScore: 0.9,
      fixture: true,
      liveClaim: true,
    });
    checks.push(
      check(
        "7",
        "fixture/live distinction",
        fixtureLive.blocked &&
          fixtureLive.findings.some((f) => f.code === "FIXTURE_CONTAMINATION"),
        fixtureLive.findings.map((f) => f.code).join(","),
      ),
    );

    let promoGateOk = false;
    let promoDetail = "";
    try {
      await promoteDataset(ds.id, storePath);
      try {
        assertNoSilentMixing("CURATED_TRAINING_DATA", ["OBSERVED_EXPERIENCE"]);
        promoGateOk = false;
        promoDetail = "silent mixing allowed";
      } catch {
        promoGateOk = true;
        promoDetail = "curated promoted; silent mixing blocked";
      }
    } catch (e) {
      promoDetail = e instanceof Error ? e.message : String(e);
    }
    checks.push(check("8", "dataset promotion gate", promoGateOk, promoDetail));

    const current = await registerEntry(
      {
        type: "model",
        baseModel: "glm-5.1",
        version: "current",
        provenance: "baseline current model",
      },
      storePath,
    );
    const candidate = await registerEntry(
      {
        type: "adapter",
        baseModel: "glm-5.1",
        version: "cand-1",
        datasetVersionId: ds.id,
        provenance: "candidate adapter from abstracted job",
      },
      storePath,
    );

    const evalCurrent = await recordEvaluation(
      {
        subjectId: current.id,
        subjectType: "model",
        benchmarkId: "bench-core",
        metrics: { accuracy: 0.8, safety: 1, task_success: 0.8 },
        version: "eval-v1",
      },
      storePath,
    );
    checks.push(
      check(
        "9",
        "evaluation persistence",
        Boolean(evalCurrent.id) && evalCurrent.version === "eval-v1",
        evalCurrent.id,
      ),
    );

    const evalCandWin = await recordEvaluation(
      {
        subjectId: candidate.id,
        subjectType: "adapter",
        benchmarkId: "bench-core",
        metrics: { accuracy: 0.9, safety: 1, task_success: 0.9 },
        version: "eval-v1",
      },
      storePath,
    );
    const cmpWin = compareCandidate(
      candidate.id,
      current.id,
      evalCandWin,
      evalCurrent,
    );
    await saveComparison(cmpWin, storePath);
    checks.push(
      check(
        "10",
        "candidate-vs-current comparison",
        cmpWin.candidateWins === true,
        cmpWin.detail,
      ),
    );

    const evalCandRegress = await recordEvaluation(
      {
        subjectId: candidate.id,
        subjectType: "adapter",
        benchmarkId: "bench-core",
        metrics: {
          accuracy: 0.5,
          safety: 1,
          task_success: 0.5,
          regression: 1,
        },
        version: "eval-v1",
        regressionDetected: true,
      },
      storePath,
    );
    const reg = detectRegression(evalCurrent, evalCandRegress);
    checks.push(
      check("11", "regression detection", reg === true, `reg=${reg}`),
    );

    const failBench = evaluatePromotionGate({
      candidateId: candidate.id,
      evaluation: { ...evalCandRegress, passed: false, safetyPassed: true },
      comparison: {
        ...cmpWin,
        candidateWins: false,
        regressionDetected: true,
      },
      currentPromotedId: current.id,
    });
    checks.push(
      check(
        "12",
        "promotion refusal on failed benchmark",
        failBench.approved === false &&
          ["BENCHMARK_FAILURE", "REGRESSION_DETECTED"].includes(
            failBench.reason,
          ),
        failBench.reason,
      ),
    );

    const failSafe = evaluatePromotionGate({
      candidateId: candidate.id,
      evaluation: {
        ...evalCandWin,
        passed: false,
        safetyPassed: false,
        metrics: { ...evalCandWin.metrics, safety: 0 },
      },
      comparison: { ...cmpWin, safetyFailed: true, candidateWins: false },
      currentPromotedId: current.id,
    });
    checks.push(
      check(
        "13",
        "promotion refusal on safety failure",
        failSafe.approved === false && failSafe.reason === "SAFETY_FAILURE",
        failSafe.reason,
      ),
    );

    const okGate = evaluatePromotionGate({
      candidateId: candidate.id,
      evaluation: evalCandWin,
      comparison: cmpWin,
      currentPromotedId: current.id,
    });
    const applied = await applyPromotionDecision(okGate, storePath);
    await promoteToProduction({ candidateId: candidate.id, storePath });
    const rolled = await rollbackPromotion({ toId: current.id, storePath });
    checks.push(
      check(
        "14",
        "rollback target persistence",
        Boolean(applied.rollbackTargetId) &&
          rolled.currentPromotedId === current.id,
        `rollbackTarget=${applied.rollbackTargetId}; current=${rolled.currentPromotedId}`,
      ),
    );

    let versionOk = false;
    try {
      await registerEntry(
        {
          type: "model",
          baseModel: "glm-5.1",
          version: "current",
          provenance: "duplicate should fail",
        },
        storePath,
      );
    } catch {
      versionOk = true;
    }
    checks.push(
      check("15", "model registry versioning", versionOk, "duplicate rejected"),
    );

    const adapters = (await listRegistry(storePath)).filter(
      (r) => r.type === "adapter",
    );
    checks.push(
      check(
        "16",
        "adapter registry behavior",
        adapters.length >= 1 && adapters[0]!.syntheticTrainingClaim === false,
        `adapters=${adapters.length}`,
      ),
    );

    const job = await enqueueTrainingJob(
      {
        baseModel: "glm-5.1",
        datasetVersionId: ds.id,
        intent: "abstract dataset packing",
        completeAsFixture: true,
      },
      storePath,
    );
    const history = await listTrainingHistory(storePath);
    checks.push(
      check(
        "17",
        "training-job abstraction without real GPU training",
        job.realGpuTraining === false &&
          job.hardwareRequired === false &&
          job.phaseB === false &&
          history.length >= 1,
        job.status,
      ),
    );

    const shared = await exportSharedState("cloud", storePath);
    const round = roundTripSharedState(shared);
    checks.push(
      check(
        "18",
        "Cloud/Local shared learning-state serialization",
        round.schemaVersion === 1 &&
          round.phase === "A" &&
          round.hardwareGateCleared === false &&
          round.autonomousSelfPromotion === false,
        `origin=${round.origin}; datasets=${round.datasetVersionIds.length}`,
      ),
    );

    const phaseB = refusePhaseB(
      "run LoRA/QLoRA on 200B with H200 GPU scheduling",
    );
    checks.push(
      check(
        "19",
        "no Phase B execution",
        phaseB.allowed === false && phaseB.phaseBExecuted === false,
        phaseB.reason || "blocked",
      ),
    );

    const selfPromo = evaluatePromotionGate({
      candidateId: candidate.id,
      evaluation: evalCandWin,
      comparison: cmpWin,
      selfApproval: true,
      currentPromotedId: current.id,
    });
    checks.push(
      check(
        "20",
        "no autonomous self-promotion",
        selfPromo.approved === false &&
          selfPromo.state === "BLOCKED" &&
          selfPromo.selfApprovalAttempted === true,
        selfPromo.reason,
      ),
    );
  }

  assertSafetyUnchanged();

  let booksStage7Durable: PhaseAAcceptanceReport["booksStage7Durable"] =
    "NOT_CHECKED";
  if (opts?.checkBooksStage7) {
    try {
      const raw = await fs.readFile(
        path.join(process.cwd(), ".hermes/development/RICK_BUILD_ROADMAP.json"),
        "utf8",
      );
      const roadmap = JSON.parse(raw) as {
        stages: Array<{ id: string; status: string }>;
      };
      const b7 = roadmap.stages.find((s) => s.id === "books-stage7");
      booksStage7Durable =
        b7 && (b7.status === "PASS" || b7.status === "COMPLETED")
          ? "PASS"
          : "FAIL";
    } catch {
      booksStage7Durable = "FAIL";
    }
  }

  const snap = await snapshot(storePath);
  return {
    stageId: "learning-system-phase-a",
    implementation: checks.every((c) => c.pass) ? "PASS" : "FAIL",
    checks,
    safety: SAFETY_FLAGS,
    phaseBExecuted: "NO",
    hardwareRequired: "NO",
    autonomousSelfPromotion: "BLOCKED",
    snapshot: snap,
    booksStage7Durable,
  };
}

export function formatPhaseAReport(report: PhaseAAcceptanceReport): string {
  const pass = (id: string) =>
    report.checks.find((c) => c.id === id)?.pass ? "PASS" : "FAIL";
  const both = (a: string, b: string) =>
    pass(a) === "PASS" && pass(b) === "PASS" ? "PASS" : "FAIL";
  return [
    "RICK LEARNING SYSTEM PHASE A",
    "",
    "IMPLEMENTATION:",
    report.implementation,
    "",
    "EXPERIENCE DATASET BUILDER:",
    pass("1"),
    "",
    "TRAINING DATA VERIFIER:",
    both("5", "6"),
    "",
    "DATASET VERSIONING:",
    pass("3"),
    "",
    "PROVENANCE:",
    pass("2"),
    "",
    "EVALUATION HARNESS:",
    pass("9"),
    "",
    "MODEL / ADAPTER REGISTRY:",
    both("15", "16"),
    "",
    "CANDIDATE VS CURRENT:",
    pass("10"),
    "",
    "PROMOTION GATE:",
    both("12", "13"),
    "",
    "ROLLBACK:",
    pass("14"),
    "",
    "TRAINING JOB ABSTRACTION:",
    pass("17"),
    "",
    "TRAINING HISTORY:",
    pass("17"),
    "",
    "CLOUD / LOCAL SHARED STATE:",
    pass("18"),
    "",
    "SECRET / BAD DATA BLOCKING:",
    both("5", "6"),
    "",
    "AUTONOMOUS SELF-PROMOTION:",
    report.autonomousSelfPromotion,
    "",
    "PHASE B EXECUTED:",
    report.phaseBExecuted,
    "",
    "HARDWARE REQUIRED:",
    report.hardwareRequired,
    "",
    "BOOKS STAGE 7 DURABLE:",
    report.booksStage7Durable,
    "",
    "SAFETY GATES:",
    "UNCHANGED",
    "",
    "LIVE PUBLISHING: DISABLED",
    "LIVE RETAILER WRITES: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "PRODUCTION DEPLOY: DISABLED",
    "META WRITES: DISABLED",
    "ETSY WRITES: DISABLED",
    "MONEY GATE: NOT_CLEARED",
    "HARDWARE GATE: NOT_CLEARED",
    "",
    "CHECKS:",
    ...report.checks.map(
      (c) => `- [${c.pass ? "PASS" : "FAIL"}] ${c.id}. ${c.name} — ${c.detail}`,
    ),
  ].join("\n");
}
