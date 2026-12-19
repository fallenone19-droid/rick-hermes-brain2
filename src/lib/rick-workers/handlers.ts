/**
 * In-process worker handlers — call existing engines, no shell bypass.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  executeLocal,
  ensureExecutionDirs,
  executionFixturesRoot,
  registerArtifact,
} from "@/lib/rick-execution";
import { runSoftwareVerification } from "@/lib/rick-software-verification";
import { newWorkerId } from "./ids";
import type { WorkerDefinition, WorkerResult, WorkerTask } from "./types";

export type HandlerContext = {
  worker: WorkerDefinition;
  task: WorkerTask;
  /** Simulate stall/timeout/fail for tests */
  simulate?: "stall" | "timeout" | "fail_once" | "always_fail";
  /** TI-C3 sealed tenant context for run-path authorization */
  tenantContext?: import("@/lib/rick-tenant-isolation-enforcement").TrustedTenantSecurityContext;
};

async function writeArtifact(
  relName: string,
  content: string,
  task: WorkerTask,
): Promise<{ abs: string; artifactId?: string }> {
  await ensureExecutionDirs();
  const dir = path.join(executionFixturesRoot(), "workers", task.id);
  await fs.mkdir(dir, { recursive: true });
  const abs = path.join(dir, relName);
  const write = await executeLocal({
    actionType: "WRITE_FILE",
    description: `Worker artifact ${relName}`,
    targetPaths: [abs],
    content,
    workingDirectory: dir,
    recordFeedback: false,
    projectId: task.projectId,
  });
  let artifactId: string | undefined;
  if (write.status === "SUCCESS") {
    try {
      const art = await registerArtifact({
        taskId: task.id,
        projectId: task.projectId ?? task.id,
        absOrRelPath: abs,
        type: "worker_output",
      });
      artifactId = art.artifactId;
    } catch {
      /* optional */
    }
  }
  return { abs, artifactId };
}

export async function runResearchHandler(
  ctx: HandlerContext,
): Promise<WorkerResult> {
  const runRef = newWorkerId("rr_worker");
  const body = [
    `# Research Worker Result`,
    `objective: ${ctx.task.objective}`,
    `mode: FIXTURE_LOCAL (Stage 1 — Eyes/security still apply to live Brave paths)`,
    `evidence: competitor landscape sketch (local fixture)`,
    `researchRunRef: ${runRef}`,
    `FIXTURE_LABELED: true`,
    `LIVE_NOT_CLAIMED: true`,
  ].join("\n");
  const { abs, artifactId } = await writeArtifact("research.md", body, ctx.task);
  return {
    id: newWorkerId("wres"),
    workerTaskId: ctx.task.id,
    workerId: ctx.worker.id,
    status: "SUCCESS",
    summary: `Research fixture complete for: ${ctx.task.objective}`,
    outputs: {
      artifactRefs: artifactId ? [artifactId] : [],
      fileRefs: [abs],
      researchRunRefs: [runRef],
      evidenceRefs: [`evidence_${runRef}`],
    },
    verificationSuggested: ["eyes_stage13_if_live"],
    warnings: ["FIXTURE research — not live Brave unless routed separately"],
    confidence: "MEDIUM",
    completedAt: new Date().toISOString(),
  };
}

export const SIMULATED_CODING_WARNING = "SIMULATED — this handler writes a canned sample file and test, not the requested feature. Real coding runs through the Job builder.";

export async function runCodingHandler(
  ctx: HandlerContext,
): Promise<WorkerResult> {
  if (ctx.simulate === "always_fail" || ctx.task.inputs.fixture === "coding_fail") {
    return {
      id: newWorkerId("wres"),
      workerTaskId: ctx.task.id,
      workerId: ctx.worker.id,
      status: "FAILED",
      summary: "Coding worker simulated failure",
      outputs: {},
      warnings: [],
      confidence: "LOW",
      completedAt: new Date().toISOString(),
    };
  }
  await ensureExecutionDirs();
  const dir = path.join(executionFixturesRoot(), "workers", ctx.task.id, "code");
  await fs.mkdir(dir, { recursive: true });
  const feature = `// worker coding output\nexports.feature = function feature() { return "ok"; };\n`;
  const test = `const { feature } = require("./feature.js");\nif (feature() !== "ok") process.exit(1);\nconsole.log("ok");\n`;
  await executeLocal({
    actionType: "WRITE_FILE",
    description: "Coding worker feature",
    targetPaths: [path.join(dir, "feature.js")],
    content: feature,
    recordFeedback: false,
  });
  await executeLocal({
    actionType: "WRITE_FILE",
    description: "Coding worker test",
    targetPaths: [path.join(dir, "test.js")],
    content: test,
    recordFeedback: false,
  });
  const testRun = await executeLocal({
    actionType: "RUN_TEST",
    description: "Targeted worker test",
    command: "node",
    args: ["test.js"],
    workingDirectory: dir,
    recordFeedback: false,
  });
  const ok = testRun.status === "SUCCESS";
  return {
    id: newWorkerId("wres"),
    workerTaskId: ctx.task.id,
    workerId: ctx.worker.id,
    status: ok ? "SUCCESS" : "FAILED",
    // Honest label (CODING AUDIT 2026-12-18): no model writes this code. A fixed sample file passes a fixed sample test; real coding is the
    // Job builder (src/lib/rick-job-builder). Anything reading this result must not treat it as proof that a feature was built.
    summary: ok
      ? "SIMULATED coding run: a fixed sample file passed a fixed sample test. No model wrote any code and nothing real was built."
      : `SIMULATED coding run failed: ${testRun.errorCategory ?? testRun.status}`,
    outputs: {
      fileRefs: [path.join(dir, "feature.js")],
      artifactRefs: [],
    },
    verificationSuggested: ["run_local_ui_or_unit_verify"],
    warnings: [SIMULATED_CODING_WARNING],
    confidence: "LOW",
    completedAt: new Date().toISOString(),
  };
}

export async function runVerificationHandler(
  ctx: HandlerContext,
): Promise<WorkerResult> {
  const fixture =
    ctx.task.inputs.fixture === "verify_fail" ? "web-broken-save" : "web";
  const { run } = await runSoftwareVerification({
    fixture: fixture as "web" | "web-broken-save",
    brokenSaveRepair: false,
    maxRepairCycles: 0,
    idempotencyKey: `worker-verify:${ctx.task.id}`,
  });
  const ok =
    run.finalResult === "SOFTWARE_VERIFIED_LOCAL" ||
    run.finalResult === "SOFTWARE_VERIFIED_WITH_WARNINGS";
  return {
    id: newWorkerId("wres"),
    workerTaskId: ctx.task.id,
    workerId: ctx.worker.id,
    status: ok ? "SUCCESS" : "FAILED",
    summary: `Verification ${run.finalResult}`,
    outputs: {
      artifactRefs: run.artifactIds,
      evidenceRefs: [`verify:${run.id}`],
    },
    warnings: run.warnings,
    confidence: ok ? "HIGH" : "LOW",
    completedAt: new Date().toISOString(),
  };
}

export async function runWriterHandler(
  ctx: HandlerContext,
): Promise<WorkerResult> {
  const draft = [
    `# Draft — ${ctx.task.objective}`,
    "",
    "Local draft only. No autonomous publishing.",
    "",
    ctx.task.inputs.contextSummary ?? "Structured content draft.",
    "",
    "PUBLISH: DISABLED",
  ].join("\n");
  const { abs, artifactId } = await writeArtifact("draft.md", draft, ctx.task);
  return {
    id: newWorkerId("wres"),
    workerTaskId: ctx.task.id,
    workerId: ctx.worker.id,
    status: "SUCCESS",
    summary: "Local draft artifact created",
    outputs: {
      artifactRefs: artifactId ? [artifactId] : [],
      fileRefs: [abs],
    },
    warnings: ["Draft only — no KDP/Etsy/social publish"],
    confidence: "MEDIUM",
    completedAt: new Date().toISOString(),
  };
}

export async function runAnalystHandler(
  ctx: HandlerContext,
): Promise<WorkerResult> {
  // Prefer canonical analytics when entity refs look like businesses
  if (ctx.task.inputs.fixture === "analytics" || ctx.task.inputs.refs.some((r) => r.startsWith("biz_"))) {
    const { analystCompareFromAnalytics } = await import("@/lib/rick-analytics");
    const entities = ctx.task.inputs.refs.map((id) => ({
      entityId: id,
      label: id,
    }));
    const analysis = await analystCompareFromAnalytics({
      entities: entities.length ? entities : [{ entityId: "biz_unknown", label: "n/a" }],
    });
    const body = [
      `# Analyst comparison (Analytics Engine)`,
      `objective: ${ctx.task.objective}`,
      "",
      analysis.summary,
      "",
      `evidenceClass: ${analysis.evidenceClass}`,
      "Correlation is not causation.",
    ].join("\n");
    const { abs, artifactId } = await writeArtifact("analysis.md", body, ctx.task);
    return {
      id: newWorkerId("wres"),
      workerTaskId: ctx.task.id,
      workerId: ctx.worker.id,
      status: "SUCCESS",
      summary: analysis.summary.slice(0, 200),
      outputs: {
        artifactRefs: artifactId ? [artifactId] : [],
        fileRefs: [abs],
        evidenceRefs: analysis.rows.map((r) => `analytics:${r.entityId}`),
      },
      warnings: [],
      confidence: "MEDIUM",
      completedAt: new Date().toISOString(),
    };
  }

  const ideas = ctx.task.inputs.refs.length
    ? ctx.task.inputs.refs
    : ["opp_a", "opp_b", "opp_c"];
  const analysis = [
    `# Analyst comparison`,
    `objective: ${ctx.task.objective}`,
    "",
    "## Opportunities",
    ...ideas.map((id, i) => `- ${id}: heuristic rank ${ideas.length - i}`),
    "",
    "## Evidence classes",
    "- heuristic: ranking above",
    "- research evidence: NONE in this fixture",
    "- observed outcome: NONE",
    "- validated data: NONE",
    "",
    "Do not treat heuristic rank as market validation.",
  ].join("\n");
  const { abs, artifactId } = await writeArtifact("analysis.md", analysis, ctx.task);
  return {
    id: newWorkerId("wres"),
    workerTaskId: ctx.task.id,
    workerId: ctx.worker.id,
    status: "SUCCESS",
    summary: `Compared ${ideas.length} opportunities (heuristic)`,
    outputs: {
      artifactRefs: artifactId ? [artifactId] : [],
      fileRefs: [abs],
      evidenceRefs: ideas.map((id) => `opp:${id}`),
    },
    warnings: ["Heuristic only — not validated demand"],
    confidence: "LOW",
    completedAt: new Date().toISOString(),
  };
}

export async function dispatchWorkerHandler(
  ctx: HandlerContext,
): Promise<WorkerResult> {
  if (ctx.simulate === "timeout") {
    return {
      id: newWorkerId("wres"),
      workerTaskId: ctx.task.id,
      workerId: ctx.worker.id,
      status: "FAILED",
      summary: "TIMEOUT",
      outputs: {},
      warnings: [],
      confidence: "UNKNOWN",
      completedAt: new Date().toISOString(),
    };
  }
  if (ctx.simulate === "stall") {
    return {
      id: newWorkerId("wres"),
      workerTaskId: ctx.task.id,
      workerId: ctx.worker.id,
      status: "FAILED",
      summary: "WORKER_STALLED",
      outputs: {},
      warnings: ["stalled"],
      confidence: "UNKNOWN",
      completedAt: new Date().toISOString(),
    };
  }
  switch (ctx.worker.type) {
    case "RESEARCH":
      return runResearchHandler(ctx);
    case "CODING":
      return runCodingHandler(ctx);
    case "VERIFICATION":
      return runVerificationHandler(ctx);
    case "WRITING":
      return runWriterHandler(ctx);
    case "ANALYSIS":
      return runAnalystHandler(ctx);
    default:
      return {
        id: newWorkerId("wres"),
        workerTaskId: ctx.task.id,
        workerId: ctx.worker.id,
        status: "BLOCKED",
        summary: "NO_CAPABLE_WORKER / NOT_CONFIGURED",
        outputs: {},
        warnings: [],
        confidence: "UNKNOWN",
        completedAt: new Date().toISOString(),
      };
  }
}
