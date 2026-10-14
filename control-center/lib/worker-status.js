/**
 * Live Cursor worker for Home, Health, and chat.
 * Same snapshot everywhere. No secrets.
 */
import { heavySnapshotEnabled, readHeavySnapshot } from "./home-snapshot.js";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { durableRoots } from "./hermes-durable-state.js";
import { escapeHtml } from "./html.js";

const ACTIVE_JOB = new Set(["RUNNING", "LAUNCHING", "QUEUED"]);
const FAILED_JOB = new Set([
  "FAILED_RETRYABLE",
  "FAILED_TERMINAL",
  "CANCELLED",
  "UNKNOWN_RECONCILE_REQUIRED",
]);
const QUEUE_STATES = new Set(["READY", "BLOCKED_DEPENDENCY"]);

export function workerLedgerCandidates(env = process.env) {
  const out = [];
  const seen = new Set();
  function add(tasksPath, jobsDir, gatesDir) {
    if (!tasksPath || !jobsDir) return;
    const key = path.resolve(tasksPath);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      tasksPath: path.resolve(tasksPath),
      jobsDir: path.resolve(jobsDir),
      gatesDir: gatesDir ? path.resolve(gatesDir) : null,
    });
  }
  if (env.RICK_ROADMAP_TASKS_PATH && env.RICK_WORKER_JOBS_DIR) {
    add(env.RICK_ROADMAP_TASKS_PATH, env.RICK_WORKER_JOBS_DIR, env.RICK_DISCORD_HUMAN_GATE_DIR);
  }
  for (const root of durableRoots({ env })) {
    add(root.roadmap, root.jobs, root.gates || null);
  }
  const brain = env.RICK_BRAIN_LEDGER || "/home/omni/rick-hermes-brain2/.hermes/development";
  add(
    path.join(brain, "ROADMAP_TASKS.json"),
    path.join(brain, "worker-jobs"),
    env.RICK_DISCORD_HUMAN_GATE_DIR || null,
  );
  const home = env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
  for (const row of out) {
    if (!row.gatesDir) row.gatesDir = path.join(home, "rick-discord-human-gates");
  }
  return out;
}

function readJson(file) {
  const raw = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

function loadTasks(file) {
  if (!existsSync(file)) return [];
  const parsed = readJson(file);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.tasks)) return parsed.tasks;
  return [];
}

function loadJobs(dir) {
  if (!existsSync(dir)) return [];
  const jobs = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      jobs.push(readJson(path.join(dir, name)));
    } catch {
      /* skip a torn write */
    }
  }
  return jobs;
}

function loadGates(dir) {
  if (!dir || !existsSync(dir)) return [];
  const gates = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      gates.push(readJson(path.join(dir, name)));
    } catch {
      /* skip */
    }
  }
  return gates;
}

export function extractPrNumber(job, gate) {
  if (gate?.pr_number) return Number(gate.pr_number);
  const meta = job?.result_metadata || {};
  if (meta.pr_number) return Number(meta.pr_number);
  const blob = [meta.summary, meta.text, job?.last_error].filter(Boolean).join(" ");
  const m = blob.match(/\bPR\s*#?\s*(\d{2,5})\b/i);
  return m ? Number(m[1]) : null;
}

export function prUrl(prNumber) {
  const n = Number(prNumber);
  if (!Number.isInteger(n) || n <= 0) return "";
  return `https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/${n}`;
}

export function formatElapsed(startedAt, now = new Date()) {
  const t = new Date(startedAt || "").getTime();
  if (!Number.isFinite(t)) return "—";
  const ms = now.getTime() - t;
  if (ms < 0) return "—";
  const min = Math.floor(ms / 60000);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  return `${h}h ${min % 60}m`;
}

function gateFor(task, job, gates) {
  const id = task?.gate_id;
  if (id) {
    const hit = gates.find((g) => g.gate_id === id);
    if (hit) return hit;
  }
  const item = task?.roadmap_item || job?.roadmap_item;
  const open = gates.filter(
    (g) =>
      g.roadmap_item === item &&
      g.status !== "CONSUMED" &&
      g.status !== "DENIED" &&
      g.status !== "STALE",
  );
  return open.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0] || null;
}

export function displayState(job, gate) {
  const st = String(job?.state || "");
  if (FAILED_JOB.has(st)) return "failed";
  if (gate && (gate.status === "PENDING" || gate.status === "APPROVED")) return "gate posted";
  if (extractPrNumber(job, gate)) return "PR opened";
  return "running";
}

function shortName(title, roadmapItem) {
  const text = String(title || "").trim();
  if (text && text.length <= 80) return text;
  return String(roadmapItem || text || "Cursor worker");
}

function startedMs(job) {
  const t = new Date(job?.started_at || job?.created_at || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function buildWorkerStatus(tasks, jobs, gates, now = new Date()) {
  const taskById = new Map(tasks.map((t) => [t.task_id, t]));
  const runningTask = tasks.find((t) => t.state === "RUNNING" && t.active_worker_job_id);
  const linked = runningTask
    ? jobs.find((j) => j.worker_job_id === runningTask.active_worker_job_id)
    : null;
  const live = jobs
    .filter((j) => ACTIVE_JOB.has(String(j.state)))
    .sort((a, b) => startedMs(b) - startedMs(a));
  const job = linked || live[0] || null;
  const task = job ? taskById.get(job.task_id) || runningTask || null : null;
  const gate = job ? gateFor(task, job, gates) : null;
  const pr = job ? extractPrNumber(job, gate) : null;
  const queued = tasks
    .filter((t) => QUEUE_STATES.has(t.state) && t.task_id !== task?.task_id)
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999) || String(a.title).localeCompare(String(b.title)))
    .slice(0, 3)
    .map((t) => ({
      title: shortName(t.title, t.roadmap_item),
      roadmapItem: t.roadmap_item,
      state: t.state,
    }));
  if (!job) {
    return { active: null, queued };
  }
  return {
    active: {
      taskName: shortName(task?.title, job.roadmap_item || task?.roadmap_item),
      roadmapItem: job.roadmap_item || task?.roadmap_item || "",
      jobId: job.worker_job_id,
      startedAt: job.started_at || job.created_at || "",
      elapsed: formatElapsed(job.started_at || job.created_at, now),
      state: displayState(job, gate),
      prNumber: pr,
      prUrl: prUrl(pr),
    },
    queued,
  };
}

function scoreLedger(tasks, jobs) {
  const live = jobs.filter((j) => ACTIVE_JOB.has(String(j.state)));
  if (live.length) return 1_000_000_000_000 + Math.max(...live.map(startedMs));
  if (!jobs.length && !tasks.length) return 0;
  return Math.max(0, ...jobs.map(startedMs));
}

/** Tasks, jobs, and gates of the live ledger (the one with the newest work). */
export function readLedger(env = process.env, { fresh = false } = {}) {
  // In the running server pages read the last background snapshot instead of walking the Windows drive on a render.
  // Anything that ACTS on the ledger passes { fresh: true } and reads the files as they are now.
  if (heavySnapshotEnabled() && !fresh) {
    const snap = readHeavySnapshot(env);
    return { tasks: snap.tasks, jobs: snap.jobs, gates: snap.gates };
  }
  let best = null;
  let bestScore = -1;
  for (const cand of workerLedgerCandidates(env)) {
    const tasks = loadTasks(cand.tasksPath);
    const jobs = loadJobs(cand.jobsDir);
    const score = scoreLedger(tasks, jobs);
    if (score > bestScore) {
      bestScore = score;
      best = { tasks, jobs, gatesDir: cand.gatesDir };
    }
  }
  if (!best) return { tasks: [], jobs: [], gates: [] };
  return { tasks: best.tasks, jobs: best.jobs, gates: loadGates(best.gatesDir) };
}

export function readWorkerStatus(env = process.env, now = new Date()) {
  const ledger = readLedger(env);
  if (!ledger.tasks.length && !ledger.jobs.length) return { active: null, queued: [] };
  return buildWorkerStatus(ledger.tasks, ledger.jobs, ledger.gates, now);
}

export function formatWorkerStatusText(status) {
  const a = status?.active;
  const lines = [];
  if (!a) {
    lines.push("No Cursor worker is running.");
  } else {
    const pr = a.prUrl ? ` ${a.prUrl}` : "";
    lines.push(
      `Working on ${a.taskName} (${a.jobId}), started ${a.startedAt || "unknown"}, elapsed ${a.elapsed}, state ${a.state}.${pr}`,
    );
  }
  const next = status?.queued || [];
  if (next.length) {
    lines.push(
      "Next: " + next.map((t) => `${t.title} (${t.state})`).join("; ") + ".",
    );
  } else {
    lines.push("No further tasks are queued.");
  }
  return lines.join(" ");
}

export function answerWorkingOn(message, status) {
  if (!/what are you working on/i.test(String(message || ""))) return null;
  return formatWorkerStatusText(status);
}

export function renderWorkerStatusHtml(status) {
  const a = status?.active;
  const body = a
    ? `<p class="card-line"><span>Task</span><strong>${escapeHtml(a.taskName)}</strong></p>
       <p class="card-line"><span>Started</span><strong>${escapeHtml(a.startedAt || "—")}</strong></p>
       <p class="card-line"><span>Elapsed</span><strong>${escapeHtml(a.elapsed)}</strong></p>
       <p class="card-line"><span>State</span><strong>${escapeHtml(a.state === "RUNNING" ? "Running" : a.state)}</strong></p>
       <p class="card-line"><span>Pull request</span><strong>${
         a.prUrl
           ? `<a href="${escapeHtml(a.prUrl)}">PR ${escapeHtml(String(a.prNumber))}</a>`
           : "None yet"
       }</strong></p>
       <details class="plain-details"><summary>Details</summary><p class="note">${escapeHtml(a.jobId)}</p></details>`
    : `<p class="note">No Cursor worker is running.</p>`;
  const next = (status?.queued || [])
    .map((t) => `<li>${escapeHtml(t.title)} <span class="note">${escapeHtml(t.state)}</span></li>`)
    .join("");
  return `<section class="dash-card" data-worker-status="1">
    <h2>Cursor worker</h2>
    ${body}
    <h3>Next</h3>
    ${next ? `<ol>${next}</ol>` : `<p class="note">No further tasks are queued.</p>`}
  </section>`;
}
