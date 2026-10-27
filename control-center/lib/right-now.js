/**
 * "Right Now": what Rick is working on, in plain words. Read-only. One model for the Command Center Home and the phone app.
 * Sources: the task ledger and worker jobs (the same snapshot Home uses), the local-worker records, the Inspector's files, the gate files,
 * the doctor log, and a status read from rick-3090 (one fixed read-only command over ssh, cached, never waited for on a page render).
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { hermesHome, parseLogLines } from "./home-data.js";
import { listDiscordGateRecords, listPendingMichaelGates } from "./discord-gate-inbox.js";
import { readLedger, formatElapsed } from "./worker-status.js";

const WORKER_LABEL = { "local-agent": "local 3090", "claude-code": "Claude Code", "cursor-cloud": "Cursor", cursor: "Cursor", "local-process": "this PC", "local-mock": "test stand-in" };
export const workerLabel = (adapter) => WORKER_LABEL[String(adapter || "")] || String(adapter || "a worker");

/** First sentence of a task, in plain words, cut to a readable length. */
export function plainTaskName(task) {
  const raw = String(task?.title || task?.roadmap_item || "A task").replace(/\s+/g, " ").trim();
  const sentence = raw.split(/(?<=[.!?])\s|\n/)[0] || raw;
  const text = sentence.length > 110 ? `${sentence.slice(0, 107).trimEnd()}…` : sentence;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function readText(file) {
  try {
    return existsSync(file) ? readFileSync(file, "utf8").replace(/^﻿/, "") : "";
  } catch {
    return "";
  }
}

function readJson(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

/** One row per local job: when it started and its last status (a job writes RUNNING first, then its final line). */
export function foldLocalJobs(text) {
  const by = new Map();
  for (const line of String(text || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (!r.jobId) continue;
      const cur = by.get(r.jobId);
      by.set(r.jobId, { ...r, startedAt: cur && cur.startedAt < r.startedAt ? cur.startedAt : r.startedAt });
    } catch {
      /* a half-written line is skipped */
    }
  }
  return [...by.values()].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
}

/** Calendar day of an instant in a named time zone, as YYYY-MM-DD. */
export function dayIn(iso, timeZone) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** The Inspector's first answer for a pull request: the history's first entry. The Inspector keeps only the last 10 answers, so a full history no longer holds the first one: unknown. */
export function firstVerdict(file) {
  const d = readJson(file);
  if (!d) return null;
  const history = Array.isArray(d.history) ? d.history : [];
  if (history.length >= 10) return null;
  const first = history[0] || d.latest || null;
  return first ? String(first.verdict || "").toUpperCase() || null : null;
}

export function readRightNowSources(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const ledger = readLedger(env);
  const local = path.join(home, "rick-local-workers");
  const logLines = parseLogLines(readText(path.join(home, "rick-loop-doctor", "LOG.txt")), 600);
  const cfg = readJson(path.join(home, "RICK_LOCAL_WORKERS.json")) || {};
  const claude = readJson(path.join(home, "rick-loop-doctor", "for-claude-code.json"));
  let gates = [];
  try {
    const created = new Map(listDiscordGateRecords(env).map((r) => [r.gate.gate_id, r.gate.created_at]));
    gates = listPendingMichaelGates(env).map((g) => ({ ...g, createdAt: created.get(g.id) || null }));
  } catch {
    gates = [];
  }
  return {
    now,
    tasks: ledger.tasks || [],
    jobs: ledger.jobs || [],
    doctorLog: logLines,
    localJobs: foldLocalJobs(readText(path.join(local, "jobs.jsonl"))),
    localResult: (jobId) => readJson(path.join(local, "results", `${jobId}.json`)),
    firstVerdictOf: (pr) => firstVerdict(path.join(home, "rick-inspections", `pr-${pr}.json`)),
    dailyCap: Number(cfg.dailyCap) || 6, // the local-worker default when the file has none
    timeZone: cfg.timezone || "America/New_York",
    claudeWaiting: Array.isArray(claude?.tasks) ? claude.tasks.length : 0,
    gates,
  };
}

const ACTIVE = new Set(["RUNNING", "AWAITING_INSPECTION"]);

function logFor(src, keys) {
  const wanted = keys.filter(Boolean).map(String);
  const hits = src.doctorLog.filter((l) => wanted.some((k) => l.text.includes(k)));
  return (hits.length ? hits : []).slice(-5).map((l) => ({ at: l.at, text: l.text.length > 220 ? `${l.text.slice(0, 217)}…` : l.text }));
}

/** The model both screens show. Pure: everything it needs is in `src`. */
export function buildRightNow(src, s3090 = { data: null, ageSec: null, error: "not asked" }) {
  const now = src.now instanceof Date ? src.now : new Date(src.now);
  const jobByTask = new Map();
  for (const j of src.jobs) if (j.state === "RUNNING") jobByTask.set(j.task_id, j);
  const tasks = src.tasks
    .filter((t) => ACTIVE.has(t.state))
    .slice(0, 6)
    .map((t) => {
      const job = jobByTask.get(t.task_id) || src.jobs.find((j) => j.worker_job_id === t.active_worker_job_id) || null;
      const adapter = job?.worker_adapter || job?.adapter || null;
      const model = job?.result_metadata?.local_model || job?.result_metadata?.cursor_model?.id || job?.model || null;
      return {
        name: plainTaskName(t),
        state: t.state === "AWAITING_INSPECTION" ? "waiting for the Inspector" : "working",
        worker: adapter ? workerLabel(adapter) : null,
        model: model || null,
        running: job?.started_at ? formatElapsed(job.started_at, now) : null,
        pr: job?.result_metadata?.pr_number || null,
        log: logFor(src, [t.roadmap_item, t.task_id, job?.result_metadata?.pr_number ? `pull request ${job.result_metadata.pr_number}` : null]),
      };
    });

  const running = src.localJobs.filter((j) => j.status === "RUNNING" && !src.localJobs.some((k) => k.jobId === j.jobId && k.status !== "RUNNING"));
  for (const j of running) {
    if (tasks.some((t) => t.worker === "local 3090")) break;
    const task = src.tasks.find((t) => t.task_id === j.taskId);
    tasks.push({ name: plainTaskName(task || { title: j.taskId }), state: "working", worker: "local 3090", model: null, running: formatElapsed(j.startedAt, now), pr: null, log: logFor(src, [task?.roadmap_item, j.taskId]) });
  }

  const today = dayIn(now.toISOString(), src.timeZone);
  // A job counts as a launch from the moment it starts (a running one too), but not one that only waited for the model server.
  const todays = src.localJobs.filter((j) => j.status !== "WAITING" && dayIn(j.startedAt, src.timeZone) === today);
  const opened = todays.filter((j) => j.status === "PR_OPENED");
  let checked = 0;
  let passed = 0;
  for (const j of opened) {
    const pr = src.localResult(j.jobId)?.prNumber;
    const v = pr ? src.firstVerdictOf(pr) : null;
    if (v) {
      checked += 1;
      if (v === "PASS") passed += 1;
    }
  }
  const pilot = {
    launchesToday: todays.length,
    dailyCap: src.dailyCap,
    opened: opened.length,
    failedOwnChecks: todays.filter((j) => j.status === "FAILED").length,
    firstTryPassed: passed,
    firstTryChecked: checked,
    jobs: todays.slice(-6).map((j) => ({ time: String(j.startedAt).slice(11, 16), status: j.status, task: plainTaskName(src.tasks.find((t) => t.task_id === j.taskId) || { title: j.taskId }) })),
  };

  const d = s3090.data;
  const gpu = d?.gpu || null;
  const rick3090 = {
    reachable: Boolean(d),
    ageSec: s3090.ageSec,
    problem: d ? null : s3090.error || "no reading yet",
    doingKind: d?.doing?.kind || null,
    doing: d?.doing?.label || null,
    factoryWaiting: Boolean(d?.doing?.factory_waiting),
    examplesToday: d?.today?.examples ?? null,
    withReasoning: d?.today?.with_reasoning ?? null,
    toolUseToday: d?.today?.tool_use || null,
    gpu: gpu && {
      tempC: gpu.temp_c,
      powerW: gpu.power_w,
      powerLimitW: gpu.power_limit_w,
      utilPct: gpu.util_pct,
      vramUsedGb: gpu.vram_used_mib == null ? null : Math.round((gpu.vram_used_mib / 1024) * 10) / 10,
      vramTotalGb: gpu.vram_total_mib == null ? null : Math.round((gpu.vram_total_mib / 1024) * 10) / 10,
      memTempC: gpu.mem_temp_c ?? null,
    },
  };
  const training = d?.training ? { last: d.training.last || null, running: d.training.running || null, next: d.training.next || null } : null;

  const waitingOnMichael = src.gates.map((g) => ({ id: g.id, pr: g.prNumber ?? null, what: g.what || "A change waits for your approval", since: g.createdAt || null, risk: g.riskColor || null }));

  return { at: now.toISOString(), tasks, claudeCodeWaiting: src.claudeWaiting, rick3090, training, pilot, waitingOnMichael };
}

/* ---------- the rick-3090 reading ---------- */

const STATUS_CMD = ["rick-3090", "/srv/rick-ai/status/rick_status.py", "--once"];
const cache = { value: null, at: 0, error: null, busy: false };

/** Starts a refresh when the last reading is older than `maxAgeMs`; never waits for it. */
export function refresh3090Status({ maxAgeMs = 20_000, run = execFile, nowMs = Date.now() } = {}) {
  if (process.env.RICK_RIGHT_NOW_3090 === "off" || cache.busy || nowMs - cache.at < maxAgeMs) return;
  cache.busy = true;
  run("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=3", ...STATUS_CMD], { timeout: 12_000, maxBuffer: 1 << 20 }, (err, stdout) => {
    cache.busy = false;
    cache.at = Date.now();
    if (err) {
      cache.error = "rick-3090 did not answer";
      return;
    }
    try {
      cache.value = JSON.parse(String(stdout));
      cache.error = null;
    } catch {
      cache.error = "rick-3090 gave an unreadable answer";
    }
  });
}

/** The last reading, with its age. A reading older than two minutes counts as lost. */
export function read3090Status(nowMs = Date.now()) {
  const ageSec = cache.value ? Math.round((nowMs - cache.at) / 1000) : null;
  if (cache.value && !cache.error && ageSec != null && ageSec < 120) return { data: cache.value, ageSec, error: null };
  return { data: null, ageSec, error: cache.error || (cache.value ? "the last reading is too old" : "no reading yet") };
}

export function setRightNowCacheForTest(value, error = null, at = Date.now()) {
  cache.value = value;
  cache.error = error;
  cache.at = at;
  cache.busy = false;
}

export function rightNowPayload(env = process.env, now = new Date()) {
  refresh3090Status();
  return buildRightNow(readRightNowSources(env, now), read3090Status(now.getTime()));
}
