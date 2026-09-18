/**
 * Execution Engine Stage 1 — orchestrator.
 * Policy-first local work. No spend/publish/deploy.
 */
import path from "node:path";
import {
  createWorkTask,
  markTaskCompleted,
  markTaskFailed,
  markTaskRunning,
  updateWorkTask,
} from "@/lib/rick-scout/work-tasks";
import { registerArtifact } from "./artifacts";
import { classifyCommand } from "./classifier";
import { emitExecutionEvent } from "./events";
import { recordExecutionFeedback } from "./feedback-bridge";
import {
  safeCreateDirectory,
  safeMoveFile,
  safePatchFile,
  safeReadFile,
  safeWriteFile,
} from "./files";
import {
  appendFileChange,
  getResult,
  markProcessed,
  newExecId,
  recordReliability,
  saveRequest,
  saveResult,
  updateResult,
  wasProcessed,
} from "./persistence";
import { ensureExecutionDirs, executionWorkRoot } from "./roots";
import { runSafeCommand } from "./runner";
import {
  DEFAULT_EXECUTION_LIMITS,
  type CodingAcceptanceResult,
  type ExecutionMode,
  type ExecutionRequest,
  type ExecutionResult,
  type VerificationCheck,
} from "./types";
import { runVerificationPlan } from "./verify";

export type ExecuteOpts = {
  actionType: ExecutionRequest["actionType"];
  description: string;
  taskId?: string;
  projectId?: string;
  workingDirectory?: string;
  command?: string;
  args?: string[];
  targetPaths?: string[];
  patchOps?: ExecutionRequest["patchOps"];
  content?: string;
  timeoutMs?: number;
  retryPolicy?: ExecutionRequest["retryPolicy"];
  verificationPlan?: VerificationCheck[];
  mode?: ExecutionMode;
  idempotencyKey?: string;
  createdBy?: string;
  /** Skip creating a new work task when taskId provided */
  repairCycle?: number;
  recordFeedback?: boolean;
  workflow?: string;
};

async function ensureTask(opts: ExecuteOpts): Promise<string> {
  if (opts.taskId) return opts.taskId;
  const type =
    opts.actionType === "RUN_TEST"
      ? "LOCAL_TEST"
      : opts.actionType === "RUN_BUILD"
        ? "LOCAL_BUILD"
        : opts.actionType === "GENERATE_ARTIFACT"
          ? "GENERATE_ARTIFACT"
          : "LOCAL_EXECUTION";
  const task = await createWorkTask({
    title: opts.description.slice(0, 120),
    description: opts.description,
    type,
    origin: "system",
    status: "QUEUED",
    projectId: opts.projectId,
  });
  return task.taskId;
}

export async function executeLocal(opts: ExecuteOpts): Promise<ExecutionResult> {
  await ensureExecutionDirs();
  const mode: ExecutionMode = opts.mode ?? "APPLY_LOCAL";
  const taskId = await ensureTask(opts);

  if (opts.idempotencyKey && (await wasProcessed(opts.idempotencyKey))) {
    const existing = (await import("./persistence")).listResults;
    const all = await existing({ taskId });
    const hit = all.find((r) => r.requestId.includes("idem"));
    // Return last successful-ish result for this key via processed marker only
    const last = all.sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
    if (last) {
      return {
        ...last,
        stdoutSummary: `${last.stdoutSummary ?? ""}\n[idempotent skip]`,
      };
    }
  }

  const request: ExecutionRequest = {
    id: newExecId("ereq"),
    taskId,
    projectId: opts.projectId,
    actionType: opts.actionType,
    description: opts.description,
    workingDirectory: opts.workingDirectory,
    command: opts.command,
    args: opts.args,
    targetPaths: opts.targetPaths,
    patchOps: opts.patchOps,
    content: opts.content,
    timeoutMs: opts.timeoutMs ?? DEFAULT_EXECUTION_LIMITS.maxRuntimeMs,
    retryPolicy: opts.retryPolicy ?? {
      maxRetries: DEFAULT_EXECUTION_LIMITS.maxExecutionRetries,
    },
    verificationPlan: opts.verificationPlan,
    mode,
    idempotencyKey: opts.idempotencyKey,
    createdAt: new Date().toISOString(),
    createdBy: opts.createdBy ?? "rick",
  };
  await saveRequest(request);

  await markTaskRunning(taskId).catch(() =>
    updateWorkTask(taskId, { status: "RUNNING", startedAt: new Date().toISOString() }),
  );

  await emitExecutionEvent({
    kind: "EXECUTION_STARTED",
    message: `Started: ${opts.description}`,
    taskId,
    requestId: request.id,
    significance: "notable",
  });

  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const changedFiles: string[] = [];
  const createdArtifacts: string[] = [];
  let retryCount = 0;
  let exitCode: number | undefined;
  let stdoutSummary = "";
  let stderrSummary = "";
  const status: ExecutionResult["status"] = "FAILED";
  let errorCategory: ExecutionResult["errorCategory"];
  let blockedReason: string | undefined;
  let commandRisk: ExecutionResult["commandRisk"];
  let dryRunWouldApply: string[] | undefined;
  let isolationLabel: string | undefined;

  const finish = async (
    partial: Partial<ExecutionResult> & {
      verification: ExecutionResult["verification"];
    },
  ): Promise<ExecutionResult> => {
    const result: ExecutionResult = {
      id: newExecId("eres"),
      requestId: request.id,
      taskId,
      startedAt,
      completedAt: new Date().toISOString(),
      status: partial.status ?? status,
      exitCode: partial.exitCode ?? exitCode,
      changedFiles: partial.changedFiles ?? changedFiles,
      createdArtifacts: partial.createdArtifacts ?? createdArtifacts,
      stdoutSummary: partial.stdoutSummary ?? stdoutSummary,
      stderrSummary: partial.stderrSummary ?? stderrSummary,
      verification: partial.verification,
      retryCount: partial.retryCount ?? retryCount,
      repairCycle: opts.repairCycle,
      errorCategory: partial.errorCategory ?? errorCategory,
      blockedReason: partial.blockedReason ?? blockedReason,
      commandRisk: partial.commandRisk ?? commandRisk,
      mode,
      dryRunWouldApply: partial.dryRunWouldApply ?? dryRunWouldApply,
      durationMs: Date.now() - t0,
      isolationLabel,
    };
    await saveResult(result);
    if (opts.idempotencyKey) await markProcessed(opts.idempotencyKey);

    const ok =
      result.status === "SUCCESS" && result.verification.passed;
    await recordReliability({
      tool: opts.command ?? opts.actionType,
      taskType: opts.actionType,
      workflow: opts.workflow ?? "local",
      ok,
      timeout: result.status === "TIMEOUT",
      reason: result.errorCategory,
    });

    if (ok) {
      await markTaskCompleted(taskId, result.id).catch(() =>
        updateWorkTask(taskId, {
          status: "COMPLETED",
          completedAt: new Date().toISOString(),
          resultRef: result.id,
        }),
      );
      await emitExecutionEvent({
        kind: "EXECUTION_COMPLETED",
        message: `Verified COMPLETE: ${opts.description}`,
        taskId,
        requestId: request.id,
        resultId: result.id,
        significance: "important",
      });
    } else if (result.status === "BLOCKED" || result.status === "APPROVAL_REQUIRED") {
      await updateWorkTask(taskId, {
        status: "BLOCKED",
        blockedReason: result.blockedReason,
        resultRef: result.id,
      });
      await emitExecutionEvent({
        kind: "EXECUTION_BLOCKED",
        message: result.blockedReason ?? "blocked",
        taskId,
        requestId: request.id,
        resultId: result.id,
        significance: "important",
      });
    } else {
      await markTaskFailed(taskId, result.errorCategory ?? result.status).catch(() =>
        updateWorkTask(taskId, {
          status: "FAILED",
          lastError: result.errorCategory,
          resultRef: result.id,
        }),
      );
      if (result.status === "VERIFICATION_FAILED") {
        await emitExecutionEvent({
          kind: "VERIFICATION_FAILED",
          message: `Verification failed: ${opts.description}`,
          taskId,
          resultId: result.id,
          significance: "important",
        });
      }
    }

    if (opts.recordFeedback !== false && !ok) {
      await recordExecutionFeedback({
        workflow: opts.workflow ?? opts.actionType,
        expected: opts.description,
        result,
      }).catch(() => undefined);
    }

    return result;
  };

  // --- Action handlers ---
  try {
    if (opts.actionType === "READ_FILE") {
      const p = opts.targetPaths?.[0];
      if (!p) {
        return finish({
          status: "FAILED",
          errorCategory: "MISSING_FILE",
          verification: { passed: false, checks: [] },
        });
      }
      const read = await safeReadFile(p);
      if (!read.ok) {
        return finish({
          status: read.status === "BLOCKED" ? "BLOCKED" : "FAILED",
          blockedReason: read.reason,
          errorCategory:
            read.status === "BLOCKED" ? "POLICY_BLOCKED" : "MISSING_FILE",
          verification: { passed: false, checks: [] },
        });
      }
      stdoutSummary = read.truncated
        ? `${read.content.slice(0, 500)}\n…[truncated]`
        : read.content.slice(0, 4000);
      const verification = await runVerificationPlan({
        checks: opts.verificationPlan ?? [
          {
            kind: "FILE_EXISTS",
            description: "file readable",
            path: p,
          },
        ],
      });
      return finish({
        status: verification.passed ? "SUCCESS" : "VERIFICATION_FAILED",
        verification,
        errorCategory: verification.passed ? undefined : "VERIFICATION_FAILURE",
      });
    }

    if (opts.actionType === "CREATE_DIRECTORY") {
      const p = opts.targetPaths?.[0];
      if (!p) {
        return finish({
          status: "FAILED",
          verification: { passed: false, checks: [] },
        });
      }
      const r = await safeCreateDirectory({
        userPath: p,
        taskId,
        requestId: request.id,
        mode,
      });
      if (!r.ok) {
        return finish({
          status: r.status === "BLOCKED" ? "BLOCKED" : "FAILED",
          blockedReason: r.reason,
          errorCategory: "POLICY_BLOCKED",
          verification: { passed: false, checks: [] },
        });
      }
      if (r.dryRun) dryRunWouldApply = [r.path];
      else {
        changedFiles.push(r.path);
        await appendFileChange(r.change);
        await emitExecutionEvent({
          kind: "FILE_CHANGED",
          message: `Directory created: ${path.basename(r.path)}`,
          taskId,
          significance: "routine",
        });
      }
      const verification = await runVerificationPlan({
        checks:
          mode === "DRY_RUN"
            ? [
                {
                  kind: "CUSTOM",
                  description: "dry-run recorded",
                },
              ]
            : opts.verificationPlan ?? [
                {
                  kind: "FILE_EXISTS",
                  description: "directory exists",
                  path: p,
                },
              ],
        changedFiles,
      });
      // CUSTOM unsupported → for dry-run force pass
      if (mode === "DRY_RUN") {
        return finish({
          status: "SUCCESS",
          verification: {
            passed: true,
            checks: [
              {
                kind: "CUSTOM",
                description: "dry-run — not applied",
                passed: true,
                detail: r.path,
              },
            ],
          },
          dryRunWouldApply,
        });
      }
      return finish({
        status: verification.passed ? "SUCCESS" : "VERIFICATION_FAILED",
        verification,
      });
    }

    if (opts.actionType === "WRITE_FILE" || opts.actionType === "GENERATE_ARTIFACT") {
      const p = opts.targetPaths?.[0];
      if (!p || opts.content == null) {
        return finish({
          status: "FAILED",
          verification: { passed: false, checks: [] },
        });
      }
      const r = await safeWriteFile({
        userPath: p,
        content: opts.content,
        taskId,
        requestId: request.id,
        mode,
      });
      if (!r.ok) {
        return finish({
          status: r.status === "BLOCKED" ? "BLOCKED" : "FAILED",
          blockedReason: r.reason,
          errorCategory: "POLICY_BLOCKED",
          verification: { passed: false, checks: [] },
        });
      }
      if (r.dryRun) dryRunWouldApply = [r.path];
      else {
        changedFiles.push(r.path);
        await appendFileChange(r.change);
        await emitExecutionEvent({
          kind: "FILE_CHANGED",
          message: `File written: ${path.basename(r.path)}`,
          taskId,
          significance: "notable",
        });
      }
      if (opts.actionType === "GENERATE_ARTIFACT" && mode === "APPLY_LOCAL") {
        const art = await registerArtifact({
          taskId,
          projectId: opts.projectId,
          absOrRelPath: r.path,
          type: "generated_file",
          requestId: request.id,
        });
        createdArtifacts.push(art.artifactId);
      }
      const verification =
        mode === "DRY_RUN"
          ? {
              passed: true,
              checks: [
                {
                  kind: "CUSTOM" as const,
                  description: "dry-run",
                  passed: true,
                  detail: "not applied",
                },
              ],
            }
          : await runVerificationPlan({
              checks: opts.verificationPlan ?? [
                {
                  kind: "FILE_EXISTS",
                  description: "file exists",
                  path: p,
                },
                ...(opts.content
                  ? [
                      {
                        kind: "CONTENT_MATCH" as const,
                        description: "content written",
                        path: p,
                        pattern: opts.content.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                      },
                    ]
                  : []),
              ],
              changedFiles,
            });
      return finish({
        status: verification.passed ? "SUCCESS" : "VERIFICATION_FAILED",
        verification,
        errorCategory: verification.passed ? undefined : "VERIFICATION_FAILURE",
      });
    }

    if (opts.actionType === "PATCH_FILE") {
      const p = opts.targetPaths?.[0];
      if (!p || !opts.patchOps?.length) {
        return finish({
          status: "FAILED",
          verification: { passed: false, checks: [] },
        });
      }
      const r = await safePatchFile({
        userPath: p,
        ops: opts.patchOps,
        taskId,
        requestId: request.id,
        mode,
        idempotencyKey: opts.idempotencyKey,
      });
      if (!r.ok) {
        return finish({
          status: r.status === "BLOCKED" ? "BLOCKED" : "FAILED",
          blockedReason: r.reason,
          errorCategory: "POLICY_BLOCKED",
          stderrSummary: r.reason,
          verification: { passed: false, checks: [] },
        });
      }
      stdoutSummary = r.diffSummary ?? "";
      if (!r.dryRun && !r.alreadyApplied) {
        changedFiles.push(r.path);
        await appendFileChange(r.change);
        await emitExecutionEvent({
          kind: "FILE_CHANGED",
          message: `File patched: ${path.basename(r.path)}`,
          taskId,
          significance: "notable",
        });
      }
      const verification = await runVerificationPlan({
        checks: opts.verificationPlan ?? [
          {
            kind: "FILE_EXISTS",
            description: "patched file exists",
            path: p,
          },
          ...opts.patchOps.map((op) => ({
            kind: "CONTENT_MATCH" as const,
            description: "replace present",
            path: p,
            pattern: op.replace.slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          })),
        ],
        changedFiles,
      });
      return finish({
        status: verification.passed ? "SUCCESS" : "VERIFICATION_FAILED",
        verification,
      });
    }

    if (opts.actionType === "MOVE_FILE") {
      const [from, to] = opts.targetPaths ?? [];
      if (!from || !to) {
        return finish({
          status: "FAILED",
          verification: { passed: false, checks: [] },
        });
      }
      const r = await safeMoveFile({
        from,
        to,
        taskId,
        requestId: request.id,
        mode,
      });
      if (!r.ok) {
        return finish({
          status: r.status === "BLOCKED" ? "BLOCKED" : "FAILED",
          blockedReason: r.reason,
          verification: { passed: false, checks: [] },
        });
      }
      changedFiles.push(r.path);
      await appendFileChange(r.change);
      const verification = await runVerificationPlan({
        checks: opts.verificationPlan ?? [
          { kind: "FILE_EXISTS", description: "moved target exists", path: to },
        ],
      });
      return finish({
        status: verification.passed ? "SUCCESS" : "VERIFICATION_FAILED",
        verification,
      });
    }

    // Commands / tests / builds / git / scripts
    if (
      opts.actionType === "RUN_COMMAND" ||
      opts.actionType === "RUN_TEST" ||
      opts.actionType === "RUN_BUILD" ||
      opts.actionType === "RUN_SCRIPT" ||
      opts.actionType === "GIT_INSPECT"
    ) {
      if (!opts.command) {
        return finish({
          status: "FAILED",
          verification: { passed: false, checks: [] },
        });
      }

      if (opts.actionType === "RUN_TEST") {
        await emitExecutionEvent({
          kind: "TEST_STARTED",
          message: `Test: ${opts.command}`,
          taskId,
          significance: "notable",
        });
      }
      if (opts.actionType === "RUN_BUILD") {
        await emitExecutionEvent({
          kind: "BUILD_STARTED",
          message: `Build: ${opts.command}`,
          taskId,
          significance: "notable",
        });
      }

      const maxRetries = opts.retryPolicy?.maxRetries ?? 0;
      let lastRun = await runSafeCommand({
        command: opts.command,
        args: opts.args,
        cwd: opts.workingDirectory ?? executionWorkRoot(),
        timeoutMs: opts.timeoutMs,
      });
      commandRisk = lastRun.risk;

      // Retry only for transient categories
      while (
        lastRun.status === "FAILED" &&
        lastRun.errorCategory === "ENVIRONMENT_FAILURE" &&
        retryCount < maxRetries
      ) {
        retryCount += 1;
        await new Promise((r) =>
          setTimeout(r, opts.retryPolicy?.backoffMs ?? 50),
        );
        lastRun = await runSafeCommand({
          command: opts.command!,
          args: opts.args,
          cwd: opts.workingDirectory ?? executionWorkRoot(),
          timeoutMs: opts.timeoutMs,
        });
      }

      exitCode = lastRun.exitCode ?? undefined;
      stdoutSummary = lastRun.stdoutSummary;
      stderrSummary = lastRun.stderrSummary;
      errorCategory = lastRun.errorCategory;
      blockedReason = lastRun.blockedReason;

      if (lastRun.status === "BLOCKED") {
        return finish({
          status: lastRun.risk === "GIT_MUTATE_REMOTE" || lastRun.blockedReason?.includes("APPROVAL")
            ? "APPROVAL_REQUIRED"
            : "BLOCKED",
          verification: { passed: false, checks: [] },
          commandRisk: lastRun.risk,
        });
      }
      if (lastRun.status === "TIMEOUT") {
        await emitExecutionEvent({
          kind: "EXECUTION_TIMEOUT",
          message: `Timeout: ${opts.description}`,
          taskId,
          significance: "important",
        });
        return finish({
          status: "TIMEOUT",
          verification: { passed: false, checks: [] },
        });
      }

      const defaultChecks: VerificationCheck[] =
        opts.actionType === "RUN_TEST"
          ? [
              { kind: "EXIT_ZERO", description: "exit 0" },
              { kind: "TEST_PASS", description: "tests pass (parsed)" },
            ]
          : opts.actionType === "RUN_BUILD"
            ? [
                { kind: "EXIT_ZERO", description: "exit 0" },
                { kind: "BUILD_PASS", description: "build pass" },
              ]
            : [{ kind: "EXIT_ZERO", description: "exit 0" }];

      const verification = await runVerificationPlan({
        checks: opts.verificationPlan?.length
          ? opts.verificationPlan
          : defaultChecks,
        exitCode: lastRun.exitCode,
        stdout: lastRun.stdout,
        stderr: lastRun.stderr,
        changedFiles,
      });

      if (opts.actionType === "RUN_TEST") {
        await emitExecutionEvent({
          kind: verification.passed ? "TEST_PASSED" : "TEST_FAILED",
          message: verification.passed ? "Tests passed" : "Tests failed",
          taskId,
          significance: "important",
        });
      }
      if (opts.actionType === "RUN_BUILD") {
        await emitExecutionEvent({
          kind: verification.passed ? "BUILD_PASSED" : "BUILD_FAILED",
          message: verification.passed ? "Build passed" : "Build failed",
          taskId,
          significance: "important",
        });
      }

      if (lastRun.status === "FAILED") {
        return finish({
          status: "FAILED",
          verification,
          errorCategory: lastRun.errorCategory ?? "UNKNOWN",
        });
      }
      if (!verification.passed) {
        return finish({
          status: "VERIFICATION_FAILED",
          verification,
          errorCategory: "VERIFICATION_FAILURE",
        });
      }
      await emitExecutionEvent({
        kind: "VERIFICATION_PASSED",
        message: `Verified: ${opts.description}`,
        taskId,
        significance: "notable",
      });
      return finish({ status: "SUCCESS", verification });
    }

    return finish({
      status: "FAILED",
      errorCategory: "UNKNOWN",
      verification: { passed: false, checks: [] },
    });
  } catch (e) {
    return finish({
      status: "FAILED",
      errorCategory: "UNKNOWN",
      stderrSummary: e instanceof Error ? e.message : String(e),
      verification: { passed: false, checks: [] },
    });
  }
}

/**
 * Bounded repair loop: on deterministic test failure, patch then retest.
 */
export async function executeWithRepair(opts: {
  description: string;
  projectId?: string;
  workingDirectory: string;
  testCommand: string;
  testArgs?: string[];
  buildCommand?: string;
  buildArgs?: string[];
  /** Patches to try on successive repair cycles (deterministic fixtures). */
  repairPatches: Array<{
    path: string;
    ops: Array<{ search: string; replace: string }>;
  }>;
  maxRepairCycles?: number;
  initialPatch?: {
    path: string;
    ops: Array<{ search: string; replace: string }>;
  };
  verificationExtra?: VerificationCheck[];
}): Promise<CodingAcceptanceResult> {
  const max = opts.maxRepairCycles ?? DEFAULT_EXECUTION_LIMITS.maxRepairCycles;
  const resultIds: string[] = [];
  let repairCycles = 0;

  if (opts.initialPatch) {
    const wr = await executeLocal({
      actionType: "PATCH_FILE",
      description: `Initial feature patch: ${opts.description}`,
      workingDirectory: opts.workingDirectory,
      targetPaths: [opts.initialPatch.path],
      patchOps: opts.initialPatch.ops,
      projectId: opts.projectId,
      workflow: "coding_acceptance",
      verificationPlan: [
        {
          kind: "CONTENT_MATCH",
          description: "feature present",
          path: opts.initialPatch.path,
          pattern: opts.initialPatch.ops[0]?.replace.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") ?? ".",
        },
      ],
    });
    resultIds.push(wr.id);
  }

  for (let cycle = 0; cycle <= max; cycle++) {
    const test = await executeLocal({
      actionType: "RUN_TEST",
      description: `Run tests (cycle ${cycle})`,
      workingDirectory: opts.workingDirectory,
      command: opts.testCommand,
      args: opts.testArgs,
      projectId: opts.projectId,
      workflow: "coding_acceptance",
      repairCycle: cycle,
      recordFeedback: cycle === max,
    });
    resultIds.push(test.id);

    if (test.status === "SUCCESS" && test.verification.passed) {
      if (opts.buildCommand) {
        const build = await executeLocal({
          actionType: "RUN_BUILD",
          description: "Run build",
          workingDirectory: opts.workingDirectory,
          command: opts.buildCommand,
          args: opts.buildArgs,
          projectId: opts.projectId,
          workflow: "coding_acceptance",
          verificationPlan: [
            ...(opts.verificationExtra ?? []),
            { kind: "EXIT_ZERO", description: "build exit 0" },
            { kind: "BUILD_PASS", description: "build pass" },
          ],
        });
        resultIds.push(build.id);
        if (!(build.status === "SUCCESS" && build.verification.passed)) {
          return {
            status: "PARTIAL",
            resultIds,
            repairCycles,
            text: "Tests passed but build failed",
          };
        }
      }
      return {
        status: "VERIFIED_COMPLETE",
        resultIds,
        repairCycles,
        text: [
          "VERIFIED COMPLETE",
          `repairCycles=${repairCycles}`,
          `results=${resultIds.join(",")}`,
          "REAL MONEY ACTIONS: DISABLED",
          "AUTONOMOUS PUBLISHING: DISABLED",
          "PRODUCTION DEPLOYMENT: DISABLED",
        ].join("\n"),
      };
    }

    if (cycle >= max) {
      await emitExecutionEvent({
        kind: "REPAIR_LIMIT_REACHED",
        message: `Repair limit ${max} reached`,
        significance: "important",
      });
      break;
    }

    const patch = opts.repairPatches[cycle];
    if (!patch) break;

    repairCycles += 1;
    await emitExecutionEvent({
      kind: "REPAIR_STARTED",
      message: `Repair cycle ${repairCycles}`,
      significance: "important",
    });
    const repairTask = await createWorkTask({
      title: `Repair cycle ${repairCycles}`,
      type: "LOCAL_REPAIR",
      origin: "child",
      status: "QUEUED",
    });
    const pr = await executeLocal({
      actionType: "PATCH_FILE",
      description: `Repair patch cycle ${repairCycles}`,
      taskId: repairTask.taskId,
      targetPaths: [patch.path],
      patchOps: patch.ops,
      workingDirectory: opts.workingDirectory,
      repairCycle: repairCycles,
      workflow: "coding_acceptance",
    });
    resultIds.push(pr.id);
  }

  return {
    status: "FAILED",
    resultIds,
    repairCycles,
    text: `FAILED after ${repairCycles} repair cycles (max ${max})`,
  };
}

export { classifyCommand, getResult };
