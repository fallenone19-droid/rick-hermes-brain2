/**
 * PC-side loop doctor. One pass. Scheduled every 5 minutes.
 * Prints plain-English lines only. Never prints keys.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gatesNeedingRefresh, planDoctorPass, prNumberFromUrl, publishGiveUp, roadmapItemAlreadyLanded, type DoctorJob, type GateRow } from "../src/lib/rick-loop-doctor/decide";
import { createCursorApiTransport } from "../src/lib/rick-worker-orchestrator/adapters/cursor-cloud-worker-adapter";
import { closeJobsForLandedGates } from "../src/lib/rick-worker-orchestrator/landed-job-close";
import { ingestWorkerObservation } from "../src/lib/rick-worker-orchestrator/result-ingest";
import { ensureDefaultAdapters, tickWorkerOrchestratorScheduler } from "../src/lib/rick-worker-orchestrator/scheduler";
import { handoffDuplicateRepairAction } from "../src/lib/rick-freeze/handoff-repair";
import { gatesWaitingOnMichael, goalsToQueue, landsJournal, repairTaskFor, statusBanner, SUPERSEDED_PHONE_ITEMS } from "../src/lib/rick-freeze/queue";
import { cursorAttemptPlan } from "../src/lib/rick-freeze/sentinel";
import { createRoadmapTask, loadTaskLedger, markSuperseded, refreshDependencyStates, transitionTask } from "../src/lib/rick-worker-orchestrator/task-state";
import { listWorkerJobs } from "../src/lib/rick-worker-orchestrator/worker-job-store";
import { inPhoneQuietHours, publishNtfy } from "./ntfy-push.mjs";

const repo = process.env.RICK_LOOP_DOCTOR_REPO || "/home/omni/rick-dev";
const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const logDir = path.join(hermes, "rick-loop-doctor");
const statePath = path.join(logDir, "state.json");
const logPath = path.join(logDir, "LOG.txt");

type DoctorState = {
  lastProgressAt: string | null;
  idleAlertOpen: boolean;
  retries: Record<string, number>;
  skipAlerted: Record<string, boolean>;
  healSent: Record<string, boolean>;
  refreshAlerted: Record<string, boolean>;
  gatePublishFailures: Record<string, number>;
  handoffRepairAlerted: Record<string, boolean>;
};

function loadState(): DoctorState {
  try {
    const parsed = JSON.parse(readFileSync(statePath, "utf8"));
    return {
      lastProgressAt: parsed.lastProgressAt || null,
      idleAlertOpen: Boolean(parsed.idleAlertOpen),
      retries: parsed.retries || {},
      skipAlerted: parsed.skipAlerted || {},
      healSent: parsed.healSent || {},
      refreshAlerted: parsed.refreshAlerted || {},
      gatePublishFailures: parsed.gatePublishFailures || {},
      handoffRepairAlerted: parsed.handoffRepairAlerted || {},
    };
  } catch {
    return { lastProgressAt: null, idleAlertOpen: false, retries: {}, skipAlerted: {}, healSent: {}, refreshAlerted: {}, gatePublishFailures: {}, handoffRepairAlerted: {} };
  }
}

function saveState(state: DoctorState) {
  mkdirSync(logDir, { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2));
}

function say(line: string) {
  const stamped = `${new Date().toISOString()} ${line}`;
  mkdirSync(logDir, { recursive: true });
  appendFileSync(logPath, stamped + "\n");
  console.log(stamped);
}

function envFile(): Record<string, string> {
  const out: Record<string, string> = {};
  const file = path.join(hermes, ".env");
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    out[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  if (out.CURSOR_API_KEY && !process.env.CURSOR_API_KEY) process.env.CURSOR_API_KEY = out.CURSOR_API_KEY;
  return out;
}

function gates(): Array<Record<string, unknown>> {
  const dir = process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermes, "rick-discord-human-gates");
  if (!existsSync(dir)) return [];
  const rows = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      rows.push(JSON.parse(readFileSync(path.join(dir, name), "utf8").replace(/^\uFEFF/, "")));
    } catch {
      /* skip */
    }
  }
  return rows;
}

function prGated(pr: number, rows: Array<Record<string, unknown>>): boolean {
  return rows.some((g) => Number(g.pr_number) === pr && ["PENDING", "APPROVED", "CONSUMED"].includes(String(g.status)));
}

async function phone(env: Record<string, string>, title: string, message: string, priority: string) {
  if (priority !== "urgent" && inPhoneQuietHours(new Date(), "America/New_York")) return;
  const result = await publishNtfy({ title, message, priority, actions: [], actionsHeader: "" }, env);
  say(result.ok ? `Phone ${priority}: ${message}` : `Phone not sent (${result.reason}).`);
}

function copyMissingTools(): { key: string; line: string } | null {
  const names = ["set-youtube-key.ps1", "set-etsy-key.ps1", "rick-close-landed-jobs.mts", "rick-loop-doctor.ps1", "rick-loop-doctor.mts"];
  const destDir = path.join(hermes, "scripts");
  mkdirSync(destDir, { recursive: true });
  const copied: string[] = [];
  for (const name of names) {
    const src = path.join(repo, "scripts", name);
    const dest = path.join(destDir, name);
    if (!existsSync(src) || existsSync(dest)) continue;
    copyFileSync(src, dest);
    copied.push(name);
  }
  if (!copied.length) return null;
  return { key: "tools:" + copied.join(","), line: `Installed missing tools: ${copied.join(", ")}.` };
}

function toWindowsPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const mnt = normalized.match(/^\/mnt\/([a-z])\/(.*)$/i);
  if (!mnt) return filePath;
  return `${mnt[1].toUpperCase()}:\\${mnt[2].replace(/\//g, "\\")}`;
}

function installBackupSchedule(already: Record<string, boolean>): { key: string; line: string } | null {
  const schedule = path.join(hermes, "rick-nightly-backup", "SCHEDULE.json");
  if (existsSync(schedule)) return null;
  const dest = path.join(hermes, "scripts", "rick-nightly-backup.ps1");
  const src = path.join(repo, "scripts", "rick-nightly-backup.ps1");
  if (!existsSync(dest) && existsSync(src)) {
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
  if (!existsSync(dest)) return null;
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", toWindowsPath(dest), "-InstallSchedule"], {
      encoding: "utf8",
      timeout: 60_000,
    });
  } catch {
    if (already["backup-schedule-failed"]) return null;
    return { key: "backup-schedule-failed", line: "Could not install the nightly backup schedule." };
  }
  if (!existsSync(schedule)) {
    if (already["backup-schedule-failed"]) return null;
    return { key: "backup-schedule-failed", line: "Could not install the nightly backup schedule." };
  }
  return { key: "backup-schedule", line: "Installed the nightly backup schedule for 02:30." };
}

function backfillLands(_rows: Array<Record<string, unknown>>): { key: string; line: string } | null {
  const lands = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/09 History/Lands.md";
  let log = "";
  try {
    log = execFileSync("git", ["log", "origin/main", "--first-parent", "--pretty=format:%cI%x09%H%x09%s"], { cwd: repo, encoding: "utf8" });
  } catch {
    return null;
  }
  const commits = log.split("\n").filter(Boolean).map((line) => {
    const [committedAt, sha, subject] = line.split("\t");
    return { committedAt, sha, subject };
  });
  const next = landsJournal(commits);
  const prev = existsSync(lands) ? readFileSync(lands, "utf8") : "";
  if (prev === next) return null;
  writeFileSync(lands, next);
  return { key: "lands:rebuild", line: "Rebuilt Lands.md in date order from origin/main." };
}

function windowsPidAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    const out = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-Command", `if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { 'YES' } else { 'NO' }`],
      { encoding: "utf8", timeout: 20_000 },
    );
    return out.includes("YES");
  } catch {
    return false;
  }
}

function clearStaleLock(): { key: string; line: string } | null {
  const dir = path.join(hermes, "rick-post-approve-auto-sync");
  const candidates = ["LOCK.json", "RUNNING.json"].map((name) => path.join(dir, name));
  let cleared = false;
  for (const lock of candidates) {
    if (!existsSync(lock)) continue;
    try {
      const parsed = JSON.parse(readFileSync(lock, "utf8").replace(/^\uFEFF/, ""));
      const started = Date.parse(parsed.started || "");
      const pid = Number(parsed.pid);
      const young = Number.isFinite(started) && Date.now() - started < 30 * 60 * 1000;
      if (young && (!Number.isFinite(pid) || windowsPidAlive(pid))) continue;
    } catch {
      /* unreadable lock is stale */
    }
    unlinkSync(lock);
    cleared = true;
  }
  if (!cleared) return null;
  return { key: `stale-lock:${Date.now()}`, line: "Cleared a stale post-land lock." };
}

async function stopAgent(agentId: string, runId: string | null): Promise<boolean> {
  const transport = createCursorApiTransport();
  const paths = [
    runId ? `/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}/cancel` : "",
    `/agents/${encodeURIComponent(agentId)}/stop`,
  ].filter(Boolean);
  for (const p of paths) {
    const res = await transport.request({ method: "POST", path: p });
    if (res.status >= 200 && res.status < 300) return true;
  }
  return false;
}

function runJsonPr(json: Record<string, unknown>): { status: string; prNumber: number | null; branch: string } {
  const branches = (json.git as { branches?: Array<{ prUrl?: string; branch?: string }> } | undefined)?.branches || [];
  const first = branches[0];
  return {
    status: String(json.status || "UNKNOWN"),
    prNumber: prNumberFromUrl(first?.prUrl),
    branch: String(first?.branch || ""),
  };
}

function closePullRequest(pr: number, reason: string) {
  execFileSync(
    "/home/omni/.local/bin/origin",
    ["pr", "close", String(pr), "--comment", `Closed after two failed gate publishes: ${reason.slice(0, 240)}`],
    { cwd: repo, encoding: "utf8" },
  );
}

async function giveUpOnPublish(opts: {
  action: { kind: string; jobId?: string; taskId: string; roadmapItem: string; prNumber: number };
  reason: string;
  jobs: Array<{ worker_job_id: string; worker_agent_id?: string | null; provider_run_id?: string | null }>;
  state: DoctorState;
  env: Record<string, string>;
}) {
  const key = String(opts.action.prNumber);
  opts.state.gatePublishFailures[key] = (opts.state.gatePublishFailures[key] || 0) + 1;
  if (!publishGiveUp(opts.state.gatePublishFailures[key])) return;
  try {
    closePullRequest(opts.action.prNumber, opts.reason);
  } catch {
    say(`Could not close pull request ${opts.action.prNumber}.`);
  }
  if (opts.action.kind === "publish_gate" && opts.action.jobId) {
    const job = opts.jobs.find((item) => item.worker_job_id === opts.action.jobId);
    await ingestWorkerObservation({
      worker_job_id: opts.action.jobId,
      observe: {
        ok: true,
        worker_agent_id: job?.worker_agent_id || null,
        provider_run_id: job?.provider_run_id || null,
        provider_status: "FINISHED",
        terminal: true,
        succeeded: false,
        error_type: opts.reason.slice(0, 80),
        error_message: opts.reason.slice(0, 240),
        metadata: { source: "loop_doctor", pr_number: opts.action.prNumber },
      },
    });
  }
  const tries = opts.state.retries[opts.action.taskId] || 0;
  opts.state.gatePublishFailures[key] = 0;
  if (tries >= 1) {
    try {
      await transitionTask(opts.action.taskId, "ESCALATED", { last_error: opts.reason.slice(0, 240), active_worker_job_id: null });
    } catch {
      /* already escalated */
    }
    if (!opts.state.skipAlerted[opts.action.taskId]) {
      opts.state.skipAlerted[opts.action.taskId] = true;
      await phone(opts.env, "Rick alert", `Rick alert: ${opts.action.roadmapItem} failed twice (${opts.reason.slice(0, 80)}) and will not be tried again.`, "urgent");
    }
    say(`${opts.action.roadmapItem} failed twice and was escalated.`);
    return;
  }
  opts.state.retries[opts.action.taskId] = tries + 1;
  try {
    await transitionTask(opts.action.taskId, "FAILED_RETRYABLE", { last_error: opts.reason.slice(0, 240), active_worker_job_id: null });
  } catch {
    /* illegal transition; the closed pull request still frees the slot */
  }
  say(`${opts.action.roadmapItem} failed once. The next try starts a fresh worker from origin/main.`);
}

function git(args: string[], cwd = repo): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "root",
      GIT_AUTHOR_EMAIL: "root@michaelpc.localdomain",
      GIT_COMMITTER_NAME: "root",
      GIT_COMMITTER_EMAIL: "root@michaelpc.localdomain",
      GIT_AUTHOR_EMAIL: "root@michaelpc.localdomain",
      GIT_EDITOR: "true",
    },
  });
}

function clearStaleHandoffOnBranch(branch: string, markdown: string): boolean {
  const wt = `/tmp/rick-handoff-repair-${branch.replace(/[^a-z0-9]+/gi, "-")}`;
  git(["fetch", "origin", branch]);
  if (existsSync(wt)) git(["worktree", "remove", "--force", wt]);
  git(["worktree", "add", "--detach", wt, `origin/${branch}`]);
  try {
    const file = path.join(wt, "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md");
    if (!existsSync(file) || readFileSync(file, "utf8") !== markdown) return false;
    const cleared = handoffDuplicateRepairAction({ failures: 2, markdown });
    if (cleared.action !== "CLEAR") return false;
    writeFileSync(file, cleared.markdown);
    git(["add", "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md"], wt);
    git(["commit", "-m", "Mark the stale handoff block superseded so the gate can publish."], wt);
    git(["push", "--force-with-lease", "origin", `HEAD:${branch}`], wt);
    return true;
  } finally {
    git(["worktree", "remove", "--force", wt]);
  }
}

function preparePr(pr: number, branch: string): { head: string; base: string } {
  git(["fetch", "origin", branch, "main"]);
  const main = git(["rev-parse", "origin/main"]).trim();
  let head = git(["rev-parse", `origin/${branch}`]).trim();
  const mergeBase = git(["merge-base", "origin/main", `origin/${branch}`]).trim();
  try {
    git(["merge-base", "--is-ancestor", head, "origin/main"]);
    throw new Error("ALREADY_ON_MAIN");
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_ON_MAIN") throw error;
  }
  const viewBefore = execFileSync("/home/omni/.local/bin/origin", ["pr", "view", String(pr)], { cwd: repo, encoding: "utf8" });
  if (/\bmerged\b/i.test(viewBefore.split("\n")[1] || "")) throw new Error("ALREADY_MERGED");
  if (mergeBase !== main) {
    const wt = `/tmp/rick-doctor-rebase-${pr}`;
    git(["worktree", "add", "--detach", wt, `origin/${branch}`]);
    try {
      try {
        git(["rebase", "origin/main"], wt);
      } catch {
        const conflicts = git(["diff", "--name-only", "--diff-filter=U"], wt).split(/\n/).filter(Boolean);
        const handoffOnly = conflicts.length > 0 && conflicts.every((file) => file.endsWith("RICK_HANDOFF__CURRENT.md"));
        if (!handoffOnly) {
          git(["rebase", "--abort"], wt);
          throw new Error("REBASE_CONFLICT");
        }
        writeFileSync(
          path.join(wt, conflicts[0]),
          [
            "# Rick handoff",
            "",
            "CURRENT_STAGE: WAITING_HUMAN",
            `ROADMAP_ITEM: worker-pr-${pr}`,
            `PR: ${pr}`,
            "MERGE_AUTHORIZED: NO",
            "",
          ].join("\n"),
        );
        git(["add", conflicts[0]], wt);
        git(["-c", "core.editor=true", "rebase", "--continue"], wt);
      }
      head = git(["rev-parse", "HEAD"], wt).trim();
      if (head === main) throw new Error("ALREADY_ON_MAIN");
      git(["push", "--force-with-lease", "origin", `HEAD:${branch}`], wt);
    } finally {
      git(["worktree", "remove", "--force", wt]);
    }
  }
  const view = execFileSync("/home/omni/.local/bin/origin", ["pr", "view", String(pr)], { cwd: repo, encoding: "utf8" });
  if (/\bdraft\b/i.test(view)) {
    execFileSync("/home/omni/.local/bin/origin", ["pr", "ready", String(pr)], { cwd: repo, encoding: "utf8" });
  }
  return { head, base: main };
}

async function publishGate(opts: { pr: number; branch: string; roadmapItem: string }) {
  const prepared = preparePr(opts.pr, opts.branch);
  const wt = `/tmp/rick-doctor-pr-${opts.pr}`;
  git(["worktree", "add", "--detach", wt, prepared.head]);
  try {
    const { LiveDiscordHumanGateAdapter } = await import("../src/lib/rick-discord-human-gate/live-discord-adapter");
    const { resolveVerifiedApprovalsChannelBinding } = await import("../src/lib/rick-discord-human-gate/verified-channel");
    const { runCompleteToSupervisorPath } = await import("../src/lib/rick-discord-human-gate/workflow");
    const gateDir = process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermes, "rick-discord-human-gates");
    process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
    delete process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE;
    const adapter = new LiveDiscordHumanGateAdapter(resolveVerifiedApprovalsChannelBinding(), null);
    const result = await runCompleteToSupervisorPath({
      adapter,
      repoDir: wt,
      baseCommit: prepared.base,
      headCommit: prepared.head,
      outDir: `/tmp/rick-doctor-complete-${opts.pr}`,
      expectedRemoteHead: prepared.head,
      stageId: opts.roadmapItem,
      runId: `loop-doctor-${opts.pr}`,
      prNumber: opts.pr,
      branch: opts.branch,
      callerClaimedPrBaseRef: "main",
      scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
      roadmap_item: opts.roadmapItem,
      canonicalStageGoal: `Worker finished pull request ${opts.pr}. Publish the Discord gate.`,
      acceptanceCriteria: ["Scope is ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD"],
    });
    const gate = result.dispatch?.gate;
    say(`Published a Discord gate for pull request ${opts.pr}${gate?.gate_id ? ` (${gate.gate_id})` : ""}.`);
  } finally {
    git(["worktree", "remove", "--force", wt]);
  }
}

const PLAN = [
  { item: "income-experiment-basics", title: "Record experiment check dates: 14 days for listings and 7 days for videos. No publish and no spend.", priority: 36 },
  { item: "income-etsy-niche-samples", title: "Research 3 Etsy printable niches from live market data and draft listings for a later approval batch. Do not publish.", priority: 42 },
];

async function main() {
  const lockPath = path.join(logDir, "PASS.lock");
  mkdirSync(logDir, { recursive: true });
  if (existsSync(lockPath)) {
    const age = Date.now() - Number(readFileSync(lockPath, "utf8"));
    if (Number.isFinite(age) && age < 4 * 60 * 1000) {
      say("Another doctor pass is already running.");
      return;
    }
  }
  writeFileSync(lockPath, String(Date.now()));
  try {
    await doctorPass();
  } finally {
    if (existsSync(lockPath)) unlinkSync(lockPath);
  }
}

async function doctorPass() {
  const env = envFile();
  const state = loadState();
  const now = new Date();
  ensureDefaultAdapters();
  const closed = await closeJobsForLandedGates();
  if (closed.length) {
    say(`Closed ${closed.join(", ")} because the pull request already landed.`);
  }
  const rows = gates();
  let originMain = "";
  try {
    git(["fetch", "origin", "main"]);
    originMain = git(["rev-parse", "origin/main"]).trim();
  } catch {
    originMain = "";
  }
  const refresh = originMain ? gatesNeedingRefresh(rows as Array<Record<string, string>>, originMain) : [];
  const heals = [copyMissingTools(), installBackupSchedule(state.healSent), backfillLands(rows), clearStaleLock()].filter(Boolean) as Array<{ key: string; line: string }>;
  const freshHeals = heals.filter((h) => !state.healSent[h.key]);

  const transport = createCursorApiTransport();
  const rawRequest = transport.request.bind(transport);
  transport.request = async (req) => {
    let attempt = 0;
    for (;;) {
      try {
        const res = await rawRequest(req);
        const plan = cursorAttemptPlan(attempt, Number(res.status || 0));
        if (!plan.retry) return res;
        await new Promise((resolve) => setTimeout(resolve, plan.waitMs));
        attempt += 1;
      } catch (error) {
        const plan = cursorAttemptPlan(attempt, "TIMEOUT");
        if (!plan.retry) throw error;
        await new Promise((resolve) => setTimeout(resolve, plan.waitMs));
        attempt += 1;
      }
    }
  };
  const jobs = (await listWorkerJobs()).filter((j) => ["QUEUED", "LAUNCHING", "RUNNING"].includes(j.state));
  const views: DoctorJob[] = [];
  const runMeta = new Map<string, { branch: string }>();
  for (const job of jobs) {
    let status = "UNKNOWN";
    let prNumber: number | null = null;
    let branch = "";
    if (job.worker_agent_id && job.provider_run_id && env.CURSOR_API_KEY) {
      const res = await transport.request({
        method: "GET",
        path: `/agents/${encodeURIComponent(job.worker_agent_id)}/runs/${encodeURIComponent(job.provider_run_id)}`,
      });
      if (res.status === 200 && res.json && typeof res.json === "object") {
        const parsed = runJsonPr(res.json as Record<string, unknown>);
        status = parsed.status;
        prNumber = parsed.prNumber;
        branch = parsed.branch;
      }
    }
    runMeta.set(job.worker_job_id, { branch });
    views.push({
      id: job.worker_job_id,
      taskId: job.task_id,
      roadmapItem: job.roadmap_item,
      startedAt: job.started_at,
      doctorRetries: state.retries[job.task_id] || 0,
      runStatus: status,
      prNumber,
      prAlreadyGated: prNumber != null && prGated(prNumber, rows),
    });
  }

  const ledger = await loadTaskLedger();
  for (const task of ledger.tasks) {
    if ((SUPERSEDED_PHONE_ITEMS as readonly string[]).includes(task.roadmap_item) && task.state !== "DONE" && task.state !== "RUNNING") {
      await markSuperseded(task.task_id);
    }
  }
  const runnable = ledger.tasks.filter((t) => ["READY", "FAILED_RETRYABLE", "APPROVED_PENDING_RESUME"].includes(t.state)).length;
  const waiting = gatesWaitingOnMichael(rows).length;
  if (runnable < 3) {
    const goalsPath = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/01 Human/Goals.md";
    if (existsSync(goalsPath)) {
      const have = new Set(ledger.tasks.map((task) => task.roadmap_item));
      for (const goal of goalsToQueue({ readyCount: runnable, existingItems: have, goalsMarkdown: readFileSync(goalsPath, "utf8") })) {
        await createRoadmapTask({ roadmap_item: goal.item, title: goal.title, priority: 70, idempotency_key: `goal:${goal.item}` });
      }
    }
  }
  const day = now.toISOString().slice(0, 10);
  const launchesToday = (await listWorkerJobs()).filter((j) => String(j.created_at || "").startsWith(day) && j.worker_adapter === "cursor-cloud").length;
  const nextReady = ledger.tasks
    .filter((task) => task.state === "READY" || task.state === "FAILED_RETRYABLE")
    .sort((a, b) => a.priority - b.priority)[0];
  const actions = planDoctorPass({
    now,
    jobs: views,
    runnableTaskCount: runnable,
    waitingGateCount: waiting,
    launchesToday,
    lastProgressAt: state.lastProgressAt,
    runningAreas: views.filter((job) => job.runStatus !== "FINISHED").map((job) => job.roadmapItem),
    nextRoadmapItem: nextReady?.roadmap_item || null,
    idleAlertOpen: state.idleAlertOpen,
    heals: freshHeals,
    refresh,
  });

  if (!actions.length) {
    const holding = gatesWaitingOnMichael(rows).length > 0;
    say(holding ? "No change. A worker is running or a gate is waiting." : "No change. No pending approval is waiting on Michael.");
  }

  for (const action of actions) {
    if (action.kind === "heal") {
      say(action.line);
      state.healSent[action.key] = true;
      if (!action.key.endsWith("-failed")) await phone(env, "Rick loop", `Loop doctor fixed: ${action.line}`, "low");
    } else if (action.kind === "publish_gate" || action.kind === "refresh_gate") {
      const branch = action.kind === "publish_gate" ? runMeta.get(action.jobId)?.branch : action.branch;
      try {
        if (!branch) throw new Error("NO_BRANCH");
        await publishGate({ pr: action.prNumber, branch, roadmapItem: action.roadmapItem });
        if (action.kind === "publish_gate") {
          await ingestWorkerObservation({
            worker_job_id: action.jobId,
            observe: {
              ok: true,
              worker_agent_id: jobs.find((j) => j.worker_job_id === action.jobId)?.worker_agent_id || null,
              provider_run_id: jobs.find((j) => j.worker_job_id === action.jobId)?.provider_run_id || null,
              provider_status: "FINISHED",
              terminal: true,
              succeeded: true,
              error_type: null,
              error_message: null,
              metadata: { source: "loop_doctor", pr_number: action.prNumber },
            },
          });
          state.lastProgressAt = now.toISOString();
          state.idleAlertOpen = false;
        } else {
          say(`Re-posted the stale gate for pull request ${action.prNumber}.`);
          state.lastProgressAt = now.toISOString();
          state.idleAlertOpen = false;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        say(`Could not publish a gate for pull request ${action.prNumber}: ${message.slice(0, 180).replace(/sk-[A-Za-z0-9]+/g, "sk-redacted")}`);
        if (roadmapItemAlreadyLanded(action.roadmapItem, gates() as GateRow[])) {
          try {
            await markSuperseded(action.taskId);
          } catch {
            /* already finished */
          }
          if (action.kind === "publish_gate") {
            await ingestWorkerObservation({
              worker_job_id: action.jobId,
              observe: {
                ok: true,
                worker_agent_id: jobs.find((j) => j.worker_job_id === action.jobId)?.worker_agent_id || null,
                provider_run_id: jobs.find((j) => j.worker_job_id === action.jobId)?.provider_run_id || null,
                provider_status: "FINISHED",
                terminal: true,
                succeeded: false,
                error_type: "SUPERSEDED",
                error_message: "roadmap item already landed",
                metadata: { source: "loop_doctor", pr_number: action.prNumber },
              },
            });
          }
          say(`Marked ${action.roadmapItem} superseded because that work already landed.`);
        } else {
          await giveUpOnPublish({
            action,
            reason: message,
            jobs,
            state,
            env,
          });
        }
        if (message.includes("HANDOFF_DUPLICATE_ACTIVE_KEY") && branch) {
          const key = String(action.prNumber);
          state.gatePublishFailures[key] = (state.gatePublishFailures[key] || 0) + 1;
          let markdown = "";
          try {
            markdown = git(["show", `origin/${branch}:rick/reviews/control-center/RICK_HANDOFF__CURRENT.md`]);
          } catch {
            markdown = "";
          }
          const decision = handoffDuplicateRepairAction({ failures: state.gatePublishFailures[key], markdown });
          if (decision.action === "CLEAR") {
            const applied = clearStaleHandoffOnBranch(branch, markdown);
            if (applied) {
              state.gatePublishFailures[key] = 0;
              say(`Cleared a stale duplicate handoff key on pull request ${action.prNumber}.`);
              try {
                await publishGate({ pr: action.prNumber, branch, roadmapItem: action.roadmapItem });
                say(`Published a gate for pull request ${action.prNumber} after clearing the stale handoff key.`);
                state.lastProgressAt = now.toISOString();
                state.idleAlertOpen = false;
              } catch (retryError) {
                const retryMessage = retryError instanceof Error ? retryError.message : String(retryError);
                say(`Could not publish a gate for pull request ${action.prNumber}: ${retryMessage.slice(0, 180)}`);
              }
            }
          } else if (decision.action === "REPAIR") {
            const repair = repairTaskFor("handoff-duplicate", decision.reason);
            await createRoadmapTask({
              roadmap_item: repair.roadmap_item,
              title: repair.title,
              priority: 15,
              idempotency_key: repair.idempotency_key,
            });
            if (!state.handoffRepairAlerted[key]) {
              state.handoffRepairAlerted[key] = true;
              await phone(env, "Rick alert", `Rick alert: pull request ${action.prNumber} has a duplicate handoff key that is not a stale block. A repair task is queued.`, "urgent");
            }
          }
        }
        const quiet = message.includes("ALREADY_ON_MAIN") || message.includes("ALREADY_MERGED");
        if (action.kind === "refresh_gate" && !quiet && !state.refreshAlerted[action.gateId]) {
          state.refreshAlerted[action.gateId] = true;
          await phone(env, "Rick alert", `Rick alert: could not re-post the stale gate for pull request ${action.prNumber}.`, "urgent");
        }
      }
    } else if (action.kind === "close_done") {
      await ingestWorkerObservation({
        worker_job_id: action.jobId,
        observe: {
          ok: true,
          worker_agent_id: jobs.find((j) => j.worker_job_id === action.jobId)?.worker_agent_id || null,
          provider_run_id: jobs.find((j) => j.worker_job_id === action.jobId)?.provider_run_id || null,
          provider_status: "FINISHED",
          terminal: true,
          succeeded: true,
          error_type: null,
          error_message: null,
          metadata: { source: "loop_doctor", pr_number: action.prNumber },
        },
      });
      say(`Closed ${action.roadmapItem} because pull request ${action.prNumber} already has a gate.`);
      state.lastProgressAt = now.toISOString();
      state.idleAlertOpen = false;
    } else if (action.kind === "fail_job") {
      const job = jobs.find((j) => j.worker_job_id === action.jobId);
      const stopped = job?.worker_agent_id ? await stopAgent(job.worker_agent_id, job.provider_run_id) : false;
      await ingestWorkerObservation({
        worker_job_id: action.jobId,
        observe: {
          ok: true,
          worker_agent_id: job?.worker_agent_id || null,
          provider_run_id: job?.provider_run_id || null,
          provider_status: action.reason,
          terminal: true,
          succeeded: false,
          error_type: action.reason,
          error_message: action.reason,
          metadata: { source: "loop_doctor", stopped },
        },
      });
      state.retries[action.taskId] = (state.retries[action.taskId] || 0) + 1;
      if (!action.retry) {
        const repair = repairTaskFor(action.roadmapItem, action.reason);
        await createRoadmapTask({
          roadmap_item: repair.roadmap_item,
          title: repair.title,
          priority: 30,
          idempotency_key: repair.idempotency_key,
        });
        try {
          await transitionTask(action.taskId, "ESCALATED", { last_error: action.reason, active_worker_job_id: null });
        } catch {
          /* already escalated or illegal; the fail is recorded */
        }
      }
      say(`${action.roadmapItem} ${action.retry ? "failed and will be tried once more" : "failed twice and was skipped"} (${action.reason}). Agent ${stopped ? "stopped" : "stop was refused"}.`);
    } else if (action.kind === "alert_skipped") {
      if (!state.skipAlerted[action.taskId]) {
        state.skipAlerted[action.taskId] = true;
        await phone(env, "Rick alert", `Rick alert: ${action.roadmapItem} failed twice (${action.reason}) and the loop moved on.`, "urgent");
      }
    } else if (action.kind === "launch_next") {
      process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "1";
      await refreshDependencyStates();
      const outcome = await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
      say(outcome.launched_job_id ? `Launched the next task (${outcome.selected_task_id}).` : `Did not launch (${outcome.next_action}).`);
      if (outcome.launched_job_id) {
        state.lastProgressAt = now.toISOString();
        state.idleAlertOpen = false;
      }
    } else if (action.kind === "plan_tasks") {
      const have = new Set((await loadTaskLedger()).tasks.map((t) => t.roadmap_item));
      const next = PLAN.find((item) => !have.has(item.item));
      if (!next) say("No ready task, and every planned income task is already queued.");
      else {
        await createRoadmapTask({
          roadmap_item: next.item,
          title: next.title,
          priority: next.priority,
          idempotency_key: `roadmap:${next.item}`,
        });
        say(`Queued ${next.item} from Goals because nothing was ready.`);
      }
    } else if (action.kind === "alert_idle") {
      state.idleAlertOpen = true;
      await phone(env, "Rick alert", "Rick alert: no worker is running and no approval is waiting. The loop has made no progress for 60 minutes.", "urgent");
    }
  }

  const mirror = path.join(hermes, "rick-linux-mirror");
  mkdirSync(mirror, { recursive: true });
  let beatAge: number | null = null;
  const beatPath = path.join(mirror, "HEARTBEAT.json");
  if (existsSync(beatPath)) {
    try {
      beatAge = Date.now() - Date.parse(JSON.parse(readFileSync(beatPath, "utf8")).written_at);
    } catch {
      beatAge = null;
    }
  }
  const banner = statusBanner(beatAge);
  writeFileSync(path.join(mirror, "STATUS.txt"), [`Heartbeat ${banner}`, `Pending approvals ${gatesWaitingOnMichael(gates()).length}`, ""].join("\n"));
  appendFileSync(path.join(mirror, "PROGRESS.txt"), `${now.toISOString()} doctor pass pending=${gatesWaitingOnMichael(gates()).length} heartbeat=${banner}\n`);
  const clockPath = "/home/omni/rick-canonical-runtime/UNATTENDED_TEST.json";
  if (existsSync(clockPath)) {
    try {
      const started = String(JSON.parse(readFileSync(clockPath, "utf8")).started_at || "");
      const elapsed = Date.now() - Date.parse(started);
      const report = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Autonomy Fix Report.md";
      if (Number.isFinite(elapsed) && elapsed >= 6 * 60 * 60 * 1000 && existsSync(report)) {
        const text = readFileSync(report, "utf8");
        if (!text.includes("SIX_HOUR_RESULT=")) {
          const pending = gatesWaitingOnMichael(gates()).length;
          writeFileSync(
            report,
            text.trimEnd() +
              `\n\n## Six-hour unattended run\n\nSIX_HOUR_RESULT=FINISHED\nSTARTED_AT=${started}\nFINISHED_AT=${now.toISOString()}\nGATES_WAITING=${pending}\n\nThe scheduled loop ran for six hours. This section was written when that clock elapsed.\n`,
          );
          appendFileSync(path.join(mirror, "PROGRESS.txt"), `${now.toISOString()} six-hour unattended test finished gates_waiting=${pending}\n`);
          await phone(env, "Rick loop", `Rick unattended test finished — ${pending} gates waiting`, "urgent");
        }
      }
    } catch {
      /* the clock file is optional */
    }
  }
  if (!state.lastProgressAt) state.lastProgressAt = now.toISOString();
  saveState(state);
}

await main();
