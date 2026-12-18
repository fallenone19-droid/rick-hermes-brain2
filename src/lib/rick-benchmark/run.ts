/**
 * The benchmark runner (Michael, 2026-12-18): each task goes through the SAME build path a chat build uses (Aider + the cloud model
 * in the box, test repair turns, acceptance repair turns), then the HIDDEN check judges the result. Nothing here changes how a build
 * works; it only asks for 30 builds and writes down what really came out.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { runAcceptance } from "../rick-job-builder/acceptance";
import { runBuildTurnWithRepair, type BuildTurnResult } from "../rick-job-builder/builder";
import { runOracle, type OracleResult } from "./oracles";
import type { BenchmarkTask } from "./types";

export type TaskRecord = {
  id: string;
  group: BenchmarkTask["group"];
  startedAt: string;
  seconds: number;
  /** Did the build itself finish (the model ran, files were written)? */
  built: boolean;
  refusal: string | null;
  filesChanged: number;
  repairTurns: number;
  /** The builder's own test run after the last turn: true/false, or null when it had no tests. */
  ownTestsPassed: boolean | null;
  /** The builder's own answer check (acceptance.json) after the last turn. */
  ownAcceptance: string | null;
  /** The hidden check. `skipped` = could not be judged (reported separately, never counted as a pass). */
  hiddenPassed: boolean;
  hiddenSkipped: boolean;
  hiddenDetail: string;
};

export function gitInitRepo(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "README.md"), "# benchmark task\n");
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=rick@localhost", "-c", "user.name=Rick Benchmark", ...a], { cwd: dir, stdio: "ignore" });
  g("init", "--quiet");
  g("add", "README.md");
  g("commit", "--quiet", "-m", "Task created");
}

export async function runOneTask(
  task: BenchmarkTask,
  o: { rootDir: string; apiKey?: string },
  deps: { build?: typeof runBuildTurnWithRepair; judge?: typeof runOracle } = {},
): Promise<TaskRecord> {
  const t0 = Date.now();
  const repoPath = path.join(o.rootDir, task.id);
  fs.rmSync(repoPath, { recursive: true, force: true });
  gitInitRepo(repoPath);
  const build = deps.build ?? runBuildTurnWithRepair;
  const judge = deps.judge ?? runOracle;
  let result: BuildTurnResult;
  try {
    result = await build({ repoPath, jobsRepoRoot: o.rootDir, instruction: task.prompt, apiKey: o.apiKey }, undefined, runAcceptance);
  } catch (e) {
    result = { ok: false, refusalReason: "error" as never, detail: e instanceof Error ? e.message : String(e) };
  }
  // Judged even when the build reported a problem: files may exist, and "built" is reported separately from "right".
  const verdict: OracleResult = await judge(task, repoPath);
  const seconds = Math.round((Date.now() - t0) / 1000);
  return {
    id: task.id,
    group: task.group,
    startedAt: new Date(t0).toISOString(),
    seconds,
    built: result.ok,
    refusal: result.ok ? null : `${result.refusalReason}: ${result.detail}`.slice(0, 300),
    filesChanged: result.ok ? result.filesChanged.length : 0,
    repairTurns: result.ok ? (result.repairTurns ?? 0) : 0,
    ownTestsPassed: result.ok ? result.testsPassed : null,
    ownAcceptance: result.ok ? (result.acceptance?.status ?? null) : null,
    hiddenPassed: verdict.passed && !verdict.skipped,
    hiddenSkipped: Boolean(verdict.skipped),
    hiddenDetail: verdict.detail,
  };
}

export type GroupSummary = { group: string; tasks: number; passed: number; skipped: number; built: number; passRate: number | null };

/** Pass rate = passed / judged (skipped ones are not judged and are reported on their own). */
export function summarize(records: TaskRecord[]): { groups: GroupSummary[]; total: GroupSummary; selfCheckFooled: number } {
  const one = (group: string, rs: TaskRecord[]): GroupSummary => {
    const skipped = rs.filter((r) => r.hiddenSkipped).length;
    const judged = rs.length - skipped;
    const passed = rs.filter((r) => r.hiddenPassed).length;
    return { group, tasks: rs.length, passed, skipped, built: rs.filter((r) => r.built).length, passRate: judged ? passed / judged : null };
  };
  const names = [...new Set(records.map((r) => r.group))];
  // The builder said its own checks were fine (tests passed or answer check passed) but the hidden check failed: how often "it looks done" was wrong.
  const selfCheckFooled = records.filter((r) => !r.hiddenSkipped && !r.hiddenPassed && r.built && (r.ownTestsPassed === true || r.ownAcceptance === "passed")).length;
  return { groups: names.map((n) => one(n, records.filter((r) => r.group === n))), total: one("all", records), selfCheckFooled };
}

export function renderReport(records: TaskRecord[], meta: { model: string; startedAt: string }): string {
  const s = summarize(records);
  const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
  const lines = [
    `# Rick build benchmark (${meta.startedAt.slice(0, 10)})`,
    "",
    `Model: ${meta.model}. Each task was built through the real chat-build path, then judged by a hidden check the model never saw.`,
    "",
    "| Group | Tasks | Passed hidden check | Pass rate | Not judged | Build finished |",
    "|---|---|---|---|---|---|",
    ...[...s.groups, s.total].map((g) => `| ${g.group} | ${g.tasks} | ${g.passed} | ${pct(g.passRate)} | ${g.skipped} | ${g.built} |`),
    "",
    `Builds where Rick's own checks said fine but the hidden check failed: ${s.selfCheckFooled}.`,
    "",
    "| Task | Result | Repairs | Seconds | Why it failed |",
    "|---|---|---|---|---|",
    ...records.map((r) => `| ${r.id} | ${r.hiddenSkipped ? "not judged" : r.hiddenPassed ? "PASS" : "FAIL"} | ${r.repairTurns} | ${r.seconds} | ${r.hiddenPassed ? "" : (r.refusal ?? r.hiddenDetail).replace(/\|/g, "/").slice(0, 160)} |`),
    "",
  ];
  return lines.join("\n");
}
