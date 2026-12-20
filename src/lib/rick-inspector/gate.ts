import { readRoutingConfig } from "../rick-worker-orchestrator/model-routing";
import { stageUiCheck, validateUiCheck } from "./ui-check";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadLessons } from "../rick-lessons/lessons";
import { pickLessons } from "../rick-report-card/feed";
import { fixNote } from "./parse";
import { inspectPullRequest } from "./inspect";
import { cachedPass, patchIdOf, rememberPass } from "./pass-cache";
import { OVERRIDE_MODEL } from "./override";
import { failedVerdictsFor, readConfig, readQueue } from "./store";
import { loadPackIndex, packForTask, readPackConfig, rubricForType } from "../rick-skill-packs/packs";
import { appendMemory } from "../rick-skill-packs/memory";
import { learnFromPass, rulesLines, type Distiller } from "../rick-skill-packs/rules";
import type { RubricLine } from "../rick-skill-packs/rubric-lines";
import type { InspectionVerdict, InspectorRunner } from "./types";

export const MAX_INSPECTOR_REDOS = 2;
/** With skill packs on: a job below the bar is requeued ONCE with the exact misses; the second fail stops it and goes to Michael (2 attempts in all, no all-night loops). */
export const MAX_INSPECTOR_REDOS_WITH_PACKS = 1;

/** With model routing ON the ladder has three tries (Medium model, Opus 5.5, then Grok), so a task is sent back twice before it escalates. */
export const MAX_INSPECTOR_REDOS_WITH_ROUTING = 2;

/** How many times a failed task is sent back before it escalates. */
export function inspectorRedoLimit(hermesHome: string): number {
  try {
    if (readRoutingConfig(hermesHome).enabled) return MAX_INSPECTOR_REDOS_WITH_ROUTING;
    return readPackConfig(hermesHome).enabled ? MAX_INSPECTOR_REDOS_WITH_PACKS : MAX_INSPECTOR_REDOS;
  } catch {
    return MAX_INSPECTOR_REDOS;
  }
}
/** After this many unreadable or tampered answers in a row the job goes to Michael instead of burning more Claude usage. */
export const MAX_INSPECTOR_INVALID = 3;

export type GateDecision =
  | { kind: "off" }
  | { kind: "pass"; verdict: InspectionVerdict; /** True when this is the SAVED pass for the same patch: no new inspection ran and nothing was spent. */ fromCache?: boolean }
  | { kind: "send_back"; verdict: InspectionVerdict; notes: string }
  | { kind: "escalate"; verdict: InspectionVerdict | null; notes: string }
  | { kind: "queued"; reason: "LIMIT" | "NOT_SIGNED_IN" | "ERROR" | "RUNNING"; detail: string };

/** Pure. The doctor-log line for a gate decision, or null when there is nothing new to say: a PASS that is the SAVED result (no new inspection, nothing spent) is not logged again. */
export function passLogLine(pr: number, decision: GateDecision): string | null {
  if (decision.kind !== "pass" || decision.fromCache) return null;
  if (decision.verdict.model === OVERRIDE_MODEL) return `Pull request ${pr} was let past the Inspector by Michael's password override (not an Inspector pass); it now goes to the Supervisor and the human gate.`;
  return `The Inspector passed pull request ${pr} (grade ${decision.verdict.grade}); it now goes to the Supervisor.`;
}

/** Pure: a failed inspection goes back to a worker twice, then to Michael. */
export function afterFail(redosSoFar: number, maxRedos: number = MAX_INSPECTOR_REDOS): "send_back" | "escalate" {
  return redosSoFar >= maxRedos ? "escalate" : "send_back";
}

/** The plain-English line for Health and the doctor log when a job is waiting. */
export function waitingLine(reason: "LIMIT" | "NOT_SIGNED_IN" | "ERROR" | "RUNNING"): string {
  if (reason === "RUNNING") return "Inspector is checking this pull request in the background; its answer is used on a later pass. Nothing passes without inspection.";
  if (reason === "LIMIT") return "Inspector waiting for the Claude limit to reset. Nothing passes without inspection.";
  if (reason === "NOT_SIGNED_IN") return "Inspector cannot start: Claude Code is not signed in on this PC. Sign in once (run `claude` in the Ubuntu terminal and log in). Nothing passes without inspection.";
  return "Inspector could not finish. Nothing passes without inspection; it will try again.";
}

const RUBRIC_REL = "RickVault/07 Knowledge/Skills/inspection-rubric.md";

/**
 * The rubric the Inspector grades by. The doctor's own checkout can be far behind main (it was 344 commits behind and had no
 * rubric, so every inspection was queued), so when the working copy lacks the file it is read from origin/main, never from the
 * pull request being judged (a pull request must not be able to edit the rubric it is graded by).
 */
export function readRubric(repoDir: string): string {
  try {
    const t = fs.readFileSync(path.join(repoDir, ...RUBRIC_REL.split("/")), "utf8");
    if (t.trim()) return t;
  } catch {
    /* fall through to origin/main */
  }
  try {
    return execFileSync("git", ["-C", repoDir, "show", `origin/main:${RUBRIC_REL}`], { encoding: "utf8", timeout: 20_000, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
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
  /** Calibration only: never use or write the pass cache, and save nothing. */
  dryRun?: boolean;
}): Promise<GateDecision> {
  const config = readConfig(opts.hermesHome);
  if (!config.enabled) return { kind: "off" };
  const now = opts.now ?? new Date();
  const patchId = patchIdOf(opts.repoDir, opts.headSha);
  const already = opts.dryRun ? null : cachedPass(opts.hermesHome, opts.pr, patchId, now);
  if (already) return { kind: "pass", verdict: already, fromCache: true };
  // A pull request that changes what Michael sees must come with screenshots of the live page next to the approved mockup.
  const ui = validateUiCheck({ pr: opts.pr, changedFiles: opts.changedFiles, patchId });
  if (ui.required && !ui.ok) {
    const v: InspectionVerdict = { schemaVersion: 1, pr: opts.pr, branch: opts.branch, roadmapItem: opts.roadmapItem, verdict: "FAIL", grade: "D", wrong: [ui.reason], fix: [ui.fix], check: ["The folder has the three screenshots, mockup.png, compare.png and a CHECK.md whose PATCH_ID is this patch."], lesson: "L-048", pattern: "ui change without screenshots", ran: ["looked for the ui-checks folder"], model: "none", tokensIn: 0, tokensOut: 0, costUsd: 0, inspectedAt: now.toISOString() } as InspectionVerdict;
    const notes = fixNote(v);
    return afterFail(opts.redosSoFar, inspectorRedoLimit(opts.hermesHome)) === "escalate"
      ? { kind: "escalate", verdict: v, notes: `Failed inspection ${opts.redosSoFar + 1} times (UI screenshots missing). ${notes}` }
      : { kind: "send_back", verdict: v, notes };
  }
  const uiStaged = ui.required && ui.ok ? stageUiCheck(ui.dir, opts.pr) : undefined;
  const rubric = readRubric(opts.repoDir);
  if (!rubric.trim()) return { kind: "queued", reason: "ERROR", detail: "the inspection rubric file is missing, so nothing can be inspected" };
  const lessons = pickLessons({ roadmapItem: opts.roadmapItem, title: opts.taskText, lessons: loadLessons(), hits: {}, max: 8 });
  // Skill packs on and this item type has a pack: the Inspector scores EVERY line of the pack's rubric (pass, or the exact miss).
  let pack: { type: string; text: string; lines: RubricLine[]; rules?: string[] } | undefined;
  try {
    if (readPackConfig(opts.hermesHome).enabled) {
      const index = loadPackIndex(opts.repoDir);
      const match = packForTask({ roadmap_item: opts.roadmapItem, title: opts.taskText }, index);
      const r = match ? rubricForType(opts.repoDir, index, match.type) : null;
      if (match && r) pack = { type: match.type, text: r.text, lines: r.lines, rules: rulesLines(opts.hermesHome, match.type) };
    }
  } catch {
    pack = undefined;
  }
  let outcome: Awaited<ReturnType<typeof inspectPullRequest>>;
  try {
    outcome = await inspectPullRequest({ ...opts, rubric, lessons, config, pack, uiCheckFiles: uiStaged?.files });
  } finally {
    // The staged screenshot copies live only for this inspection.
    if (uiStaged) fs.rmSync(uiStaged.dir, { recursive: true, force: true });
  }
  if (outcome.kind === "queued") return { kind: "queued", reason: outcome.reason, detail: outcome.detail };
  if (outcome.kind === "invalid" && opts.dryRun) return { kind: "queued", reason: "ERROR", detail: outcome.detail };
  if (outcome.kind === "invalid") {
    const tries = readQueue(opts.hermesHome).find((q) => q.pr === opts.pr)?.tries ?? 1;
    if (tries >= MAX_INSPECTOR_INVALID) return { kind: "escalate", verdict: null, notes: `The inspector gave an unusable answer ${tries} times (${outcome.detail}). A person needs to look at pull request ${opts.pr}.` };
    return { kind: "queued", reason: "ERROR", detail: outcome.detail };
  }
  const v = outcome.verdict;
  if (!opts.dryRun) recordPackMemory(opts, v, now);
  if (v.verdict === "PASS") {
    if (!opts.dryRun) {
      rememberPass(opts.hermesHome, opts.pr, patchId, v, now);
      await learnAfterPass(opts, v, now);
    }
    return { kind: "pass", verdict: v };
  }
  const notes = fixNote(v);
  return afterFail(opts.redosSoFar, inspectorRedoLimit(opts.hermesHome)) === "escalate"
    ? { kind: "escalate", verdict: v, notes: `Failed inspection ${opts.redosSoFar + 1} times (latest grade ${v.grade}). ${notes}` }
    : { kind: "send_back", verdict: v, notes };
}

/**
 * LEARN FROM EVERY B: a job that passes after failed tries is compared with those tries, and 1 to 3 "do this the first time" rules for its
 * type are merged into the skill pack's rules (workers get them at the start of the next job of that type; the Inspector checks them).
 * A first-try pass teaches nothing. Once per passing patch. Never throws.
 */
export async function learnAfterPass(opts: { hermesHome: string; repoDir: string; roadmapItem: string; taskText: string; /** The model call that writes the rules; unset (the default) means the Inspector's own fix lines become the rules. No network either way unless one is given. */ distill?: Distiller }, v: InspectionVerdict, now: Date): Promise<void> {
  try {
    if (!readPackConfig(opts.hermesHome).enabled) return;
    const match = packForTask({ roadmap_item: opts.roadmapItem, title: opts.taskText }, loadPackIndex(opts.repoDir));
    if (!match) return;
    const failed = failedVerdictsFor(opts.hermesHome, opts.roadmapItem, v.inspectedAt).slice(-3);
    if (!failed.length) return;
    const marker = path.join(opts.hermesHome, "rick-skill-memory", "learned.json");
    const key = `${opts.roadmapItem}|${v.headSha}`;
    let learned: string[] = [];
    try { learned = JSON.parse(fs.readFileSync(marker, "utf8")) as string[]; } catch { learned = []; }
    if (learned.includes(key)) return;
    const res = await learnFromPass({
      hermesHome: opts.hermesHome, type: match.type, item: opts.roadmapItem, now,
      failed: failed.map((f) => ({ grade: f.grade, wrong: f.wrong, fix: f.fix, pattern: f.pattern })),
      passed: { grade: v.grade, ran: v.ran, pattern: v.pattern },
      distill: opts.distill,
    });
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(marker, JSON.stringify([...learned, key].slice(-200)), "utf8");
    // One line per learning attempt (also when nothing was kept): what was learned, and every candidate thrown away as too specific with the reason.
    if (res.learned || res.rejected?.length) {
      const dropped = (res.rejected ?? []).map((r) => `${r.why}: ${r.text.slice(0, 80)}`).join(" | ");
      fs.appendFileSync(path.join(opts.hermesHome, "rick-skill-memory", "learned.log"), `${now.toISOString()} item=${opts.roadmapItem} type=${match.type} via=${res.via} new=${res.added.length} repeated=${res.merged}${dropped ? ` too_specific=${res.rejected!.length} [${dropped}]` : ""}\n`, "utf8");
    }
  } catch {
    /* a lesson that could not be written never fails an inspection */
  }
}

/** One short memory record per inspected job of a type that has a skill pack (only when RICK_SKILL_PACKS.json is on). Never throws. */
export function recordPackMemory(opts: { hermesHome: string; repoDir: string; roadmapItem: string; taskText: string; changedFiles: readonly string[] }, v: InspectionVerdict, now: Date): void {
  try {
    if (!readPackConfig(opts.hermesHome).enabled) return;
    const match = packForTask({ roadmap_item: opts.roadmapItem, title: opts.taskText }, loadPackIndex(opts.repoDir));
    if (!match) return;
    const passed = v.verdict === "PASS";
    appendMemory(opts.hermesHome, {
      at: now.toISOString(),
      type: match.type,
      item: opts.roadmapItem,
      asked: String(opts.taskText).split("\n")[0],
      changed: `${opts.changedFiles.length} files: ${opts.changedFiles.slice(0, 4).join(", ")}`,
      grade: v.grade,
      failed: passed ? [] : v.wrong,
      lesson: passed ? `passed${v.ran.length ? `: ${v.ran.slice(0, 2).join("; ")}` : ""}` : `do differently: ${v.fix[0] ?? v.pattern}`,
    });
  } catch {
    /* memory is a help, never a reason to fail an inspection */
  }
}
