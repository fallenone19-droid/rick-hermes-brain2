import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { selectRepositoryContext } from "./context";
import { diffSnapshots, snapshotTree } from "./hash";
import { analyzeChangeImpact } from "./impact";
import { appendMemory, loadMemory } from "./memory";
import { protectedMergeGate } from "./merge";
import { applyPreciseEdits } from "./patch";
import { nextRepairRecord, resolveRepairBudget } from "./repair";
import { independentReviewGate } from "./review";
import { enforceScope, normalizeRelPath } from "./scope";
import { runValidationCommands } from "./terminal";
import {
  SELF_CODING_SAFETY,
  type BoundedRoadmapTask,
  type SelfCodingRunResult,
} from "./types";

function listKnownFiles(root: string, rel = "", acc: string[] = []): string[] {
  const abs = rel ? path.join(root, rel) : root;
  if (!existsSync(abs)) return acc;
  for (const name of readdirSync(abs)) {
    if (name === "node_modules" || name === ".git") continue;
    const childRel = rel ? `${rel}/${name}` : name;
    const st = statSync(path.join(root, childRel));
    if (st.isDirectory()) listKnownFiles(root, childRel, acc);
    else acc.push(normalizeRelPath(childRel));
  }
  return acc;
}

export function runBoundedRoadmapImplementation(opts: {
  root: string;
  task: BoundedRoadmapTask;
  /** Fresh-process resume: skip already-completed patches when memory says so. */
  resume?: boolean;
}): SelfCodingRunResult {
  const { root, task } = opts;
  const plannedPaths = task.plannedEdits.map((e) => normalizeRelPath(e.path));
  const scope = enforceScope({ files: plannedPaths, task });
  const emptyImpact = analyzeChangeImpact({
    plannedEdits: task.plannedEdits,
    context: [],
  });
  const emptyHashes = diffSnapshots({}, {});
  const base: Omit<SelfCodingRunResult, "ok" | "stopReason" | "resumePoint" | "detail"> =
    {
      taskId: task.taskId,
      stageId: task.stageId,
      contextFiles: [],
      impact: emptyImpact,
      scope,
      patches: [],
      validation: [],
      repairs: [],
      hashes: emptyHashes,
      review: independentReviewGate({ stageId: task.stageId, okSoFar: false }),
      merge: protectedMergeGate(),
      filesChanged: [],
      multiFile: plannedPaths.length >= 2,
      safety: SELF_CODING_SAFETY,
    };

  const stop = (
    result: Partial<SelfCodingRunResult> &
      Pick<SelfCodingRunResult, "ok" | "stopReason" | "resumePoint" | "detail">,
  ): SelfCodingRunResult => {
    appendMemory({
      root,
      taskId: task.taskId,
      stageId: task.stageId,
      step: result.resumePoint,
      detail: result.detail,
      stopReason: result.stopReason,
    });
    return { ...base, ...result, safety: SELF_CODING_SAFETY };
  };

  const priorMemory = loadMemory(root);
  const alreadyPatched =
    Boolean(opts.resume) &&
    priorMemory.lastTaskId === task.taskId &&
    (priorMemory.resumePoint === "VALIDATE" ||
      priorMemory.resumePoint === "HASH" ||
      priorMemory.resumePoint === "DONE");

  if (!SELF_CODING_SAFETY.businessOperationsGate) {
    return stop({
      ok: false,
      stopReason: "POLICY_BLOCKED",
      resumePoint: "STOPPED",
      detail: "BUSINESS_OPERATIONS_GATE must remain true",
    });
  }

  if (!scope.ok) {
    return stop({
      ok: false,
      stopReason: "SCOPE_DENIED",
      resumePoint: "SCOPE",
      detail: scope.reasons.join("; ") || "scope denied",
      scope,
    });
  }

  const knownFiles = listKnownFiles(root);
  const contextFiles = selectRepositoryContext({
    root,
    plannedEdits: task.plannedEdits,
    knownFiles,
  });
  appendMemory({
    root,
    taskId: task.taskId,
    stageId: task.stageId,
    step: "CONTEXT",
    detail: alreadyPatched
      ? `resume selected ${contextFiles.length} context files`
      : `selected ${contextFiles.length} context files`,
  });

  const impact = analyzeChangeImpact({
    plannedEdits: task.plannedEdits,
    context: contextFiles,
  });
  if (!impact.complete) {
    return stop({
      ok: false,
      stopReason: "IMPACT_INCOMPLETE",
      resumePoint: "IMPACT",
      detail: `missing required dependents: ${impact.missingFromPlan.join(", ")}`,
      contextFiles,
      impact,
      scope,
    });
  }

  const impactScope = enforceScope({ files: impact.impacted, task });
  if (!impactScope.ok) {
    return stop({
      ok: false,
      stopReason: "SCOPE_DENIED",
      resumePoint: "SCOPE",
      detail: `impacted file out of scope: ${impactScope.reasons.join("; ")}`,
      contextFiles,
      impact,
      scope: impactScope,
    });
  }

  const snapshotFiles = [
    ...new Set([...knownFiles, ...plannedPaths, ...impact.impacted]),
  ];
  const before = snapshotTree(root, snapshotFiles);

  let patches = base.patches;
  if (!alreadyPatched) {
    patches = applyPreciseEdits({ root, edits: task.plannedEdits });
    if (patches.some((p) => !p.ok)) {
      return stop({
        ok: false,
        stopReason: "PATCH_FAILED",
        resumePoint: "PATCH",
        detail: patches
          .filter((p) => !p.ok)
          .map((p) => `${p.path}: ${p.detail}`)
          .join("; "),
        contextFiles,
        impact,
        scope: impactScope,
        patches,
      });
    }
  }

  appendMemory({
    root,
    taskId: task.taskId,
    stageId: task.stageId,
    step: "VALIDATE",
    detail: alreadyPatched ? "resume skipped patch apply" : "patches applied",
  });

  let validation = runValidationCommands({
    commands: task.validationCommands,
    cwd: root,
  });
  const repairs = [];
  const budget = resolveRepairBudget(task.maxRepairAttempts);
  if (validation.some((v) => !v.ok) && task.repairEdits?.length) {
    for (let attempt = 1; attempt <= budget; attempt++) {
      const repairPatches = applyPreciseEdits({
        root,
        edits: task.repairEdits,
      });
      if (repairPatches.some((p) => !p.ok)) {
        repairs.push(
          nextRepairRecord({
            attempt,
            recovered: false,
            detail: repairPatches
              .filter((p) => !p.ok)
              .map((p) => p.detail)
              .join("; "),
          }),
        );
        break;
      }
      validation = runValidationCommands({
        commands: task.validationCommands,
        cwd: root,
      });
      const recovered = validation.every((v) => v.ok);
      repairs.push(
        nextRepairRecord({
          attempt,
          recovered,
          detail: recovered ? "repair validation pass" : "repair still failing",
        }),
      );
      if (recovered) break;
    }
  }

  if (validation.some((v) => !v.ok)) {
    const reason =
      repairs.length >= budget && budget > 0
        ? "REPAIR_LIMIT_REACHED"
        : "VALIDATION_FAILED";
    return stop({
      ok: false,
      stopReason: reason,
      resumePoint: "REPAIR",
      detail: validation
        .filter((v) => !v.ok)
        .map((v) => `${v.command}: ${v.summary}`)
        .join("; "),
      contextFiles,
      impact,
      scope: impactScope,
      patches,
      validation,
      repairs,
    });
  }

  const after = snapshotTree(root, snapshotFiles);
  const hashes = diffSnapshots(before, after);
  const filesChanged = [
    ...new Set([...hashes.changedFiles, ...hashes.addedFiles]),
  ].sort();
  const review = independentReviewGate({
    stageId: task.stageId,
    okSoFar: true,
  });
  const merge = protectedMergeGate();

  return stop({
    ok: true,
    stopReason: "PASS",
    resumePoint: "DONE",
    detail: `bounded multi-file implementation complete files=${filesChanged.length}`,
    contextFiles,
    impact,
    scope: impactScope,
    patches,
    validation,
    repairs,
    hashes,
    review,
    merge,
    filesChanged,
    multiFile: filesChanged.length >= 2 || plannedPaths.length >= 2,
  });
}
