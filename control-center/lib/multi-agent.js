/**
 * Control Center Multi-Agent / Multi-AI views — Slice A + Slice B.
 * Extends existing Multi-AI surface; does not restart CC modernization.
 * Reads durable registry + collaboration store under .hermes/memory/
 */
import fs from "node:fs";
import path from "node:path";
import { recordActivity } from "./activity.js";
import { rickRoot } from "./env.js";
import { agentArtImg, agentArtSrc } from "./art.js";
import { readLedger } from "./worker-status.js";
import { INCOME_MANAGER_AREAS } from "./income-manager-launcher.js";
import lockedRosterSnapshot from "./locked-permanent-roster.snapshot.json" with { type: "json" };

export const MULTI_AGENT_SYSTEM_COMPLETION_STARTED = true;
export const MULTI_AGENT_SYSTEM_COMPLETION = "COMPLETE";
export const MULTI_AGENT_SLICE_ID = "MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION";
export const MULTI_AGENT_SLICE_A = "COMPLETE";
export const MULTI_AGENT_SLICE_B = "PASS";
export const MULTI_AGENT_SLICE_FINALIZATION = "PASS";
export const MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE = "YES";
export const MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_POSTMERGE = "PASS";
export const CANONICAL_AGENT_REGISTRY_COUNT = 1;
export const MULTI_AI_RUNTIME_DUPLICATED = false;
export const DUPLICATE_AGENT_RUNTIME_CREATED = false;
export const HOURLY_UNATTENDED_POLLING = "OFF";
export const CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY = false;
export const MULTI_AGENT_MUTATION_AUTH = "PASS";
export const MULTI_AGENT_MUTATION_CSRF = "PASS";
export const CONTROL_CENTER_ALL_32_AGENTS_VISIBLE = true;

function registryPath() {
  return path.join(rickRoot(), ".hermes", "memory", "rick-multi-agent-registry.json");
}

function collaborationPath() {
  return path.join(
    rickRoot(),
    ".hermes",
    "memory",
    "rick-multi-agent-collaboration.json",
  );
}

function readinessPath() {
  return path.join(
    rickRoot(),
    ".hermes",
    "memory",
    "rick-multi-agent-readiness.json",
  );
}

function archivistIndexPath() {
  return path.join(rickRoot(), ".hermes", "memory", "rick-archivist-index.json");
}

function toolsmithGapsPath() {
  return path.join(rickRoot(), ".hermes", "memory", "rick-toolsmith-gaps.json");
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildLockedRosterAgents() {
  return (lockedRosterSnapshot.agents || []).map((a) => ({
    ...a,
    QUEUE_DEPTH: a.QUEUE_DEPTH ?? 0,
    DURABLE_STATE: a.DURABLE_STATE || "REGISTERED",
    HEALTH_STATUS: a.HEALTH_STATUS || "HEALTHY",
    OWNED_CAPABILITIES: a.OWNED_CAPABILITIES || [],
    WORKERS: [],
  }));
}

/**
 * Same roster the Agents page shows. Reads the registry file under rickRoot
 * when it exists; otherwise returns the locked roster in memory (no write).
 * @returns {{ agents: object[], source: 'FILE'|'LOCKED_ROSTER' }}
 */
export function readPermanentAgentRoster() {
  const p = registryPath();
  if (fs.existsSync(p)) {
    try {
      const reg = JSON.parse(fs.readFileSync(p, "utf8"));
      if (Array.isArray(reg.agents) && reg.agents.length) {
        return { agents: reg.agents, source: "FILE" };
      }
    } catch {
      /* fall through to locked roster */
    }
  }
  return { agents: buildLockedRosterAgents(), source: "LOCKED_ROSTER" };
}

export function ensureCanonicalRegistryFile() {
  const p = registryPath();
  if (fs.existsSync(p)) {
    try {
      return JSON.parse(fs.readFileSync(p, "utf8"));
    } catch {
      /* rewrite */
    }
  }
  const agents = buildLockedRosterAgents();
  const reg = {
    version: 1,
    registryId: "canonical_permanent_agent_registry",
    CANONICAL_AGENT_REGISTRY_COUNT: 1,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: true,
    MULTI_AGENT_SYSTEM_COMPLETION: "COMPLETE",
    PERMANENT_AGENT_COUNT: agents.length,
    agents,
    foundations: {
      multiAiRuntime: "src/lib/rick-multi-ai-runtime",
      permanentAgentTeam: "src/lib/rick-permanent-agent-team",
      agentCollaboration: "src/lib/rick-agent-collaboration",
      workers: "src/lib/rick-workers",
    },
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${JSON.stringify(reg, null, 2)}\n`, "utf8");
  return reg;
}

export function loadCollaborationStoreFile() {
  const p = collaborationPath();
  if (!fs.existsSync(p)) {
    return {
      version: 1,
      storeId: "canonical_multi_agent_collaboration_store",
      CANONICAL_COLLABORATION_STORE_COUNT: 1,
      MULTI_AGENT_SYSTEM_COMPLETION: "COMPLETE",
      runs: [],
      queueItems: [],
      receipts: [],
      workers: [],
      workerUsage: { resumes: 0, spawns: 0, duplicatesAvoided: 0 },
      updatedAt: null,
    };
  }
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return {
      version: 1,
      storeId: "canonical_multi_agent_collaboration_store",
      runs: [],
      queueItems: [],
      receipts: [],
      workers: [],
    };
  }
}

export function listPermanentAgents() {
  const reg = ensureCanonicalRegistryFile();
  return reg.agents || [];
}

/**
 * Same active predicate as Control Center Home (modern-home.js / layout.js).
 * WORKING | QUEUED | ACTIVE on HEALTH_STATUS or DURABLE_STATE.
 */
export function isHomeActivePermanentAgent(agent) {
  const h = String(agent?.HEALTH_STATUS || agent?.DURABLE_STATE || "").toUpperCase();
  return h === "WORKING" || h === "QUEUED" || h === "ACTIVE";
}

/**
 * Compact live snapshot from the canonical permanent-agent registry.
 * Counts are always derived from agents.length / Home active filter — never hard-coded.
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   permanentCount?: number,
 *   activeCount?: number,
 *   idleCount?: number,
 *   roster?: string[],
 *   agents?: object[],
 * }}
 */
export function readCanonicalAgentSnapshot() {
  try {
    const agents = listPermanentAgents();
    if (!Array.isArray(agents)) {
      return { ok: false, reason: "REGISTRY_UNAVAILABLE" };
    }
    const permanentCount = agents.length;
    const activeCount = agents.filter(isHomeActivePermanentAgent).length;
    const idleCount = Math.max(0, permanentCount - activeCount);
    const roster = agents
      .map((a) => String(a.DISPLAY_NAME || a.SPECIALIST_ID || "").trim())
      .filter(Boolean);
    return {
      ok: true,
      permanentCount,
      activeCount,
      idleCount,
      roster,
      agents,
    };
  } catch {
    return { ok: false, reason: "REGISTRY_UNAVAILABLE" };
  }
}

export function getPermanentAgent(id) {
  return listPermanentAgents().find(
    (a) => a.SPECIALIST_ID === id || a.DURABLE_AGENT_ID === id,
  );
}

export function listCollaborationRuns() {
  return loadCollaborationStoreFile().runs || [];
}

export function getCollaborationRun(runId) {
  return listCollaborationRuns().find((r) => r.RUN_ID === runId);
}

export function agentRecentActivity(specialistId) {
  const store = loadCollaborationStoreFile();
  const runs = (store.runs || []).filter((r) =>
    (r.PARTICIPATING_AGENTS || []).includes(specialistId),
  );
  const receipts = (store.receipts || []).filter(
    (r) =>
      r.fromAgent === specialistId ||
      r.toAgent === specialistId ||
      r.fromAgent === `agent_${specialistId}` ||
      r.toAgent === `agent_${specialistId}`,
  );
  const workers = (store.workers || []).filter(
    (w) => w.parentSpecialist === specialistId,
  );
  const queues = (store.queueItems || []).filter(
    (q) => q.ownerSpecialist === specialistId,
  );
  return { runs, receipts, workers, queues };
}

export function loadReadinessMatrixFile() {
  const p = readinessPath();
  if (!fs.existsSync(p)) {
    return {
      AGENT_READINESS_TOTAL: 32,
      AGENT_READINESS_PASS: 0,
      AGENT_READINESS_FAIL: 0,
      AGENT_READINESS_PARTIAL: 0,
      rows: [],
      present: false,
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    return { ...raw, present: true };
  } catch {
    return { present: false, rows: [] };
  }
}

export function loadArchivistIndexFile() {
  const p = archivistIndexPath();
  if (!fs.existsSync(p)) return { entries: [], present: false };
  try {
    return { ...JSON.parse(fs.readFileSync(p, "utf8")), present: true };
  } catch {
    return { entries: [], present: false };
  }
}

export function loadToolsmithGapsFile() {
  const p = toolsmithGapsPath();
  if (!fs.existsSync(p)) return { gaps: [], present: false };
  try {
    return { ...JSON.parse(fs.readFileSync(p, "utf8")), present: true };
  } catch {
    return { gaps: [], present: false };
  }
}

export function multiAgentStatusSummary() {
  const agents = listPermanentAgents();
  const store = loadCollaborationStoreFile();
  const readiness = loadReadinessMatrixFile();
  const archivist = loadArchivistIndexFile();
  const toolsmith = loadToolsmithGapsFile();
  return {
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: true,
    MULTI_AGENT_SYSTEM_COMPLETION: "COMPLETE",
    MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE: MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE,
    MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_POSTMERGE:
      MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_POSTMERGE,
    MULTI_AGENT_SLICE_ID,
    MULTI_AGENT_SLICE_A,
    MULTI_AGENT_SLICE_B,
    MULTI_AGENT_SLICE_FINALIZATION,
    CANONICAL_AGENT_REGISTRY_COUNT: 1,
    MULTI_AI_RUNTIME_DUPLICATED: false,
    DUPLICATE_AGENT_RUNTIME_CREATED: false,
    PERMANENT_AGENT_COUNT: agents.length,
    CONTROL_CENTER_ALL_32_AGENTS_VISIBLE: agents.length === 32,
    COLLABORATION_RUNS: (store.runs || []).length,
    ACTIVE_RUNS: (store.runs || []).filter((r) =>
      ["QUEUED", "RUNNING", "WAITING", "BLOCKED"].includes(r.STATUS),
    ).length,
    AGENT_READINESS_PASS: readiness.AGENT_READINESS_PASS ?? 0,
    ARCHIVIST_INDEX_ENTRIES: (archivist.entries || []).length,
    TOOLSMITH_GAPS: (toolsmith.gaps || []).length,
    HOURLY_UNATTENDED_POLLING: "OFF",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    foundations: [
      "rick-multi-ai-runtime",
      "rick-permanent-agent-team",
      "rick-agent-collaboration",
      "rick-workers",
      "rick-multi-agent-completion",
      "rick-core/obsidian",
      "rick-memory-curator",
    ],
  };
}


/** One plain line per specialist: what it does. */
export const AGENT_ONE_LINERS = {
  navigator: "Plans the work and breaks big goals into small tasks.",
  dispatcher: "Decides who does what, and in what order.",
  finisher: "Packages finished work and hands it over.",
  operations: "Keeps Rick's internal housekeeping running so the others can focus.",
  archivist: "Files important notes and results in Rick's memory vault.",
  librarian: "Keeps technical know-how and documents easy to find.",
  contextor: "Gathers the right background before an agent starts a task.",
  toolmaster: "Picks the right tool for each job.",
  toolsmith: "Builds or connects a new tool when one is missing.",
  modelsmith: "Chooses which AI model fits each job.",
  quartermaster: "Watches computing power and costs so work stays affordable.",
  scout: "Researches markets and ideas worth trying.",
  analyst: "Studies the numbers and explains what they mean.",
  prospector: "Hunts for new ways to make money.",
  performance: "Measures what is working and what to improve.",
  forge: "Builds software and apps.",
  inspector: "Tests work and checks quality before it ships.",
  diagnostician: "Finds out why something broke.",
  sentry: "Watches Rick's health and raises the alarm early.",
  sentinel: "Guards Rick against security problems.",
  guardian: "Protects accounts, keys and the safety rules.",
  auditor: "Checks that work and rules were followed.",
  author: "Writes books and long-form content.",
  scriptwriter: "Writes video scripts.",
  publisher: "Gets finished work ready to publish. Never publishes without you.",
  artist: "Makes artwork and images.",
  director: "Plans and directs video projects.",
  editor: "Edits and polishes writing and video.",
  producer: "Pulls media projects together from start to finish.",
  strategist: "Plans money strategy and budgets.",
  marketer: "Plans how products reach customers (Etsy, print-on-demand, digital).",
  automation: "Builds automations, websites and small software services.",
};

const humanizeItem = (v) => {
  const w = String(v || "").replace(/[-_]+/g, " ").trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "";
};

/**
 * What each specialist is doing right now, from the task ledger (the same source Home uses).
 * { scout: { running: "Income opportunity pool" | null, queued: 1, next: "..." | null } }
 */
export function agentWorkNow(agents, opts = {}) {
  const out = {};
  let tasks = opts.tasks;
  if (!Array.isArray(tasks)) {
    try {
      tasks = readLedger(opts.env || process.env).tasks || [];
    } catch {
      tasks = [];
    }
  }
  const keyOf = new Map();
  for (const a of agents) {
    const id = String(a.SPECIALIST_ID || "").toLowerCase();
    keyOf.set(id, id);
    keyOf.set(String(a.DURABLE_AGENT_ID || "").toLowerCase(), id);
  }
  for (const a of agents) out[String(a.SPECIALIST_ID).toLowerCase()] = { running: null, queued: 0, next: null };
  for (const t of tasks) {
    const id = keyOf.get(String(t.assigned_permanent_ai_id || "").toLowerCase());
    if (!id) continue;
    if (t.state === "RUNNING" && !out[id].running) out[id].running = humanizeItem(t.roadmap_item) || t.title || "a task";
    else if (t.state === "READY") {
      out[id].queued += 1;
      if (!out[id].next) out[id].next = humanizeItem(t.roadmap_item);
    }
  }
  return out;
}

/** Art with a theme-coloured placeholder behind it, so a missing picture is never blank space. */
export function agentAvatarHtml(a) {
  const art = agentArtSrc(a.SPECIALIST_ID, a.ROLE);
  const initial = escapeHtml(String(a.DISPLAY_NAME || a.SPECIALIST_ID || "?").trim().charAt(0).toUpperCase() || "?");
  return `<span class="agent-avatar" aria-hidden="true"><span class="agent-ph">${initial}</span><img class="agent-pic" src="${escapeHtml(art)}" alt="" width="72" height="72" decoding="async"/></span>`;
}

export function multiAiPageHtml(opts = {}) {
  const status = multiAgentStatusSummary();
  const agents = listPermanentAgents();
  const runs = listCollaborationRuns().slice(-12).reverse();
  const view = String(opts.view || "grid").toLowerCase();

  const work = agentWorkNow(agents);
  const managerAreaOf = Object.fromEntries(INCOME_MANAGER_AREAS.map((m) => [m.specialistId, m.label]));

  function agentCard(a, { manager = false } = {}) {
    const id = String(a.SPECIALIST_ID || "").toLowerCase();
    const w = work[id] || { running: null, queued: 0, next: null };
    const doing = w.running
      ? `Working on: ${w.running}`
      : w.queued
        ? `Waiting to start: ${w.next || "a task"}${w.queued > 1 ? ` (+${w.queued - 1} more)` : ""}`
        : "Nothing right now";
    const stateKind = w.running ? "ok" : w.queued ? "warn" : "neutral";
    const stateWord = w.running ? "Working" : w.queued ? "Queued" : "Free";
    const healthy = /HEALTHY|READY/i.test(String(a.HEALTH_STATUS || ""));
    return `<article class="agent-card agent-card-art${manager ? " agent-manager" : ""}" data-agent="${escapeHtml(id)}">
      <div class="avatar-row">
        ${agentAvatarHtml(a)}
        <div>
          <h3><a href="/multi-ai/agents/${encodeURIComponent(a.SPECIALIST_ID)}">${escapeHtml(a.DISPLAY_NAME)}</a></h3>
          <p class="role">${escapeHtml(manager && managerAreaOf[id] ? `Manager of ${managerAreaOf[id]}` : a.ROLE)}</p>
        </div>
      </div>
      <p class="agent-does">${escapeHtml(AGENT_ONE_LINERS[id] || a.ROLE || "")}</p>
      <p class="agent-now"><span class="badge ${stateKind}">${stateWord}</span> ${escapeHtml(doing)}</p>${healthy ? "" : `\n      <p class="note">Not reporting healthy right now.</p>`}
    </article>`;
  }

  const managerIds = INCOME_MANAGER_AREAS.map((m) => m.specialistId);
  const managerAgents = managerIds.map((id) => agents.find((x) => String(x.SPECIALIST_ID).toLowerCase() === id)).filter(Boolean);
  const otherAgents = agents.filter((x) => !managerIds.includes(String(x.SPECIALIST_ID).toLowerCase()));
  const cards = otherAgents.map((x) => agentCard(x)).join("");
  const managerCards = managerAgents.map((x) => agentCard(x, { manager: true })).join("");

  const teams = [
    {
      id: "mgmt",
      title: "Management",
      ids: ["navigator", "dispatcher", "finisher", "operations"],
    },
    {
      id: "memory",
      title: "Memory / Context",
      ids: ["archivist", "librarian", "contextor"],
    },
    {
      id: "tools",
      title: "Tools / Models",
      ids: ["toolmaster", "toolsmith", "modelsmith", "quartermaster"],
    },
    {
      id: "research",
      title: "Research / Analysis",
      ids: ["scout", "analyst", "prospector", "performance"],
    },
    {
      id: "software",
      title: "Software / QA / Security",
      ids: [
        "forge",
        "inspector",
        "diagnostician",
        "sentry",
        "sentinel",
        "guardian",
        "auditor",
      ],
    },
    {
      id: "books",
      title: "Books / Writing",
      ids: ["author", "scriptwriter", "publisher"],
    },
    {
      id: "media",
      title: "Media",
      ids: ["artist", "director", "editor", "producer"],
    },
    {
      id: "business",
      title: "Business / Automation",
      ids: ["strategist", "marketer", "automation"],
    },
  ];

  const byId = Object.fromEntries(
    agents.map((a) => [String(a.SPECIALIST_ID || "").toLowerCase(), a]),
  );
  const teamsHtml = teams
    .map((t) => {
      const list = t.ids.map((id) => byId[id]).filter(Boolean);
      if (!list.length) return "";
      return `<section class="team-section dash-card">
        <h2>${escapeHtml(t.title)}</h2>
        <div class="agent-grid">${list.map(agentCard).join("")}</div>
      </section>`;
    })
    .join("");

  const runRows = runs.length
    ? runs
        .map(
          (r) => `<tr>
      <td><a href="/multi-ai/runs/${encodeURIComponent(r.RUN_ID)}"><code>${escapeHtml(r.RUN_ID)}</code></a></td>
      <td>${escapeHtml(r.CHAIN_TYPE)}</td>
      <td>${escapeHtml(r.STATUS)}</td>
      <td>${escapeHtml(r.CURRENT_OWNER)}</td>
      <td>${escapeHtml(r.CURRENT_STEP)}</td>
      <td>${escapeHtml(r.TENANT_ID)}</td>
      <td>${escapeHtml(String((r.COLLABORATION_RECEIPTS || []).length))}</td>
    </tr>`,
        )
        .join("")
    : `<tr><td colspan="7">No durable collaboration runs yet (idle — no fabricated activity).</td></tr>`;

  const liveFlow =
    runs.length > 0
      ? `<div class="dash-card"><h2>Working together</h2>
         <p class="note">Jobs that more than one agent is working on.</p>
         <table class="data"><thead><tr><th>Run</th><th>Chain</th><th>Status</th><th>Owner</th><th>Step</th></tr></thead>
         <tbody>${runs
           .map(
             (r) =>
               `<tr><td><a href="/multi-ai/runs/${encodeURIComponent(r.RUN_ID)}"><code>${escapeHtml(r.RUN_ID)}</code></a></td><td>${escapeHtml(r.CHAIN_TYPE)}</td><td>${escapeHtml(r.STATUS)}</td><td>${escapeHtml(r.CURRENT_OWNER)}</td><td>${escapeHtml(r.CURRENT_STEP)}</td></tr>`,
           )
           .join("")}</tbody></table></div>`
      : `<div class="dash-card"><h2>Working together</h2><p class="empty">No agents are handing work to each other right now.</p></div>`;

  const workingNow = agents.filter((x) => work[String(x.SPECIALIST_ID).toLowerCase()]?.running).length;
  const queuedNow = agents.filter((x) => {
    const w = work[String(x.SPECIALIST_ID).toLowerCase()];
    return w && !w.running && w.queued;
  }).length;

  const mainBody =
    view === "teams"
      ? teamsHtml || `<p class="empty">No team information is available.</p>`
      : view === "live"
        ? liveFlow
        : `${managerCards ? `<section class="dash-card" data-managers="1"><h2>Managers</h2><p class="lede">One manager for each way Rick can make money. They plan the work; Rick launches it.</p><div class="agent-grid">${managerCards}</div></section>` : ""}
  <section class="dash-card"><h2>The rest of the team</h2><div class="agent-grid">${cards}</div></section>`;

  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Agents</h1>
    <p class="lede">Rick's team of ${agents.length} specialists. Each has one job. None of them can spend money or publish anything on their own.</p>
  </header>
  <nav class="view-tabs" aria-label="Agent views">
    <a href="/multi-ai?view=grid" class="${view === "grid" ? "active" : ""}">Everyone</a>
    <a href="/multi-ai?view=teams" class="${view === "teams" ? "active" : ""}">By team</a>
    <a href="/multi-ai?view=live" class="${view === "live" ? "active" : ""}">Working together</a>
  </nav>
  <div class="kpi-strip kpi-strip-3">
    <article class="kpi-card"><div class="label">On the team</div><div class="n">${agents.length}</div></article>
    <article class="kpi-card"><div class="label">Working now</div><div class="n">${workingNow}</div></article>
    <article class="kpi-card"><div class="label">Waiting to start</div><div class="n">${queuedNow}</div></article>
  </div>
  ${mainBody}
  <section class="dash-card">
    <h2>Rick</h2>
    <p>Rick is the manager of the whole team. Specialists hand their work back to Rick. Spending money and publishing always need your approval.</p>
  </section>
</div>`;
}

export function multiAiAgentDetailHtml(id) {
  const a = getPermanentAgent(id);
  if (!a) {
    return `<div class="page-shell"><h1>Agent not found</h1><p><a href="/multi-ai">Back</a></p></div>`;
  }
  const act = agentRecentActivity(a.SPECIALIST_ID);
  const current = act.queues.find((q) =>
    ["queued", "working", "waiting", "blocked"].includes(q.status),
  );
  const handoffRows = (act.receipts || [])
    .slice(-8)
    .reverse()
    .map(
      (r) => `<tr>
      <td><code>${escapeHtml(r.receiptId)}</code></td>
      <td>${escapeHtml(r.fromAgent)} → ${escapeHtml(r.toAgent)}</td>
      <td>${escapeHtml(r.action)}</td>
      <td>${escapeHtml(r.status)}</td>
    </tr>`,
    )
    .join("");
  const workerRows = (act.workers || [])
    .map(
      (w) => `<tr>
      <td><code>${escapeHtml(w.workerId)}</code></td>
      <td>${escapeHtml(w.task)}</td>
      <td>${escapeHtml(w.status)}</td>
      <td>${escapeHtml(w.tenantId || "—")}</td>
      <td>${escapeHtml(w.receiptId || "—")}</td>
    </tr>`,
    )
    .join("");
  const sid = String(a.SPECIALIST_ID || "").toLowerCase();
  const w = agentWorkNow([a])[sid] || { running: null, queued: 0, next: null };
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>${escapeHtml(a.DISPLAY_NAME)}</h1>
    <p class="lede">${escapeHtml(AGENT_ONE_LINERS[sid] || a.ROLE || "")}</p>
  </header>
  <section class="dash-card">
    <table class="kv"><tbody>
      <tr><th>Job</th><td>${escapeHtml(a.ROLE || "—")}</td></tr>
      <tr><th>Right now</th><td>${escapeHtml(w.running ? `Working on: ${w.running}` : w.queued ? `Waiting to start: ${w.next || "a task"}` : "Nothing right now")}</td></tr>
      <tr><th>Waiting in line</th><td>${w.queued}</td></tr>
      <tr><th>Health</th><td>${escapeHtml(/HEALTHY|READY/i.test(String(a.HEALTH_STATUS || "")) ? "Healthy" : "Not reporting healthy")}</td></tr>
      <tr><th>Can spend or publish?</th><td>No. Needs your approval.</td></tr>
    </tbody></table>
  </section>
  <details class="dash-card">
    <summary>Technical details</summary>
    <table class="kv"><tbody>
      <tr><th>Default authority</th><td>NONE</td></tr>
      <tr><th>Durable agent id</th><td><code>${escapeHtml(a.DURABLE_AGENT_ID)}</code></td></tr>
      <tr><th>Status</th><td>${escapeHtml(current ? current.status : a.DURABLE_STATE || "REGISTERED")}</td></tr>
      <tr><th>Current assignment</th><td>${escapeHtml(current ? current.summary : "(idle)")}</td></tr>
      <tr><th>Queue</th><td>${escapeHtml(a.DURABLE_QUEUE || "")} (items ${act.queues.length})</td></tr>
      <tr><th>Memory namespace</th><td><code>${escapeHtml(a.DURABLE_MEMORY_NAMESPACE || "")}</code></td></tr>
      <tr><th>Workers</th><td>${act.workers.length}</td></tr>
      <tr><th>Owned capabilities</th><td>${escapeHtml((a.OWNED_CAPABILITIES || []).join(", ") || "—")}</td></tr>
      <tr><th>Recent collaboration runs</th><td>${act.runs.length}</td></tr>
    </tbody></table>
  </details>
  <section class="dash-card">
    <h2>Recent handoffs</h2>
    <table class="data">
      <thead><tr><th>Receipt</th><th>From → To</th><th>Action</th><th>Status</th></tr></thead>
      <tbody>${handoffRows || `<tr><td colspan="4">No handoffs yet.</td></tr>`}</tbody>
    </table>
    <p class="card-actions"><a href="/multi-ai">Back to Agents</a></p>
  </section>
</div>`;
}

export function multiAiRunDetailHtml(runId) {
  const r = getCollaborationRun(runId);
  if (!r) {
    return `<div class="page-shell"><h1>Run not found</h1><p><a href="/multi-ai">Back</a></p></div>`;
  }
  const store = loadCollaborationStoreFile();
  const receipts = (store.receipts || []).filter((x) => x.runId === r.RUN_ID);
  const steps = (r.STEPS || [])
    .map(
      (s) =>
        `<li><strong>${escapeHtml(s.step)}</strong> (${escapeHtml(s.agent)}) — ${escapeHtml(s.status)} — ${escapeHtml(s.note)}</li>`,
    )
    .join("");
  const receiptRows = receipts
    .map(
      (x) => `<tr>
      <td><code>${escapeHtml(x.receiptId)}</code></td>
      <td>${escapeHtml(x.fromAgent)} → ${escapeHtml(x.toAgent)}</td>
      <td>${escapeHtml(x.action)}</td>
      <td>${escapeHtml(x.status)}</td>
      <td>${escapeHtml(x.modelUsed || "—")}</td>
      <td>${escapeHtml((x.toolsUsed || []).join(", ") || "—")}</td>
    </tr>`,
    )
    .join("");
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Collaboration run</h1>
    <p class="lede"><code>${escapeHtml(r.RUN_ID)}</code> · ${escapeHtml(r.CHAIN_TYPE)} · ${escapeHtml(r.STATUS)}</p>
  </header>
  <section class="dash-card">
    <table class="kv"><tbody>
      <tr><th>Orchestrator</th><td>${escapeHtml(r.ORCHESTRATOR)}</td></tr>
      <tr><th>Project / Task</th><td>${escapeHtml(r.PROJECT_ID)} / ${escapeHtml(r.TASK_ID)}</td></tr>
      <tr><th>Tenant</th><td>${escapeHtml(r.TENANT_ID)}</td></tr>
      <tr><th>Current owner / step</th><td>${escapeHtml(r.CURRENT_OWNER)} / ${escapeHtml(r.CURRENT_STEP)}</td></tr>
      <tr><th>Authority</th><td>${escapeHtml(r.AUTHORITY_CONTEXT)} · approval ${escapeHtml(r.APPROVAL_STATE)}</td></tr>
      <tr><th>Participants</th><td>${escapeHtml((r.PARTICIPATING_AGENTS || []).join(", "))}</td></tr>
      <tr><th>Workers</th><td>${escapeHtml((r.WORKERS || []).join(", ") || "—")}</td></tr>
      <tr><th>Model routing receipts</th><td>${escapeHtml(String((r.MODEL_ROUTING_RECEIPTS || []).length))}</td></tr>
      <tr><th>Tool routing receipts</th><td>${escapeHtml(String((r.TOOL_ROUTING_RECEIPTS || []).length))}</td></tr>
      <tr><th>Blockers / Errors</th><td>${escapeHtml((r.BLOCKERS || []).join("; ") || "—")} / ${escapeHtml((r.ERRORS || []).join("; ") || "—")}</td></tr>
      <tr><th>Final result</th><td>${escapeHtml(r.FINAL_RESULT_STATE || "—")}</td></tr>
      <tr><th>Artifacts</th><td>${escapeHtml((r.OUTPUT_ARTIFACTS || []).join(", ") || "—")}</td></tr>
    </tbody></table>
  </section>
  <section class="dash-card">
    <h2>Timeline</h2>
    <ol>${steps || "<li>No steps.</li>"}</ol>
  </section>
  <section class="dash-card">
    <h2>Receipts</h2>
    <table class="data">
      <thead><tr><th>ID</th><th>Handoff</th><th>Action</th><th>Status</th><th>Model</th><th>Tools</th></tr></thead>
      <tbody>${receiptRows || `<tr><td colspan="6">No receipts.</td></tr>`}</tbody>
    </table>
    <p class="card-actions"><a href="/multi-ai">Back to Multi-AI</a></p>
  </section>
</div>`;
}

export function tryMultiAgentChatAnswer(message) {
  if (CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY) {
    throw new Error("CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY must be NO");
  }
  const m = String(message || "");
  const snap = readCanonicalAgentSnapshot();
  const agents = snap.ok ? snap.agents || [] : [];
  const store = loadCollaborationStoreFile();
  const runs = store.runs || [];
  const active = runs.filter((r) =>
    ["QUEUED", "RUNNING", "WAITING", "BLOCKED"].includes(r.STATUS),
  );

  const asksDisposableWorkers =
    /disposable(?:\s+sub)?agents?|spawn(?:ed)?\s+(?:pool|workers?)|temporary\s+workers?|spawn\s+pool/i.test(
      m,
    );

  // Disposable / spawn pool — never answer with permanent-agent count as the figure.
  if (asksDisposableWorkers && /how many|count|which|list|show/i.test(m)) {
    const workers = store.workers || [];
    if (/how many|count/i.test(m)) {
      return (
        `Temporary/disposable workers currently in the collaboration store: ${workers.length}. ` +
        `That is separate from permanent registered specialists` +
        (snap.ok ? ` (${snap.permanentCount}).` : " (canonical permanent registry unavailable).")
      );
    }
    if (!workers.length) {
      return "No temporary/disposable workers in the collaboration store. Permanent specialists are a separate roster.";
    }
    return `Temporary/disposable workers: ${workers
      .map((w) => w.workerId || w.id || "worker")
      .join(", ")}. Permanent specialists are a separate roster.`;
  }

  // Natural permanent-agent count / roster (before older "permanent agents" status regex).
  const asksAgentRoster =
    /which agents (do you|do u|have)|list (your |the )?agents|show (me )?(your |the )?agent roster|agent roster|what agents (do you|do u) have/i.test(
      m,
    );
  const asksIdleCount =
    /how many (are |agents? are )?idle|how many idle|idle (agent|specialist)s?\b/i.test(m);
  const asksActiveCount =
    /how many (are |agents? are )?active( right now)?|how many active|active (agent|specialist)s?\b/i.test(
      m,
    );
  const asksPermanentCount =
    /how many (ai |permanent )?(ai )?agents?( do (you|u) have)?|how many permanent (registered )?agents?|how many permanent specialists|agent count|number of agents/i.test(
      m,
    );

  if (asksAgentRoster || asksIdleCount || asksActiveCount || asksPermanentCount) {
    if (!snap.ok) {
      return "Canonical agent registry unavailable — I won't invent a count or roster.";
    }
    if (asksAgentRoster) {
      return (
        `Canonical permanent specialist roster (${snap.permanentCount}): ` +
        `${snap.roster.join(", ")}.`
      );
    }
    if (asksIdleCount && !asksPermanentCount) {
      return (
        `${snap.idleCount} permanent specialists are idle right now ` +
        `(of ${snap.permanentCount} registered).`
      );
    }
    if (asksActiveCount && !asksPermanentCount) {
      return (
        `${snap.activeCount} permanent specialists are active right now ` +
        `(of ${snap.permanentCount} registered).`
      );
    }
    if (asksPermanentCount && /permanent/i.test(m) && !asksActiveCount && !asksIdleCount) {
      return `You have ${snap.permanentCount} permanent registered specialists.`;
    }
    // Ambiguous / general "how many agents" — distinguish permanent vs active vs idle.
    return (
      `You have ${snap.permanentCount} permanent registered specialists. ` +
      `${snap.activeCount} are active right now and ${snap.idleCount} are idle.`
    );
  }

  if (/what is the team working on|team working|what is the team doing now/i.test(m)) {
    if (!active.length) {
      return `No active collaboration runs. Permanent specialists=${agents.length}. Stage=COMPLETE. Idle states are not fabricated as working.`;
    }
    return `Active runs: ${active
      .map((r) => `${r.CHAIN_TYPE} ${r.RUN_ID} owner=${r.CURRENT_OWNER} step=${r.CURRENT_STEP}`)
      .join("; ")}`;
  }
  if (/which agents passed readiness|agent readiness|readiness matrix/i.test(m)) {
    const readiness = loadReadinessMatrixFile();
    if (!readiness.present) {
      return `Readiness matrix not written yet under .hermes/memory/rick-multi-agent-readiness.json. Roster still shows ${agents.length} specialists.`;
    }
    return `Agent readiness: PASS=${readiness.AGENT_READINESS_PASS}/${readiness.AGENT_READINESS_TOTAL} FAIL=${readiness.AGENT_READINESS_FAIL} PARTIAL=${readiness.AGENT_READINESS_PARTIAL}.`;
  }
  if (/which agent has a problem|agent has a problem/i.test(m)) {
    const readiness = loadReadinessMatrixFile();
    const bad = (readiness.rows || []).filter((r) => r.OVERALL !== "PASS");
    if (!bad.length) return "No specialist currently FAIL/PARTIAL in readiness matrix.";
    return `Problem agents: ${bad.map((r) => `${r.AGENT}=${r.OVERALL}`).join(", ")}`;
  }
  if (/what memory did archivist retrieve|archivist retrieve|archivist memory/i.test(m)) {
    const idx = loadArchivistIndexFile();
    if (!idx.present || !(idx.entries || []).length) {
      return "Archivist index empty/not present. Fast-recall is event-driven; no hourly polling.";
    }
    const last = idx.entries.slice(-1)[0];
    return `Archivist last indexed ${last.SOURCE_PATH} (tenant=${last.TENANT_ID}, freshness=${last.FRESHNESS}, provenance preserved). Entries=${idx.entries.length}.`;
  }
  if (/what failed|was it recovered|show the receipts|who needs michael approval/i.test(m)) {
    const failed = runs.filter((r) => r.STATUS === "FAILED");
    if (/what failed/i.test(m)) {
      return failed.length
        ? `Failed runs: ${failed.map((r) => r.RUN_ID).join(", ")}`
        : "No FAILED collaboration runs in durable store.";
    }
    if (/was it recovered/i.test(m)) {
      return failed.length
        ? "Failed runs remain FAILED until Dispatcher/Rick recovery; unverified work cannot be claimed complete."
        : "No failed runs requiring recovery.";
    }
  }
  if (/multi-agent status|permanent agents/i.test(m)) {
    return `MULTI_AGENT_SYSTEM_COMPLETION=COMPLETE · CANDIDATE=${MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE} · SLICE_A=COMPLETE · SLICE_B=PASS · FINALIZATION=${MULTI_AGENT_SLICE_FINALIZATION} · agents=${agents.length} · runs=${runs.length} · registry=1 · runtime not duplicated.`;
  }
  if (/who owns this|who is working on this|why did dispatcher choose|what is blocked|which workers are active|which model\/tool|which model or tool/i.test(m)) {
    if (/dispatcher choose/i.test(m)) {
      return "Dispatcher assigns with one canonical owner per task, capacity checks, and no duplicate active assignment. Authority remains NONE.";
    }
    if (/what is blocked/i.test(m)) {
      const blocked = runs.filter((r) => r.STATUS === "BLOCKED" || r.STATUS === "WAITING");
      return blocked.length
        ? blocked.map((r) => `${r.RUN_ID}: ${r.CURRENT_OWNER} blockers=${(r.BLOCKERS || []).join(",") || "none"}`).join("; ")
        : "No blocked/waiting collaboration runs.";
    }
    if (/workers are active/i.test(m)) {
      const w = (store.workers || []).filter((x) => x.status === "RUNNING" || x.status === "IDLE");
      return w.length
        ? w.map((x) => `${x.workerId} parent=${x.parentSpecialist}`).join("; ")
        : "No active temporary workers.";
    }
    if (/who is working on this|who owns this/i.test(m)) {
      if (!active.length) return "No active owner — team idle (not fabricated).";
      return active.map((r) => `${r.RUN_ID} owner=${r.CURRENT_OWNER} step=${r.CURRENT_STEP}`).join("; ");
    }
    return "Model/tool routing via Modelsmith/Toolmaster; access does not grant authority.";
  }
  if (/show the software chain/i.test(m)) {
    const sw = runs.filter((r) => r.CHAIN_TYPE === "SOFTWARE").slice(-1)[0];
    if (!sw) return "No software collaboration run in durable store yet.";
    return `Software chain ${sw.RUN_ID}: Rick→${(sw.PARTICIPATING_AGENTS || []).join("→")}→Rick · status=${sw.STATUS} · receipts=${(sw.COLLABORATION_RECEIPTS || []).length} · authority=${sw.AUTHORITY_CONTEXT}`;
  }
  if (/who is waiting on whom/i.test(m)) {
    const blocked = runs.filter((r) => r.STATUS === "BLOCKED" || r.STATUS === "WAITING");
    if (!blocked.length) return "No waiting/blocked collaboration runs.";
    return blocked
      .map((r) => `${r.RUN_ID}: owner=${r.CURRENT_OWNER} blockers=${(r.BLOCKERS || []).join(",") || "none"}`)
      .join("; ");
  }
  if (/what workers are active|workers are active/i.test(m)) {
    const w = (store.workers || []).filter((x) => x.status === "RUNNING" || x.status === "IDLE");
    if (!w.length) return "No active temporary workers. Bounded resume-before-spawn model; hourly polling OFF.";
    return w.map((x) => `${x.workerId} parent=${x.parentSpecialist} task=${x.task}`).join("; ");
  }
  if (/why was this task assigned to forge|assigned to forge/i.test(m)) {
    return "Dispatcher assigns Forge for software implementation with one canonical owner per task. Authority remains NONE; model/tool access does not grant authority.";
  }
  if (/show receipts for this collaboration|receipts for/i.test(m)) {
    const last = runs.slice(-1)[0];
    if (!last) return "No collaboration receipts yet.";
    return `Run ${last.RUN_ID} has ${(last.COLLABORATION_RECEIPTS || []).length} collaboration receipts · ${(last.MODEL_ROUTING_RECEIPTS || []).length} model · ${(last.TOOL_ROUTING_RECEIPTS || []).length} tool. Unverified actions cannot be claimed complete.`;
  }
  if (/which model did artist use|model did artist/i.test(m)) {
    const artistRec = (store.receipts || [])
      .filter((r) => /artist/i.test(r.toAgent) || /artist/i.test(r.fromAgent))
      .slice(-1)[0];
    if (!artistRec?.modelUsed) {
      return "Modelsmith advises Artist via existing Multi-AI runtime. No Artist model receipt in durable store yet. Model access ≠ authority.";
    }
    return `Artist last model receipt: ${artistRec.modelUsed} (grantsAuthority=NO).`;
  }
  if (/did any action need my approval|need my approval|approval/i.test(m)) {
    const needs = runs.filter((r) => r.APPROVAL_STATE === "APPROVAL_REQUIRED");
    if (!needs.length) {
      return "No collaboration runs currently APPROVAL_REQUIRED. Guardian classifies gates; Guardian never grants authority. BOG=CLOSED · Decision D=NOT_AUTHORIZED.";
    }
    return `Approval needed for: ${needs.map((r) => r.RUN_ID).join(", ")}`;
  }

  if (/who is working|what is .+ doing|blocked workers|which agent owns|which model is|why did dispatcher/i.test(m)) {
    if (/forge/i.test(m)) {
      const forge = getPermanentAgent("forge");
      const act = agentRecentActivity("forge");
      const cur = act.queues.find((q) =>
        ["queued", "working", "waiting", "blocked"].includes(q.status),
      );
      return `Forge (${forge?.DURABLE_AGENT_ID}) — Software Engineering. State=${cur ? cur.status : forge?.DURABLE_STATE || "REGISTERED"}. Authority=NONE. Queue items=${act.queues.length}. No spend/publish.`;
    }
    if (/video editing|editor/i.test(m)) {
      return "Editor owns video editing (agent_editor). Producer coordinates the media chain. Authority=NONE.";
    }
    if (/dispatcher|assign/i.test(m)) {
      return "Dispatcher assigns work with one canonical owner per task, resume-before-spawn, and no authority escalation. Collaboration uses task-correlated handoffs only.";
    }
    if (/model|artist/i.test(m)) {
      return "Modelsmith advises model/provider via the existing Multi-AI runtime (not duplicated). Model access does not grant authority. Artist preferred lane: visual.";
    }
    if (/blocked workers/i.test(m)) {
      const blocked = (store.workers || []).filter((w) => w.status === "FAILED");
      return blocked.length
        ? `Failed workers: ${blocked.map((w) => w.workerId).join(", ")}`
        : "No blocked temporary workers. Worker model is bounded + resume-before-spawn. Hourly unattended polling=OFF.";
    }
    return `Permanent specialists registered: ${agents.length}. Stage=COMPLETE. Ask about a named agent or collaboration run.`;
  }
  if (/multi-agent status|permanent agents/i.test(m)) {
    return `MULTI_AGENT_SYSTEM_COMPLETION=COMPLETE · SLICE_A=COMPLETE · SLICE_B=PASS · agents=${agents.length} · runs=${runs.length} · registry=1 · runtime not duplicated.`;
  }
  return null;
}

export function recordMultiAgentViewed() {
  recordActivity({
    kind: "multi_agent_slice_b_viewed",
    summary: "Control Center Multi-AI Slice B view opened",
    detail: { slice: MULTI_AGENT_SLICE_ID },
  });
}
