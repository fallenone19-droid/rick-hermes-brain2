/**
 * The trust ladder (Skill Packs Plan addition 4): graduated autonomy for work on Rick himself, like the worker-concurrency ramp.
 *   Level 0  Claude Code does core work (the state before the core manual existed)
 *   Level 1  Rick PLANS the fix and writes down the tests; Claude Code BUILDS   <- starts here once the routing and core manual have landed
 *   Level 2  Rick's worker (Claude-backed) builds; the Inspector AND Claude Code review before the gate
 *   Level 3  Rick alone; the Inspector judges; Michael approves the RED card
 * Loop files (decide.ts LOOP_FILE_PREFIXES): Claude Code's branches may edit them at every level; Rick's own workers only from Level 2 (loopEditAllowed), whatever their task is called.
 * Promotion is PROPOSED after 5 core fixes in a row at B or better and needs Michael's yes (he edits the level, or says so); a D or F, or any
 * fire-drill failure, drops one level at once; a C resets the streak. The level is shown on Health (rick-loop-doctor/trust-ladder.json).
 */
import fs from "node:fs";
import path from "node:path";
import { createRoadmapTask, loadTaskLedger } from "../rick-worker-orchestrator/task-state";

export const PROMOTE_AFTER = 5;
export const MAX_LEVEL = 3;
export type Level = 0 | 1 | 2 | 3;
export type Outcome = { at: string; item: string; pr: number | null; grade: string; drillsOk: boolean };
export type LadderState = { level: Level; streak: number; proposed: Level | null; history: Outcome[]; /** The `at` of the last failed drill already acted on (a failed drill drops ONE level, once). */ lastDrillAt?: string | null };

export const LEVEL_LABELS: Record<Level, string> = {
  0: "Level 0: Claude Code does core work",
  1: "Level 1: Rick plans the fix and the tests, Claude Code builds",
  2: "Level 2: Rick's worker builds, the Inspector and Claude Code review",
  3: "Level 3: Rick alone, the Inspector judges, Michael approves",
};

const file = (hermesHome: string) => path.join(hermesHome, "RICK_TRUST_LADDER.json");

export function readLadder(hermesHome: string): LadderState {
  try {
    const raw = JSON.parse(fs.readFileSync(file(hermesHome), "utf8").replace(/^﻿/, "")) as Partial<LadderState>;
    const level = ([0, 1, 2, 3] as Level[]).includes(raw.level as Level) ? (raw.level as Level) : 0;
    return { lastDrillAt: typeof raw.lastDrillAt === "string" ? raw.lastDrillAt : null, level, streak: Number(raw.streak) > 0 ? Number(raw.streak) : 0, proposed: raw.proposed != null && raw.proposed > level && raw.proposed <= MAX_LEVEL ? (raw.proposed as Level) : null, history: Array.isArray(raw.history) ? raw.history.slice(-40) : [] };
  } catch {
    return { level: 0, streak: 0, proposed: null, history: [] };
  }
}

export function writeLadder(hermesHome: string, s: LadderState): void {
  fs.mkdirSync(hermesHome, { recursive: true });
  const tmp = `${file(hermesHome)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ ...s, history: s.history.slice(-40) }, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, file(hermesHome));
}

const GOOD = new Set(["A", "B"]);
const BAD = new Set(["D", "F"]);

/** Pure. What one finished core fix does to the ladder. Returns the new state and a plain note for the log (null when nothing changed). */
export function recordOutcome(state: LadderState, o: Outcome): { state: LadderState; note: string | null } {
  const history = [...state.history, o].slice(-40);
  const grade = String(o.grade).toUpperCase().charAt(0);
  if (!o.drillsOk || BAD.has(grade)) {
    const level = Math.max(0, state.level - 1) as Level;
    return { state: { ...state, level, streak: 0, proposed: null, history }, note: level < state.level ? `trust ladder drops to ${LEVEL_LABELS[level]} (${!o.drillsOk ? "a fire drill failed" : `${o.item} got a ${grade}`})` : `trust ladder stays at Level 0 (${!o.drillsOk ? "a fire drill failed" : `${o.item} got a ${grade}`})` };
  }
  if (!GOOD.has(grade)) return { state: { ...state, streak: 0, proposed: null, history }, note: state.streak > 0 ? `trust ladder streak reset by a ${grade || "?"} on ${o.item}` : null };
  const streak = state.streak + 1;
  const proposed: Level | null = streak >= PROMOTE_AFTER && state.level < MAX_LEVEL ? ((state.level + 1) as Level) : state.proposed;
  return { state: { ...state, streak, proposed, history }, note: proposed && proposed !== state.proposed ? `trust ladder: ${streak} core fixes in a row at B or better, Rick proposes ${LEVEL_LABELS[proposed]}; Michael decides` : null };
}

/** Pure. The plan task Level 1 asks a Cursor worker for, per task waiting in Claude Code's queue (docs only: the plan and the tests in words). */
export function planTaskFor(entry: { roadmap_item: string; title: string }): { roadmap_item: string; title: string; idempotency_key: string } {
  const item = `plan-${entry.roadmap_item}`.slice(0, 80);
  return {
    roadmap_item: item,
    idempotency_key: `trust-ladder-l1:${entry.roadmap_item}`,
    title: [
      `Level 1 plan for ${entry.roadmap_item}: ${entry.title}`,
      "",
      `Rick plans, Claude Code builds. Write ONE markdown file, rick/plans/${entry.roadmap_item}.md, and change nothing else (docs only: no code, no tests, no loop files).`,
      "Write it as a research note (the research-note pack: specific, with evidence you can follow) and use the loop-fix pack's map of Rick's parts and its invariants as your reference. The file must contain, in plain words:",
      "1. WHAT IS WRONG: the exact files and lines, the real failure (a log line, a test, an Inspector note), and why the existing rule did not stop it.",
      "2. THE SMALLEST CHANGE that fixes it: one function or one rule, which files, and what it must never break (the invariants).",
      "3. THE TESTS TO WRITE: each test as a sentence (what it drives, the bad input, what must be refused and what must not change on disk). They must use the real path, not a helper.",
      "4. THE BREAK TEST: which line to remove or neutralise in a scratch copy and which test must then fail.",
      "5. HOW TO PROVE IT in the scheduled environment (bare PATH, the scheduled tree) and which smokes and drills to run.",
      "6. RISKS and what could go wrong.",
      "Do not guess: if you cannot find the cause, say what you looked at and what is still unknown.",
    ].join("\n"),
  };
}

export type LadderFile = { level: Level; label: string; streak: number; promoteAfter: number; proposed: string | null; plans: Array<{ item: string; ready: boolean }>; at: string };

export function writeLadderFile(logDir: string, s: LadderState, plans: LadderFile["plans"], now: Date): void {
  fs.mkdirSync(logDir, { recursive: true });
  const body: LadderFile = { level: s.level, label: LEVEL_LABELS[s.level], streak: s.streak, promoteAfter: PROMOTE_AFTER, proposed: s.proposed != null ? LEVEL_LABELS[s.proposed] : null, plans, at: now.toISOString() };
  fs.writeFileSync(path.join(logDir, "trust-ladder.json"), `${JSON.stringify(body, null, 1)}\n`, "utf8");
}

export const MAX_PLANS_IN_FLIGHT = 2;
const LIVE_PLAN_STATES = new Set(["READY", "RUNNING", "FAILED_RETRYABLE", "AWAITING_INSPECTION"]);

/** Pure. Which waiting Claude-queue items need a plan task now: Level 1 or higher, no plan task yet, and at most MAX_PLANS_IN_FLIGHT open at once (cost). */
export function itemsNeedingPlans(level: Level, queue: ReadonlyArray<{ roadmap_item: string; title: string }>, existing: ReadonlyArray<{ roadmap_item: string; state: string }>): Array<{ roadmap_item: string; title: string }> {
  if (level < 1) return [];
  const have = new Set(existing.map((t) => t.roadmap_item));
  // A plan holds a slot only while it is LIVE: a finished, escalated, failed or cancelled plan does not (two stuck plans must not stop Level 1 forever).
  const open = existing.filter((t) => t.roadmap_item.startsWith("plan-") && LIVE_PLAN_STATES.has(t.state)).length;
  const room = Math.max(0, MAX_PLANS_IN_FLIGHT - open);
  return queue.filter((q) => !q.roadmap_item.startsWith("plan-") && !have.has(`plan-${q.roadmap_item}`.slice(0, 80))).slice(0, room);
}

/** Creates the plan tasks Level 1 asks for (idempotent by key). Returns the plan items created. */
export async function ensurePlanTasks(level: Level, queue: ReadonlyArray<{ roadmap_item: string; title: string }>): Promise<string[]> {
  const ledger = await loadTaskLedger();
  const made: string[] = [];
  for (const q of itemsNeedingPlans(level, queue, ledger.tasks)) {
    const plan = planTaskFor(q);
    await createRoadmapTask({ roadmap_item: plan.roadmap_item, title: plan.title, priority: 1.25, state: "READY", idempotency_key: plan.idempotency_key });
    made.push(plan.roadmap_item);
  }
  return made;
}

/** Which queue items already have a plan file in the repo checkout (rick/plans/<item>.md): Claude Code builds from it. */
export function plansReady(repoRoot: string, queue: ReadonlyArray<{ roadmap_item: string }>): LadderFile["plans"] {
  return queue.map((q) => ({ item: q.roadmap_item, ready: fs.existsSync(path.join(repoRoot, "rick", "plans", `${q.roadmap_item}.md`)) }));
}

/** After Claude Code's PR for a queue task landed: read the Inspector grade of that PR and move the ladder. Returns the plain note (or null). */
export function ladderAfterLanding(hermesHome: string, landed: { roadmap_item: string; pr: number | null }, now: Date): string | null {
  let grade = "";
  try {
    if (landed.pr) grade = String((JSON.parse(fs.readFileSync(path.join(hermesHome, "rick-inspections", `pr-${landed.pr}.json`), "utf8")) as { latest?: { grade?: string } }).latest?.grade ?? "");
  } catch {
    grade = "";
  }
  if (!grade) return null;
  // A failed drill is handled by checkDrill (once, every pass), not here: a stale failure must not drop a level for every PR that lands.
  const r = recordOutcome(readLadder(hermesHome), { at: now.toISOString(), item: landed.roadmap_item, pr: landed.pr, grade, drillsOk: true });
  writeLadder(hermesHome, r.state);
  return r.note;
}

/**
 * Every doctor pass: a FAILED weekly fire drill drops the ladder ONE level at once, and only once per drill (its `at` is remembered), however long
 * drill-last.json keeps saying pass:false. Returns the plain note when it dropped.
 */
export function checkDrill(hermesHome: string, now: Date): string | null {
  let rec: { at?: string; pass?: boolean; name?: string } = {};
  try {
    rec = JSON.parse(fs.readFileSync(path.join(hermesHome, "rick-loop-doctor", "drill-last.json"), "utf8"));
  } catch {
    return null;
  }
  if (rec.pass !== false || !rec.at) return null;
  const state = readLadder(hermesHome);
  if (state.lastDrillAt === rec.at) return null;
  const r = recordOutcome(state, { at: now.toISOString(), item: `fire drill ${rec.name ?? ""}`.trim(), pr: null, grade: "A", drillsOk: false });
  writeLadder(hermesHome, { ...r.state, lastDrillAt: rec.at });
  return r.note;
}

/**
 * The doctor's whole Level 1 step in one tested function: act on a failed drill (once), ask for plan tasks, write the Health file. Returns the plain
 * lines for the log and the notes to send as app alerts.
 */
export async function runLadderStep(opts: { hermesHome: string; logDir: string; repoRoot: string; queue: ReadonlyArray<{ roadmap_item: string; title: string }>; now: Date }): Promise<{ lines: string[]; alerts: string[] }> {
  const lines: string[] = [];
  const alerts: string[] = [];
  const drillNote = checkDrill(opts.hermesHome, opts.now);
  if (drillNote) {
    lines.push(drillNote);
    alerts.push(drillNote);
  }
  const ladder = readLadder(opts.hermesHome);
  for (const plan of await ensurePlanTasks(ladder.level, opts.queue)) lines.push(`Trust ladder: asked a worker to write the plan for ${plan.replace(/^plan-/, "")} (Rick plans, Claude Code builds).`);
  writeLadderFile(opts.logDir, ladder, plansReady(opts.repoRoot, opts.queue), opts.now);
  return { lines, alerts };
}
