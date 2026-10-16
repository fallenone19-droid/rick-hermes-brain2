import fs from "node:fs";
import path from "node:path";
import { loadLessons } from "../rick-lessons/lessons";
import { pickLessons } from "../rick-report-card/feed";
import { fixNote } from "./parse";
import { inspectPullRequest } from "./inspect";
import { readConfig, readQueue } from "./store";
import type { InspectionVerdict, InspectorRunner } from "./types";

export const MAX_INSPECTOR_REDOS = 2;
/** After this many unreadable or tampered answers in a row the job goes to Michael instead of burning more Claude usage. */
export const MAX_INSPECTOR_INVALID = 3;

export type GateDecision =
  | { kind: "off" }
  | { kind: "pass"; verdict: InspectionVerdict }
  | { kind: "send_back"; verdict: InspectionVerdict; notes: string }
  | { kind: "escalate"; verdict: InspectionVerdict | null; notes: string }
  | { kind: "queued"; reason: "LIMIT" | "NOT_SIGNED_IN" | "ERROR"; detail: string };

/** Pure: a failed inspection goes back to a worker twice, then to Michael. */
export function afterFail(redosSoFar: number): "send_back" | "escalate" {
  return redosSoFar >= MAX_INSPECTOR_REDOS ? "escalate" : "send_back";
}

/** The plain-English line for Health and the doctor log when a job is waiting. */
export function waitingLine(reason: "LIMIT" | "NOT_SIGNED_IN" | "ERROR"): string {
  if (reason === "LIMIT") return "Inspector waiting for the Claude limit to reset. Nothing passes without inspection.";
  if (reason === "NOT_SIGNED_IN") return "Inspector cannot start: Claude Code is not signed in on this PC. Sign in once (run `claude` in the Ubuntu terminal and log in). Nothing passes without inspection.";
  return "Inspector could not finish. Nothing passes without inspection; it will try again.";
}

/**
 * The one call the doctor makes before it publishes a gate. OFF (the shipped default) returns "off" and the doctor behaves exactly
 * as before. ON: every worker pull request is inspected first; PASS continues to the Supervisor, FAIL goes back to the worker with
 * exact fix notes (twice, then Michael), and when Claude cannot be used the job waits (nothing passes uninspected).
 */
export async function inspectBeforeGate(opts: {
  hermesHome: string;
  repoDir: string;
  headSha: string;
  pr: number;
  branch: string;
  roadmapItem: string;
  taskText: string;
  prDescription: string;
  changedFiles: readonly string[];
  /** How many times this task was already sent back (task.quality_redos). */
  redosSoFar: number;
  runner: InspectorRunner;
  now?: Date;
}): Promise<GateDecision> {
  const config = readConfig(opts.hermesHome);
  if (!config.enabled) return { kind: "off" };
  let rubric = "";
  try {
    rubric = fs.readFileSync(path.join(opts.repoDir, "RickVault", "07 Knowledge", "Skills", "inspection-rubric.md"), "utf8");
  } catch {
    rubric = "";
  }
  if (!rubric.trim()) return { kind: "queued", reason: "ERROR", detail: "the inspection rubric file is missing, so nothing can be inspected" };
  const lessons = pickLessons({ roadmapItem: opts.roadmapItem, title: opts.taskText, lessons: loadLessons(), hits: {}, max: 8 });
  const outcome = await inspectPullRequest({ ...opts, rubric, lessons, config });
  if (outcome.kind === "queued") return { kind: "queued", reason: outcome.reason, detail: outcome.detail };
  if (outcome.kind === "invalid") {
    const tries = readQueue(opts.hermesHome).find((q) => q.pr === opts.pr)?.tries ?? 1;
    if (tries >= MAX_INSPECTOR_INVALID) return { kind: "escalate", verdict: null, notes: `The inspector gave an unusable answer ${tries} times (${outcome.detail}). A person needs to look at pull request ${opts.pr}.` };
    return { kind: "queued", reason: "ERROR", detail: outcome.detail };
  }
  const v = outcome.verdict;
  if (v.verdict === "PASS") return { kind: "pass", verdict: v };
  const notes = fixNote(v);
  return afterFail(opts.redosSoFar) === "escalate"
    ? { kind: "escalate", verdict: v, notes: `Failed inspection ${opts.redosSoFar + 1} times (latest grade ${v.grade}). ${notes}` }
    : { kind: "send_back", verdict: v, notes };
}
