import type { Lesson } from "../rick-lessons/lessons";
import { writeInspections } from "../rick-report-card/inspections";
import { looksIncomplete, parseVerdict } from "./parse";
import { buildInspectorPrompt } from "./prompt";
import { queueAdd, queueRemove, recordUsage, saveVerdict } from "./store";
import type { InspectOutcome, InspectorConfig, InspectorRunner } from "./types";
import { makeCheckout } from "./worktree";
import type { RubricLine } from "../rick-skill-packs/rubric-lines";

/**
 * Inspect one pull request. Read-only by construction: a throwaway checkout at the exact head, a runner with no edit, write,
 * web or push tools, and a check afterwards that nothing tracked changed. Nothing passes unless the inspector actually ran and
 * answered in a readable verdict; when Claude is not available the job is QUEUED, never passed.
 */
export async function inspectPullRequest(opts: {
  repoDir: string;
  headSha: string;
  pr: number;
  branch: string;
  roadmapItem: string;
  taskText: string;
  prDescription: string;
  changedFiles: readonly string[];
  rubric: string;
  lessons: readonly Lesson[];
  runner: InspectorRunner;
  hermesHome: string;
  config: InspectorConfig;
  now?: Date;
  nodeModulesFrom?: string;
  /** The item type's skill pack rubric (when packs are on): the Inspector scores every line. */
  pack?: { type: string; text: string; lines: readonly RubricLine[]; rules?: readonly string[] };
  /** Staged screenshots of the live page and the approved mockup (UI pull requests): the Inspector opens and compares them. */
  uiCheckFiles?: Record<string, string>;
  /** Calibration: judge exactly as normal but save nothing (no verdict file, no queue entry, no report-card grade). */
  dryRun?: boolean;
}): Promise<InspectOutcome> {
  const now = opts.now ?? new Date();
  const checkout = makeCheckout(opts.repoDir, opts.headSha, { nodeModulesFrom: opts.nodeModulesFrom });
  const prompt = buildInspectorPrompt({
    prNumber: opts.pr,
    branch: opts.branch,
    roadmapItem: opts.roadmapItem,
    taskText: opts.taskText,
    prDescription: opts.prDescription,
    changedFiles: opts.changedFiles,
    rubric: opts.rubric,
    lessons: opts.lessons,
    passGrade: opts.config.passGrade,
    scratchDir: checkout.scratchDir,
    pack: opts.pack ? { type: opts.pack.type, text: opts.pack.text, ids: opts.pack.lines.map((l) => l.id), rules: opts.pack.rules } : undefined,
    uiCheckFiles: opts.uiCheckFiles,
  });
  let result: Awaited<ReturnType<InspectorRunner["run"]>>;
  let untouched: ReturnType<typeof checkout.isUntouched>;
  try {
    result = await opts.runner.run({ prompt, cwd: checkout.dir, scratchDir: checkout.scratchDir, timeoutMs: opts.config.timeoutMinutes * 60_000 });
    untouched = checkout.isUntouched();
  } finally {
    checkout.cleanUp();
  }
  if (!untouched.ok) return { kind: "invalid", detail: `the inspector changed the checkout, so its answer is not trusted: ${untouched.detail}` };
  if (result.kind === "unavailable") {
    if (opts.dryRun) return { kind: "queued", reason: result.reason, detail: result.detail };
    queueAdd(opts.hermesHome, { pr: opts.pr, branch: opts.branch, roadmapItem: opts.roadmapItem, reason: result.reason, detail: result.detail }, now);
    return { kind: "queued", reason: result.reason, detail: result.detail };
  }
  const parsed = parseVerdict(result.text, opts.config.passGrade, opts.pack?.lines);
  if (!parsed.ok) {
    if (opts.dryRun) return { kind: "invalid", detail: parsed.reason };
    queueAdd(opts.hermesHome, { pr: opts.pr, branch: opts.branch, roadmapItem: opts.roadmapItem, reason: "ERROR", detail: `unreadable verdict: ${parsed.reason}` }, now);
    return { kind: "invalid", detail: parsed.reason };
  }
  if (looksIncomplete(parsed.value.wrong, result.denials ?? [])) {
    if (opts.dryRun) return { kind: "invalid", detail: "commands were refused, so the inspection is incomplete" };
    const detail = `the inspector could not run or open things because commands were refused (${(result.denials ?? []).slice(0, 2).join(" | ")}); not graded, will be tried again`;
    queueAdd(opts.hermesHome, { pr: opts.pr, branch: opts.branch, roadmapItem: opts.roadmapItem, reason: "ERROR", detail }, now);
    return { kind: "invalid", detail };
  }
  const verdict = {
    schemaVersion: 1 as const,
    pr: opts.pr,
    branch: opts.branch,
    roadmapItem: opts.roadmapItem,
    ...parsed.value,
    ...(opts.pack ? { packType: opts.pack.type } : {}),
    model: result.model,
    tokensIn: result.tokensIn,
    tokensOut: result.tokensOut,
    costUsd: result.costUsd,
    inspectedAt: now.toISOString(),
    headSha: opts.headSha,
    denials: result.denials ?? [],
  };
  if (opts.dryRun) return { kind: "verdict", verdict };
  saveVerdict(opts.hermesHome, verdict);
  recordUsage(opts.hermesHome, verdict);
  // The grade feeds the report card, the Roadmap's honest grades and the training data.
  writeInspections(opts.hermesHome, [{ pr: opts.pr, grade: verdict.grade, pattern: verdict.pattern || (verdict.verdict === "PASS" ? "clean" : "see inspector note"), source: "inspector", inspectedAt: verdict.inspectedAt }], now);
  queueRemove(opts.hermesHome, opts.pr, now);
  return { kind: "verdict", verdict };
}
