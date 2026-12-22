/**
 * One local job, start to finish (pilot step 3a). The agent only edits files in its own copy; THIS code applies its patch to a real branch, runs the
 * pre-check, and is the only thing that commits, pushes and opens the pull request. The agent never holds a key and never touches the real repo.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkForbidden, type CheckResult } from "../rick-precheck/checks";
import { runPrecheck, type PrecheckReport, type TestRunner } from "../rick-precheck/run";
import type { AgentRunner } from "./agent";
import { readLocalWorkerConfig, type LocalWorkerConfig } from "./config";
import { modelServerReady, type Ready } from "./model-ready";
import { canStart, consecutiveFailures, msUntilPause, windowState } from "./guards";
import { appendEscalation, appendJobLog, closeOrphanRuns, readEscalations, readJobLog, releaseLock, runningNow, takeLock, writeJobLog, writeResult } from "./joblog";
import type { RoundLog } from "./joblog";
import { buildAgentTask, buildFixTask } from "./prompt";
import { boxedTestRunner, bwrapAvailable } from "./sandbox";
import { agentPatch, applyPatch, commitAll, exportRepo, makeWorktree, removeWorktree, resetWorktree } from "./workspace";

export type JobTask = { task_id: string; roadmap_item: string; title: string };
/** Lands the job's work. Since 2026-12-22 that is a merge into main (prNumber null, sha set); older publishers opened a pull request. */
export type Publisher = (p: { worktree: string; branch: string; title: string; body: string }) => Promise<{ prNumber: number | null; url: string; sha?: string }>;
/** WAITING: the model server was not answering (training or a server test has the 3090, or it is down). Not a failure, not counted as a launch. */
export type JobStatus = "PR_OPENED" | "FAILED" | "REFUSED" | "ESCALATED" | "PAUSED";
export type RunStatus = JobStatus | "WAITING";
export type JobResult = {
  ok: boolean;
  status: RunStatus;
  reason: string;
  jobId: string | null;
  taskId: string;
  prNumber: number | null;
  branch: string | null;
  url: string | null;
  rounds: number;
  agentCalls: number;
  minutes: number;
  precheck: { status: string; counts: Record<string, number> } | null;
  escalated: boolean;
  resultFile: string | null;
  /** The job's log (agent output, patch, check results per round), in the Hermes folder. */
  logFile?: string | null;
};

export type RunDeps = {
  /** The real repo checkout (the branch is made from baseRef in a worktree of it). */
  repo: string;
  hermesHome: string;
  agent: AgentRunner;
  publish: Publisher;
  /** The agent's venv; only needed for the sandbox, which the injected agent may ignore. */
  venvDir?: string;
  baseRef?: string;
  /** Where job folders go. Must be outside /tmp, /home-hidden places and the repo: default ~/.rick-local-work. */
  workRoot?: string;
  config?: LocalWorkerConfig;
  now?: () => Date;
  precheck?: (o: Parameters<typeof runPrecheck>[0]) => PrecheckReport;
  /** How the pre-check runs the agent's tests. Default: inside a box. Only tests pass anything else. */
  testRunner?: TestRunner;
  /** Whether a box can be made. Default: is bubblewrap installed. */
  boxAvailable?: () => boolean;
  newId?: () => string;
  /** Whether the model server answers. Default: ask it. Only tests pass anything else. */
  modelCheck?: () => Promise<Ready>;
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "task";

/** The PR text is built from the real difference only. The agent's own words are never used: in the first live trial it wrote "Updated f to return 2" when it had not. */
export function buildPrBody(o: { task: JobTask; files: Array<{ status: string; path: string }>; stats: Record<string, { added: number; removed: number }>; agentLabel: string; checks: string }): string {
  const reason = (f: { status: string; path: string }) => {
    const s = o.stats[f.path] ?? { added: 0, removed: 0 };
    const kind = /\.test\.(ts|tsx|mts|js|mjs|cjs)$/.test(f.path) ? "test" : "file";
    return f.status === "A" ? `new ${kind} (+${s.added})` : f.status === "D" ? `${kind} deleted (-${s.removed})` : `${kind} edited (+${s.added} -${s.removed})`;
  };
  return [
    "## Files in this PR",
    "| Path | Why it is part of the task |",
    "|---|---|",
    ...o.files.map((f) => `| \`${f.path}\` | ${reason(f)} |`),
    "",
    "## Why",
    `Roadmap item ${o.task.roadmap_item}: ${o.task.title.replace(/\s+/g, " ").slice(0, 300)}`,
    "",
    "## What changes",
    `Built by a local worker (${o.agentLabel}), not by a person. This text is made from the real difference, not from the agent's own account of it; the local pre-check ran before this pull request was opened.`,
    "",
    "## Pre-flight",
    o.checks,
    "",
  ].join("\n");
}

function failureLines(report: PrecheckReport): string[] {
  const out: string[] = [];
  for (const c of report.checks) if (c.status === "FAIL") out.push(`${c.name}: ${c.reason}${c.details?.length ? ` (${c.details.slice(0, 4).join("; ")})` : ""}`);
  return out;
}

const checksSummary = (r: PrecheckReport) => `Local pre-check: ${r.status} (${r.counts.PASS} pass, ${r.counts.FAIL} fail, ${r.counts.WARN} warn, ${r.counts.SKIP} skipped).`;

export async function runLocalJob(task: JobTask, deps: RunDeps): Promise<JobResult> {
  const cfg = deps.config ?? readLocalWorkerConfig(deps.hermesHome);
  const now = deps.now ?? (() => new Date());
  const t0 = now();
  const base = deps.baseRef ?? "origin/main";
  const result = (status: RunStatus, reason: string, extra: Partial<JobResult> = {}): JobResult => ({
    ok: status === "PR_OPENED", status, reason, jobId: null, taskId: task.task_id, prNumber: null, branch: null, url: null, rounds: 0, agentCalls: 0,
    minutes: Math.round((now().getTime() - t0.getTime()) / 600) / 100, precheck: null, escalated: false, resultFile: null, ...extra,
  });

  try { closeOrphanRuns(deps.hermesHome, now()); } catch { /* best effort */ }
  const rows = readJobLog(deps.hermesHome);
  const d = canStart({ cfg, hermesHome: deps.hermesHome, now: now(), rows, task, runningNow: runningNow(deps.hermesHome) });
  if (!d.ok) {
    if (d.reason === "ESCALATE") {
      const n = consecutiveFailures(rows, task.task_id);
      // one hand-off per task: asking again must not fill the list with copies
      if (!readEscalations(deps.hermesHome).some((e) => e.taskId === task.task_id)) appendEscalation(deps.hermesHome, { taskId: task.task_id, roadmapItem: task.roadmap_item, title: task.title.slice(0, 200), at: now().toISOString(), failures: n, lastReason: `${n} local failures in a row`, handedTo: "claude-code" });
      return result("ESCALATED", `${n} local failures in a row: handed to Claude Code, no more local tries`, { escalated: true });
    }
    return result("REFUSED", d.reason);
  }

  // the agent's tests are code the agent wrote: with no box to run them in, nothing runs
  if (!deps.testRunner && !(deps.boxAvailable ?? bwrapAvailable)()) return result("REFUSED", "NO_BOX: bubblewrap is not installed, so the agent's code could not be run safely");
  const modelCheck = deps.modelCheck ?? (() => modelServerReady(cfg));
  const ready = await modelCheck();
  if (!ready.ok) return result("WAITING", ready.reason); // nothing started: no lock, no job row, not counted
  const toolRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const nmDir = [path.join(deps.repo, "node_modules"), path.join(toolRoot, "node_modules")].find((p) => fs.existsSync(p));
  const realNm = nmDir ? fs.realpathSync(nmDir) : null;
  const tsx = realNm ? path.join(realNm, "tsx", "dist", "cli.mjs") : path.join(deps.repo, "node_modules", "tsx", "dist", "cli.mjs");
  const testRunner = deps.testRunner ?? boxedTestRunner({ roBinds: realNm ? [realNm] : [] });
  const jobId = (deps.newId ?? (() => Math.random().toString(16).slice(2, 10)))();
  const workRoot = deps.workRoot ?? path.join(os.homedir(), ".rick-local-work");
  const jobDir = path.join(workRoot, jobId);
  const agentDir = path.join(jobDir, "agent");
  const homeDir = path.join(jobDir, "home");
  const worktree = path.join(jobDir, "repo");
  const branch = `local/${slug(task.roadmap_item)}-${jobId.slice(0, 6)}`;
  let rounds = 0;
  let calls = 0;
  let report: PrecheckReport | null = null;
  const roundLogs: RoundLog[] = [];
  const finish = (status: RunStatus, reason: string, extra: Partial<JobResult> = {}): JobResult => {
    let escalated = false;
    if (status === "FAILED") {
      appendJobLog(deps.hermesHome, { jobId, taskId: task.task_id, startedAt: t0.toISOString(), at: now().toISOString(), status });
      const n = consecutiveFailures(readJobLog(deps.hermesHome), task.task_id);
      if (cfg.escalateAfter > 0 && n >= cfg.escalateAfter) {
        escalated = true;
        if (!readEscalations(deps.hermesHome).some((e) => e.taskId === task.task_id)) appendEscalation(deps.hermesHome, { taskId: task.task_id, roadmapItem: task.roadmap_item, title: task.title.slice(0, 200), at: now().toISOString(), failures: n, lastReason: reason.slice(0, 200), handedTo: "claude-code" });
      }
    } else {
      appendJobLog(deps.hermesHome, { jobId, taskId: task.task_id, startedAt: t0.toISOString(), at: now().toISOString(), status });
    }
    const r = result(status, reason, { jobId, branch, rounds, agentCalls: calls, precheck: report ? { status: report.status, counts: report.counts } : null, escalated, ...extra });
    try {
      r.logFile = writeJobLog(deps.hermesHome, { jobId, taskId: task.task_id, status, reason, rounds: roundLogs });
    } catch { /* a log that cannot be written must not change the job's outcome */ }
    r.resultFile = writeResult(deps.hermesHome, jobId, r);
    return r;
  };

  /** An agent run that ended badly because the model server went away is a wait, not a failure; anything else stays a failure. */
  const failOrWait = async (reason: string): Promise<JobResult> => {
    const r = await modelCheck();
    return r.ok ? finish("FAILED", reason) : finish("WAITING", `${r.reason}; not counted as a failure (${reason})`);
  };

  if (!takeLock(deps.hermesHome, jobId)) return result("REFUSED", "ALREADY_RUNNING");
  appendJobLog(deps.hermesHome, { jobId, taskId: task.task_id, startedAt: t0.toISOString(), status: "RUNNING" });
  try {
    fs.mkdirSync(homeDir, { recursive: true });
    const { baseSha } = exportRepo(deps.repo, base, agentDir);
    makeWorktree(deps.repo, branch, worktree, base);
    const deadline = t0.getTime() + cfg.maxMinutes * 60_000;
    let prompt = buildAgentTask({ title: task.title, roadmapItem: task.roadmap_item, maxAddedLines: cfg.maxAddedLines });

    for (;;) {
      const msLeft = Math.min(deadline - now().getTime(), msUntilPause(now(), cfg.timezone));
      if (windowState(now(), cfg.timezone) === "closed" || msUntilPause(now(), cfg.timezone) <= 0) return finish("PAUSED", "the data factory has the GPU from 22:00: stopped, not counted as a failure");
      if (msLeft <= 0) return finish("FAILED", "over the time limit");
      const run = await deps.agent({ workdir: agentDir, homeDir, task: prompt, timeoutMs: msLeft });
      calls += run.apiCalls ?? 0;
      const roundLog: RoundLog = { round: roundLogs.length + 1, agentSeconds: run.seconds, agentExit: run.exitCode, timedOut: run.timedOut, agentOutput: run.output ?? run.tail, files: [], addedLines: 0, patch: "", precheck: null };
      roundLogs.push(roundLog);
      if (run.timedOut) {
        const r = await modelCheck();
        if (!r.ok) return finish("WAITING", `${r.reason}; not counted as a failure (the agent ran out of time)`);
      }
      if (run.timedOut) return msUntilPause(now(), cfg.timezone) <= 0 ? finish("PAUSED", "the data factory has the GPU from 22:00: stopped, not counted as a failure") : finish("FAILED", `the agent was stopped at the time limit (${cfg.maxMinutes} minutes)`);
      const p = agentPatch(agentDir, baseSha);
      const changed = p.files;
      roundLog.files = changed.map((f) => ({ path: f.path, status: f.status }));
      roundLog.addedLines = p.addedLines;
      roundLog.patch = p.patch;
      if (!changed.length) {
        // an agent that stops without changing anything gets the same fix rounds as a failing pre-check
        rounds += 1;
        if (rounds > cfg.fixRounds) return failOrWait(`the agent changed no file, ${cfg.fixRounds + 1} tries`);
        prompt = buildFixTask({ title: task.title, failures: ["no file was changed: the task needs a change and a test, and you stopped without making one"] });
        continue;
      }
      const forbidden: CheckResult = checkForbidden(changed.map((f) => f.path), "local", task.roadmap_item);
      if (forbidden.status === "FAIL") return finish("FAILED", `the agent touched files a local worker may never change: ${(forbidden.details ?? []).slice(0, 3).join("; ")}`);
      if (p.addedLines > cfg.maxAddedLines) return finish("FAILED", `${p.addedLines} added lines is over the cap of ${cfg.maxAddedLines}`);
      // a test-first fix needs BOTH a test and a change to the code under test. The pre-check cannot know what the task meant: in the live trial one run opened a pull request with only a new test that passed without any change to the code.
      if (/test-first/i.test(`${task.roadmap_item} ${task.title}`)) {
        const isTest = (f: { path: string }) => /\.test\.[a-z]+$/i.test(f.path);
        const live = changed.filter((f) => f.status !== "D");
        const missing = [!live.some(isTest) ? "a new or changed test" : "", !live.some((f) => !isTest(f) && !/\.md$/i.test(f.path)) ? "a change to the code the test is about" : ""].filter(Boolean);
        if (missing.length) {
          rounds += 1;
          if (rounds > cfg.fixRounds) return finish("FAILED", `a test-first fix needs both a test and a code change; still missing ${missing.join(" and ")} after ${cfg.fixRounds} fix rounds`);
          prompt = buildFixTask({ title: task.title, failures: [`this is a test-first fix: it needs both a test and a change to the code, but it has no ${missing.join(" and no ")}`] });
          continue;
        }
      }

      resetWorktree(worktree, base);
      const ap = applyPatch(worktree, p.patch);
      if (!ap.ok) return finish("FAILED", `the agent's patch does not apply to ${base}: ${ap.error}`);
      // commit first: the pre-check reads the difference between base and HEAD
      commitAll(worktree, `${task.roadmap_item}: ${task.title.replace(/\s+/g, " ").slice(0, 70)}`);
      const checks = deps.precheck ? deps.precheck : runPrecheck;
      const body = buildPrBody({ task, files: changed, stats: p.stats, agentLabel: `${cfg.agent}, ${cfg.model}`, checks: "Local pre-check pending." });
      report = checks({ repo: worktree, base, lane: "local", item: task.roadmap_item, body, tsx, testRunner });
      roundLog.precheck = { status: report.status, failures: report.checks.filter((c) => c.status === "FAIL").map((c) => `${c.name}: ${c.reason}${c.details?.length ? `\n${c.details.join("\n")}` : ""}`) };
      const finalBody = buildPrBody({ task, files: changed, stats: p.stats, agentLabel: `${cfg.agent}, ${cfg.model}`, checks: checksSummary(report) });
      if (report.status === "PASS") {
        const pub = await deps.publish({ worktree, branch, title: `${task.roadmap_item}: ${task.title.replace(/\s+/g, " ").slice(0, 90)}`, body: finalBody });
        return finish("PR_OPENED", pub.prNumber ? `opened pull request ${pub.prNumber}` : `landed on main (${pub.url.slice(0, 160)})`, { prNumber: pub.prNumber ?? undefined, url: pub.url });
      }
      rounds += 1;
      if (rounds > cfg.fixRounds) return finish("FAILED", `the pre-check still fails after ${cfg.fixRounds} fix round${cfg.fixRounds === 1 ? "" : "s"}: ${failureLines(report).join(" | ").slice(0, 300)}`);
      prompt = buildFixTask({ title: task.title, failures: failureLines(report) });
      // the agent's copy keeps the change it made; the worktree is rebuilt from the full patch next round
    }
  } catch (e) {
    return finish("FAILED", `job error: ${(e instanceof Error ? e.message : String(e)).slice(0, 240)}`);
  } finally {
    try { removeWorktree(deps.repo, worktree); } catch { /* best effort */ }
    fs.rmSync(agentDir, { recursive: true, force: true });
    releaseLock(deps.hermesHome);
  }
}
