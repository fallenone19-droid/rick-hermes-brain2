/**
 * Command Center Home data. Real sources only:
 * agents = permanent specialist registry; tasks = roadmap task ledger + worker jobs;
 * health = loop heartbeat + doctor passes + sentinel; feed = doctor log + lands + gates;
 * memory = the PC's own memory. A missing source gives null, which the page shows as "—".
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { listPermanentAgents } from "./multi-agent.js";
import { agentArtFamily } from "./art.js";
import { buildWorkerStatus, readLedger } from "./worker-status.js";
import { heavySnapshotEnabled, readHeavySnapshot } from "./home-snapshot.js";
import { readStatusEvents } from "./home-glance.js";
import { readKillSwitch } from "./kill-switch.js";
import { readPcStats } from "./pc-stats.js";
import { chatConnectionStatus, RICK_CHAT_MODEL } from "./rick-chat.js";
import { loadTheme, themeAgentArt } from "./theme.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { currentMichaelTime } from "./michael-time.js";
import { PIPELINE, taskProgress, taskStage } from "./task-progress.js";

export { PIPELINE, taskProgress, taskStage };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The doctor runs every 5 minutes. */
const PASS_MS = 5 * 60_000;
/** A heartbeat older than three missed passes is stale. */
const HEARTBEAT_FRESH_MS = 15 * 60_000;
/** The doctor sends "no progress for 60 minutes" after this long with nothing running and nothing waiting. */
export const STALL_MS = 60 * 60_000;
/** A phone-urgent line stays a live problem for two hours; the doctor repeats real ones hourly. */
export const URGENT_FRESH_MS = 2 * HOUR;

export const WORKER_MODEL = { label: "Composer 2.5", provider: "Cursor" };
export const CHAT_MODEL_PROVIDER = "Ollama Cloud";

/** Same default as src/lib/rick-dev-review/openai-client.ts. */
export function supervisorModel(env = process.env) {
  const m = String(env.OPENAI_REVIEW_MODEL || "").trim();
  return m || "gpt-4.1-mini";
}

export function hermesHome(env = process.env) {
  if (env.HERMES_HOME) return env.HERMES_HOME;
  return path.join(env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local", "hermes");
}

function readText(file) {
  try {
    return existsSync(file) ? readFileSync(file, "utf8").replace(/^﻿/, "") : "";
  } catch {
    return "";
  }
}

function readJsonFile(file) {
  const text = readText(file);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const LOG_LINE = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\s+(.*)$/;

/** "ISO text" lines → [{ at, text }]. Other lines are dropped. */
export function parseLogLines(text, limit = 400) {
  const out = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(LOG_LINE);
    if (m) out.push({ at: m[1], text: m[2].trim() });
  }
  return out.slice(-limit);
}

/**
 * The slow part: many file reads on the Windows drive (the task ledger, the gate records, the doctor logs). On a cold
 * drive after a restart this can take many seconds. It never runs on a page render in the server: the server runs it in
 * a worker thread (lib/home-snapshot.js) and pages read the last result. The ledger is read once and shared.
 */
export function readHeavySources(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const mirror = path.join(home, "rick-linux-mirror");
  const ledger = readLedger(env);
  return {
    tasks: ledger.tasks,
    jobs: ledger.jobs,
    gates: ledger.gates,
    worker:
      !ledger.tasks.length && !ledger.jobs.length
        ? { active: null, queued: [] }
        : buildWorkerStatus(ledger.tasks, ledger.jobs, ledger.gates, now),
    heartbeat: readJsonFile(path.join(mirror, "HEARTBEAT.json")),
    passes: parseLogLines(readText(path.join(mirror, "PROGRESS.txt")), 2000)
      .filter((l) => l.text.startsWith("doctor pass"))
      .map((l) => l.at),
    doctorLog: parseLogLines(readText(path.join(mirror, "loop-doctor-log.txt")), 200),
    statusEvents: readStatusEvents(env, 20),
    sentinel: readJsonFile(path.join(home, "rick-sentinel-state.json")),
  };
}

/**
 * Everything Home and the inner pages show. Tests and scripts read it directly. The running server calls
 * enableHeavySnapshot() once at start, after which the slow part comes from the last background snapshot and a page
 * render never waits on a file read, the PC memory reading or any Windows call.
 */
export function readHomeSources(env = process.env) {
  let agents = [];
  try {
    agents = listPermanentAgents();
  } catch {
    agents = [];
  }
  let chat = { status: "UNKNOWN" };
  try {
    chat = chatConnectionStatus();
  } catch {
    /* keep UNKNOWN */
  }
  const heavy = heavySnapshotEnabled() ? readHeavySnapshot(env) : readHeavySources(env);
  return {
    theme: loadTheme(env),
    agents,
    ...heavy,
    michaelTime: readMichaelTime(env, heavy.gates),
    humanAttention: readHumanAttention(),
    killSwitch: readKillSwitch(env),
    pc: readPcStats(env),
    chat,
    chatModel: RICK_CHAT_MODEL,
    supervisorModel: supervisorModel(env),
  };
}

function readMichaelTime(env, gates) {
  try {
    return currentMichaelTime(env, gates || []);
  } catch {
    return null;
  }
}

/** Same snapshot that drives the HUMAN ATTENTION banner; null when it cannot be read. */
function readHumanAttention() {
  try {
    return Boolean(loadDevelopmentSnapshot().humanAttentionRequired);
  } catch {
    return null;
  }
}

function ms(iso) {
  const t = new Date(iso || "").getTime();
  return Number.isFinite(t) ? t : null;
}

/** Counts per bucket, oldest first. */
export function bucketCounts(times, now, buckets, size) {
  const out = new Array(buckets).fill(0);
  const end = now.getTime();
  for (const iso of times) {
    const t = ms(iso);
    if (t == null || t > end) continue;
    const idx = buckets - 1 - Math.floor((end - t) / size);
    if (idx >= 0) out[idx] += 1;
  }
  return out;
}

const FAILED_TASK = /^FAILED/;
const WAITING_TASK = new Set(["READY", "WAITING_HUMAN_FOREGROUND", "WAITING_HUMAN", "ESCALATED"]);
const ACTIVE_TASK_ORDER = ["RUNNING", "WAITING_HUMAN_FOREGROUND", "WAITING_HUMAN", "ESCALATED", "READY"];


function agentName(agentsById, id) {
  const a = agentsById.get(String(id || "").toLowerCase());
  return a ? a.DISPLAY_NAME : id ? String(id) : null;
}

/** Newest sign of loop progress: a job, a gate, a land, or a finished task. */
function lastProgressMs(src) {
  const times = [
    ...(src.jobs || []).flatMap((j) => [j.started_at, j.finished_at]),
    ...(src.gates || []).flatMap((g) => [g.created_at, g.approved_at]),
    ...(src.statusEvents || []).map((e) => e.at),
    ...(src.tasks || []).filter((t) => t.state === "DONE").map((t) => t.finished_at || t.updated_at),
  ]
    .map(ms)
    .filter((t) => t != null);
  return times.length ? Math.max(...times) : null;
}

/** Same rule as the doctor's stall alert: nothing running, nothing waiting on approval, no progress for 60 minutes. */
function stallState(src, now) {
  if (!(src.tasks || []).length && !(src.jobs || []).length && !(src.gates || []).length) return null;
  if ((src.tasks || []).some((t) => t.state === "RUNNING") || src.worker?.active) return false;
  if ((src.gates || []).some((g) => g.status === "PENDING")) return false;
  const last = lastProgressMs(src);
  if (last == null) return null;
  return now.getTime() - last > STALL_MS;
}

/** The doctor's newest "Phone urgent" line, if it is recent. */
function latestUrgent(src, now) {
  const urgent = (src.doctorLog || []).filter((l) => /^Phone urgent:/.test(l.text) && ms(l.at) != null);
  if (!urgent.length) return null;
  const newest = urgent.reduce((a, b) => (ms(b.at) > ms(a.at) ? b : a));
  return now.getTime() - ms(newest.at) <= URGENT_FRESH_MS ? newest : null;
}

/** Below this share of 5-minute slots with a doctor pass, the loop is not "Healthy" however fresh the last pass is. */
export const UPTIME_HEALTHY_PCT = 95;

/**
 * Uptime = share of 5-minute slots with at least one doctor pass, over the span the log covers (at most 24h).
 * Extra manual passes never push it past 100%. A PC that was off or signed out leaves empty slots.
 */
export function loopUptime(src, now) {
  const nowMs = now.getTime();
  const passes24 = src.passes.filter((iso) => nowMs - ms(iso) <= DAY && ms(iso) <= nowMs);
  const slots = new Set(passes24.map((iso) => Math.floor(ms(iso) / PASS_MS)));
  const firstSlot = slots.size ? Math.min(...slots) : null;
  const lastFullSlot = Math.floor(nowMs / PASS_MS) - 1;
  const expectedPasses = firstSlot == null ? 0 : Math.max(1, lastFullSlot - firstSlot + 1);
  const coveredSlots = Math.min([...slots].filter((n) => n <= lastFullSlot).length, expectedPasses);
  const windowHours = Math.max(1, Math.round((expectedPasses * PASS_MS) / HOUR));
  const uptimePct = firstSlot == null ? null : Math.min(100, Math.round((coveredSlots / expectedPasses) * 1000) / 10);
  return { uptimePct, coveredSlots, expectedPasses, windowHours };
}

function healthChecks(src, now) {
  const hb = src.heartbeat;
  const hbAt = ms(hb?.written_at);
  const fresh = hbAt != null && now.getTime() - hbAt <= HEARTBEAT_FRESH_MS;
  const haveLog = Boolean(hb) || Boolean(src.doctorLog?.length);
  const urgent = haveLog ? latestUrgent(src, now) : null;
  const stalled = stallState(src, now);
  const up = loopUptime(src, now);
  const checks = [
    { name: "Heartbeat fresh", ok: hb ? fresh : null },
    { name: "Last doctor pass", ok: hb ? hb.result === "PASS" : null },
    {
      name: "Sentinel",
      ok: src.sentinel ? Number(src.sentinel.failures || 0) === 0 : null,
    },
    { name: "No urgent alert", ok: haveLog ? !urgent : null },
    { name: "No human attention flag", ok: src.humanAttention == null ? null : !src.humanAttention },
    { name: "Loop making progress", ok: stalled == null ? null : !stalled },
    { name: `Loop ran at least ${UPTIME_HEALTHY_PCT}% of the last 24h`, ok: up.uptimePct == null ? null : up.uptimePct >= UPTIME_HEALTHY_PCT },
  ];
  const known = checks.filter((c) => c.ok != null);
  const failed = known.filter((c) => !c.ok);
  const passed = known.length - failed.length;
  let label = "—";
  let kind = "neutral";
  if (known.length) {
    if (!failed.length) {
      label = known.length === checks.length ? "Healthy" : "Partly known";
      kind = known.length === checks.length ? "ok" : "warn";
    } else if (failed.length === 1 && failed[0].name === "Loop making progress") {
      label = "Stalled";
      kind = "warn";
    } else if (failed.length === 1 && failed[0].name.startsWith("Loop ran at least")) {
      label = "Had gaps today";
      kind = "warn";
    } else {
      label = "Needs attention";
      kind = "bad";
    }
  }
  return {
    checks,
    pct: known.length ? Math.round((passed / checks.length) * 100) : null,
    label,
    kind,
    problems: failed.map((c) => c.name),
    urgentText: urgent
      ? urgent.text.replace(/^Phone urgent:\s*/, "")
      : up.uptimePct != null && up.uptimePct < UPTIME_HEALTHY_PCT
        ? `The loop missed ${up.expectedPasses - up.coveredSlots} of ${up.expectedPasses} five-minute checks in the last ${up.windowHours} hours (${up.uptimePct}% ran).`
        : null,
    heartbeatAt: hb?.written_at || null,
    heartbeatFresh: hb ? fresh : null,
  };
}

const DOCTOR_NOISE = [
  /^Checked for APPROVED gates: 0/,
  /^No change\./,
  /^Wrote the Linux state mirror/,
];

function buildFeed(src) {
  const rows = [];
  for (const l of src.doctorLog) {
    if (DOCTOR_NOISE.some((re) => re.test(l.text))) continue;
    rows.push({ at: l.at, source: "Doctor", kind: "doctor", text: l.text });
  }
  for (const e of src.statusEvents) {
    const text = [e.pr ? `PR ${e.pr}` : "", e.commit ? `commit ${e.commit}` : "", e.detail]
      .filter(Boolean)
      .join(" · ");
    rows.push({ at: e.at, source: e.kind === "land" ? "Landed" : e.rawKind || e.kind, kind: e.kind, text: text || e.rawKind });
  }
  for (const g of src.gates) {
    const pr = g.pr_number ? `PR ${g.pr_number}` : "";
    if (g.created_at)
      rows.push({ at: g.created_at, source: "Gate", kind: "gate", text: `${pr} ${g.roadmap_item || ""} gate posted`.trim() });
    if (g.approved_at)
      rows.push({ at: g.approved_at, source: "Approved", kind: "approve", text: `${pr} ${g.roadmap_item || ""} approved by ${g.approved_by || "—"}`.trim() });
  }
  return rows
    .filter((r) => ms(r.at) != null)
    .sort((a, b) => ms(b.at) - ms(a.at));
}

export function buildHomeModel(src, now = new Date()) {
  const theme = src.theme;
  const tasks = src.tasks || [];
  const jobs = src.jobs || [];
  const gates = src.gates || [];
  const agents = src.agents || [];
  const agentsById = new Map(agents.map((a) => [String(a.SPECIALIST_ID || "").toLowerCase(), a]));
  for (const a of agents) {
    if (a.DURABLE_AGENT_ID) agentsById.set(String(a.DURABLE_AGENT_ID).toLowerCase(), a);
  }
  const jobById = new Map(jobs.map((j) => [j.worker_job_id, j]));
  const gateById = new Map(gates.map((g) => [g.gate_id, g]));
  const nowMs = now.getTime();
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);

  const byState = (s) => tasks.filter((t) => t.state === s);
  const running = byState("RUNNING");
  const ready = byState("READY");
  const blocked = byState("BLOCKED_DEPENDENCY");
  const done = byState("DONE");
  const failed = tasks.filter((t) => FAILED_TASK.test(String(t.state)));
  const waitingHuman = tasks.filter((t) => t.state !== "READY" && WAITING_TASK.has(t.state));
  const doneTimes = done.map((t) => t.finished_at || t.updated_at).filter(Boolean);
  const doneToday = doneTimes.filter((iso) => ms(iso) >= dayStart.getTime()).length;
  const jobStarts = jobs.map((j) => j.started_at).filter(Boolean);

  const agentKey = (id) => {
    const a = agentsById.get(String(id || "").toLowerCase());
    return a ? String(a.SPECIALIST_ID).toLowerCase() : String(id || "").toLowerCase();
  };
  const workingAgentIds = new Set(running.map((t) => agentKey(t.assigned_permanent_ai_id)).filter(Boolean));
  const health = healthChecks(src, now);

  const { uptimePct, coveredSlots, expectedPasses, windowHours } = loopUptime(src, now);

  const mem = src.pc?.memory || null;

  const mt = src.michaelTime || null;
  const kpis = [
    {
      id: "agents",
      label: "Active agents",
      value: agents.length ? String(workingAgentIds.size) : "—",
      unit: agents.length ? `/ ${agents.length}` : "",
      sub: agents.length ? `${agents.filter((a) => /HEALTHY|READY/i.test(String(a.HEALTH_STATUS))).length} ready` : "Registry not loaded",
      spark: null,
    },
    {
      id: "running",
      label: "Running tasks",
      value: String(running.length),
      sub: `${ready.length} ready · ${blocked.length} blocked`,
      spark: bucketCounts(jobStarts, now, 14, DAY),
      sparkNote: "Worker starts per day, 14 days",
    },
    {
      id: "completed",
      label: "Completed tasks",
      value: String(done.length),
      sub: `+${doneToday} today`,
      spark: bucketCounts(doneTimes, now, 14, DAY),
      sparkNote: "Tasks done per day, 14 days",
    },
    {
      id: "uptime",
      label: "Loop uptime",
      value: uptimePct == null ? "—" : `${uptimePct}%`,
      sub: uptimePct == null ? "No doctor pass in 24h" : `${coveredSlots} of ${expectedPasses} slots ran, ${windowHours}h`,
      spark: src.passes.length ? bucketCounts(src.passes, now, 24, HOUR) : null,
      sparkNote: "Doctor passes per hour, 24h",
    },
    {
      id: "memory",
      label: "Memory usage",
      value: mem ? `${mem.usedPct}%` : "—",
      sub: mem ? `${mem.usedGb} / ${mem.totalGb} GB` : src.pc?.error ? `PC reading failed (${src.pc.error})` : "Reading the PC memory…",
      spark: src.pc?.memoryHistory?.length > 1 ? src.pc.memoryHistory : null,
      sparkNote: "PC memory, recent readings",
    },
    {
      id: "michael-time",
      label: "Your time on Rick",
      value: mt ? String(mt.today) : "—",
      unit: mt ? "min today" : "",
      sub: mt ? `${mt.avg7} min/day over ${mt.days.length} days · ${mt.yesterday} yesterday` : "No activity reading yet",
      spark: mt ? mt.days.map((d) => d.minutes) : null,
      sparkNote: "Michael minutes per day, 7 days",
    },
    {
      id: "health",
      label: "System health",
      value: health.pct == null ? "—" : `${health.pct}%`,
      sub: health.label,
      kind: health.kind,
      ring: health.pct,
    },
  ];

  const featuredIds = theme.featuredAgents.length
    ? theme.featuredAgents
    : agents.slice(0, 5).map((a) => String(a.SPECIALIST_ID).toLowerCase());
  const orchestration = featuredIds
    .map((id) => agentsById.get(id))
    .filter(Boolean)
    .map((a) => {
      const id = String(a.SPECIALIST_ID).toLowerCase();
      const mine = tasks.filter((t) => agentKey(t.assigned_permanent_ai_id) === id);
      const now1 = mine.find((t) => t.state === "RUNNING");
      const queued = mine.filter((t) => t.state === "READY").length;
      const status = now1 ? "Working" : queued ? "Queued" : /HEALTHY|READY/i.test(String(a.HEALTH_STATUS)) ? "Ready" : String(a.HEALTH_STATUS || "—");
      return {
        id,
        name: a.DISPLAY_NAME,
        role: a.ROLE,
        art: themeAgentArt(theme, id, agentArtFamily(id, a.ROLE)),
        status,
        statusKind: now1 ? "ok" : queued ? "info" : status === "Ready" ? "ok" : "warn",
        task: now1 ? now1.title : null,
        done: mine.filter((t) => t.state === "DONE").length,
        model: (a.PREFERRED_MODELS || [])[0] || null,
      };
    });

  const activeTasks = tasks
    .filter((t) => ACTIVE_TASK_ORDER.includes(t.state))
    .sort(
      (a, b) =>
        ACTIVE_TASK_ORDER.indexOf(a.state) - ACTIVE_TASK_ORDER.indexOf(b.state) ||
        (a.priority ?? 999) - (b.priority ?? 999),
    )
    .slice(0, 5)
    .map((t) => {
      const job = jobById.get(t.active_worker_job_id) || null;
      const gate = gateById.get(t.gate_id) || null;
      const progress = taskProgress(t, job, gate);
      return {
        id: t.task_id,
        title: t.title || t.roadmap_item,
        roadmapItem: t.roadmap_item,
        agent: agentName(agentsById, t.assigned_permanent_ai_id),
        state: t.state,
        ...progress,
        pr: gate?.pr_number || job?.result_metadata?.pr_number || null,
      };
    });

  const finished24 = jobs.filter((j) => ms(j.finished_at) != null && nowMs - ms(j.finished_at) <= DAY);
  const succeeded24 = finished24.filter((j) => j.state === "SUCCEEDED");
  const judged24 = finished24.filter((j) => j.state !== "CANCELLED");
  const durations = succeeded24
    .map((j) => ms(j.finished_at) - ms(j.started_at))
    .filter((d) => Number.isFinite(d) && d > 0);
  const performance = {
    completed24: doneTimes.filter((iso) => nowMs - ms(iso) <= DAY).length,
    successRate: judged24.length ? Math.round((succeeded24.length / judged24.length) * 100) : null,
    avgMinutes: durations.length
      ? Math.round(durations.reduce((s, d) => s + d, 0) / durations.length / 60000)
      : null,
    bars: bucketCounts(finished24.map((j) => j.finished_at), now, 6, 4 * HOUR),
  };

  const workflow = [
    { id: "running", label: "Running", n: running.length },
    { id: "waiting", label: "Waiting on you", n: waitingHuman.length },
    { id: "ready", label: "Ready", n: ready.length },
    { id: "blocked", label: "Blocked", n: blocked.length },
    { id: "done", label: "Completed", n: done.length },
    { id: "failed", label: "Failed", n: failed.length },
  ];

  const pendingGates = gates.filter((g) => g.status === "PENDING");
  const feed = buildFeed(src).slice(0, 6);
  const workerBusy = Boolean(src.worker?.active);

  return {
    theme,
    kpis,
    health,
    orchestration,
    agentCount: agents.length,
    teamCount: new Set(agents.map((a) => a.DOMAIN).filter(Boolean)).size,
    rick: {
      online: health.heartbeatFresh === true && !src.killSwitch,
      paused: Boolean(src.killSwitch),
      chatStatus: src.chat?.status || "UNKNOWN",
      chatModel: src.chatModel,
      models: [
        { role: "Chat", name: src.chatModel, provider: CHAT_MODEL_PROVIDER },
        { role: "Workers", name: WORKER_MODEL.label, provider: WORKER_MODEL.provider },
        { role: "Supervisor", name: src.supervisorModel, provider: "OpenAI" },
      ],
      currentTask: src.worker?.active?.taskName || null,
    },
    performance,
    workflow,
    activeTasks,
    feed,
    approvalsPending: pendingGates.length,
    killSwitch: Boolean(src.killSwitch),
    canLaunch: !src.killSwitch && !workerBusy && ready.length > 0,
    launchBlockedReason: src.killSwitch
      ? "Rick is paused"
      : workerBusy
        ? "A worker is already running"
        : ready.length
          ? null
          : "No task is ready",
    status: {
      label: health.kind === "ok" ? "All systems operational" : health.label === "—" ? "Status unknown" : health.label,
      detail: health.urgentText,
      kind: health.kind,
      uptimePct,
      activeAgents: workingAgentIds.size,
      agentTotal: agents.length,
      running: running.length,
      memoryPct: mem ? mem.usedPct : null,
      gpuPct: src.pc?.gpu ?? null,
      spark: src.passes.length ? bucketCounts(src.passes, now, 24, HOUR) : null,
    },
  };
}
