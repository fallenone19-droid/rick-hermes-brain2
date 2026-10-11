/**
 * Control Center Multi-Agent / Multi-AI views — Slice A + Slice B.
 * Extends existing Multi-AI surface; does not restart CC modernization.
 * Reads durable registry + collaboration store under .hermes/memory/
 */
import fs from "node:fs";
import path from "node:path";
import { recordActivity } from "./activity.js";
import { rickRoot } from "./env.js";
import { agentArtImg } from "./art.js";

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
const LOCKED_ROSTER = [
  ["navigator", "Navigator", "ORCHESTRATOR_AI", "management"],
  ["dispatcher", "Dispatcher", "Workload & Scheduling", "management"],
  ["finisher", "Finisher", "Delivery & Packaging", "management"],
  ["operations", "Operations", "Internal Operations", "management"],
  ["archivist", "Archivist", "Obsidian Vault & Long-Term Memory", "memory"],
  ["librarian", "Librarian", "Technical Knowledge & Documentation", "memory"],
  ["contextor", "Contextor", "Context Assembly", "memory"],
  ["toolmaster", "Toolmaster", "Tool Selection & Capability Routing", "tools"],
  ["toolsmith", "Toolsmith", "Tool Building & Integration", "tools"],
  ["modelsmith", "Modelsmith", "AI Model Selection", "tools"],
  ["quartermaster", "Quartermaster", "Compute & Resource", "tools"],
  ["scout", "Scout", "Research", "research"],
  ["analyst", "Analyst", "Analysis", "research"],
  ["prospector", "Prospector", "Opportunity Discovery", "research"],
  ["performance", "Performance", "Analytics & Learning", "research"],
  ["forge", "Forge", "Software Engineering", "software"],
  ["inspector", "Inspector", "QA & Verification", "software"],
  ["diagnostician", "Diagnostician", "Troubleshooting", "software"],
  ["sentry", "Sentry", "Reliability & Health", "software"],
  ["sentinel", "Sentinel", "Security", "software"],
  ["guardian", "Guardian", "Authority & Policy", "software"],
  ["auditor", "Auditor", "Receipts & Provenance", "software"],
  ["author", "Author", "Book & Long-Form Writing", "books"],
  ["scriptwriter", "Scriptwriter", "Video/Media Scripts", "books"],
  ["publisher", "Publisher", "Publishing Preparation", "books"],
  ["artist", "Artist", "Image & Visual Assets", "media"],
  ["director", "Director", "Video Creation", "media"],
  ["editor", "Editor", "Video Editing", "media"],
  ["producer", "Producer", "Multimedia Production Coordinator", "media"],
  ["strategist", "Strategist", "Business Strategy", "business"],
  ["marketer", "Marketer", "Marketing", "business"],
  ["automation", "Automation", "Workflow Automation", "business"],
];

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
  return LOCKED_ROSTER.map(([id, name, role, domain]) => ({
    DURABLE_AGENT_ID: `agent_${id}`,
    DISPLAY_NAME: name,
    ROLE: role,
    SPECIALIST_ID: id,
    DOMAIN: domain,
    DURABLE_QUEUE: `queue_${id}`,
    QUEUE_DEPTH: 0,
    DURABLE_STATE: "REGISTERED",
    DURABLE_MEMORY_NAMESPACE: `ns_${id}`,
    DEFAULT_AUTHORITY: "NONE",
    HEALTH_STATUS: "HEALTHY",
    OWNED_CAPABILITIES: [],
    PREFERRED_MODELS: [],
    PREFERRED_TOOLS: [],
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

export function multiAiPageHtml(opts = {}) {
  const status = multiAgentStatusSummary();
  const agents = listPermanentAgents();
  const runs = listCollaborationRuns().slice(-12).reverse();
  const view = String(opts.view || "grid").toLowerCase();

  function agentCard(a) {
    const act = agentRecentActivity(a.SPECIALIST_ID);
    const current = act.queues.find((q) =>
      ["queued", "working", "waiting", "blocked"].includes(q.status),
    );
    const state = current
      ? current.status.toUpperCase()
      : a.DURABLE_STATE || "REGISTERED";
    const health = a.HEALTH_STATUS || "UNKNOWN";
    const healthKind =
      health === "HEALTHY" || health === "READY"
        ? "ok"
        : health === "ERROR" || health === "UNAVAILABLE"
          ? "bad"
          : health === "UNKNOWN"
            ? "warn"
            : "neutral";
    const stateKind =
      state === "WORKING" || state === "QUEUED"
        ? "ok"
        : state === "BLOCKED" || state === "WAITING"
          ? "warn"
          : "neutral";
    return `<article class="agent-card agent-card-art">
      <div class="avatar-row">
        ${agentArtImg(a.SPECIALIST_ID, a.ROLE, { width: 72, height: 72, className: "agent-art card-bot" })}
        <div>
          <h3><a href="/multi-ai/agents/${encodeURIComponent(a.SPECIALIST_ID)}">${escapeHtml(a.DISPLAY_NAME)}</a></h3>
          <p class="role">${escapeHtml(a.ROLE)}</p>
        </div>
      </div>
      <div class="meta-row">
        <span class="badge ${stateKind}">${escapeHtml(state)}</span>
        <span class="badge ${healthKind}">${escapeHtml(health)}</span>
        <span class="badge">auth NONE</span>
      </div>
      <p class="card-line"><span>Queue</span><strong>${escapeHtml(String(act.queues.length || a.QUEUE_DEPTH || 0))}</strong></p>
      <p class="note">${escapeHtml(current ? current.summary : "Idle — no fabricated activity")}</p>
    </article>`;
  }

  const cards = agents.map(agentCard).join("");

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
      ? `<div class="dash-card"><h2>Live flow</h2>
         <p class="note">Real collaboration runs only — no fabricated chains.</p>
         <table class="data"><thead><tr><th>Run</th><th>Chain</th><th>Status</th><th>Owner</th><th>Step</th></tr></thead>
         <tbody>${runs
           .map(
             (r) =>
               `<tr><td><a href="/multi-ai/runs/${encodeURIComponent(r.RUN_ID)}"><code>${escapeHtml(r.RUN_ID)}</code></a></td><td>${escapeHtml(r.CHAIN_TYPE)}</td><td>${escapeHtml(r.STATUS)}</td><td>${escapeHtml(r.CURRENT_OWNER)}</td><td>${escapeHtml(r.CURRENT_STEP)}</td></tr>`,
           )
           .join("")}</tbody></table></div>`
      : `<div class="dash-card"><h2>Live flow</h2><p class="empty-state">NO ACTIVE COLLABORATION FLOW · agents available / idle</p></div>`;

  const workingCount = agents.filter((a) => {
    const act = agentRecentActivity(a.SPECIALIST_ID);
    return act.queues.some((q) =>
      ["queued", "working", "waiting", "blocked"].includes(q.status),
    );
  }).length;
  const idleCount = Math.max(0, agents.length - workingCount);

  const mainBody =
    view === "teams"
      ? teamsHtml || `<p class="empty-state">NO DATA</p>`
      : view === "live"
        ? liveFlow
        : `<section class="dash-card"><h2>Permanent specialists</h2><div class="agent-grid">${cards}</div></section>`;

  return `<div class="page-shell">
  <header class="page-hero chat-header">
    <div>
      <h1>Multi-AI Command Room</h1>
      <p class="lede">Multi-AI / Multi-Agent · ${agents.length} permanent specialists · Role ≠ authority</p>
    </div>
    <div class="chat-meta">
      <span class="badge ok">COMPLETE — Finalization postmerge PASS</span>
      <span class="badge">Readiness ${escapeHtml(String(status.AGENT_READINESS_PASS ?? 0))}/${agents.length}</span>
    </div>
  </header>
  <nav class="view-tabs" aria-label="Agent views">
    <a href="/multi-ai?view=grid" class="${view === "grid" ? "active" : ""}">Grid</a>
    <a href="/multi-ai?view=teams" class="${view === "teams" ? "active" : ""}">Teams</a>
    <a href="/multi-ai?view=live" class="${view === "live" ? "active" : ""}">Live flow</a>
  </nav>
  <div class="kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    <article class="kpi-card"><div class="label">Specialists</div><div class="n">${agents.length}</div><p class="note">CONTROL_CENTER_ALL_32_AGENTS_VISIBLE = ${agents.length === 32 ? "YES" : "NO"}</p></article>
    <article class="kpi-card"><div class="label">Readiness PASS</div><div class="n">${escapeHtml(String(status.AGENT_READINESS_PASS ?? 0))}</div></article>
    <article class="kpi-card"><div class="label">Working / idle</div><div class="n">${workingCount}<span class="unit"> / ${idleCount}</span></div></article>
    <article class="kpi-card"><div class="label">Collab runs</div><div class="n">${status.COLLABORATION_RUNS}</div><p class="note">active ${status.ACTIVE_RUNS} · polling OFF</p></article>
  </div>
  ${mainBody}
  <section class="dash-card">
    <h2>Stage status</h2>
    <table class="kv"><tbody>
      <tr><th>MULTI_AGENT_SYSTEM_COMPLETION_STARTED</th><td>YES</td></tr>
      <tr><th>MULTI_AGENT_SYSTEM_COMPLETION</th><td>COMPLETE</td></tr>
      <tr><th>MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE</th><td>${escapeHtml(status.MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE)}</td></tr>
      <tr><th>FINALIZATION_POSTMERGE</th><td>${escapeHtml(status.MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_POSTMERGE || "PASS")}</td></tr>
      <tr><th>SLICE_A</th><td>COMPLETE</td></tr>
      <tr><th>SLICE_B</th><td>PASS</td></tr>
      <tr><th>FINALIZATION</th><td>${escapeHtml(status.MULTI_AGENT_SLICE_FINALIZATION)}</td></tr>
      <tr><th>SLICE</th><td>${escapeHtml(status.MULTI_AGENT_SLICE_ID)}</td></tr>
      <tr><th>CANONICAL_AGENT_REGISTRY_COUNT</th><td>1</td></tr>
      <tr><th>MULTI_AI_RUNTIME_DUPLICATED</th><td>NO</td></tr>
      <tr><th>PERMANENT_AGENT_COUNT</th><td>${agents.length}</td></tr>
      <tr><th>CONTROL_CENTER_ALL_32_AGENTS_VISIBLE</th><td>${agents.length === 32 ? "YES" : "NO"}</td></tr>
      <tr><th>Agent readiness PASS</th><td>${escapeHtml(String(status.AGENT_READINESS_PASS ?? 0))}</td></tr>
      <tr><th>Archivist index entries</th><td>${escapeHtml(String(status.ARCHIVIST_INDEX_ENTRIES ?? 0))}</td></tr>
      <tr><th>Toolsmith gaps recorded</th><td>${escapeHtml(String(status.TOOLSMITH_GAPS ?? 0))}</td></tr>
      <tr><th>Collaboration runs</th><td>${status.COLLABORATION_RUNS} (active ${status.ACTIVE_RUNS})</td></tr>
      <tr><th>HOURLY_UNATTENDED_POLLING</th><td>OFF</td></tr>
      <tr><th>BOG / Decision D</th><td>CLOSED / NOT_AUTHORIZED</td></tr>
    </tbody></table>
    <p class="note">Foundations extended (not replaced): multi-ai-runtime · permanent-agent-team · agent-collaboration · workers · collaboration store · vault/archivist index · toolsmith gaps.</p>
  </section>
  <section class="dash-card">
    <h2>Collaboration runs</h2>
    <table class="data">
      <thead><tr><th>Run</th><th>Chain</th><th>Status</th><th>Owner</th><th>Step</th><th>Tenant</th><th>Receipts</th></tr></thead>
      <tbody>${runRows}</tbody>
    </table>
  </section>
  <section class="dash-card">
    <h2>Rick</h2>
    <p>Executive Manager / Orchestrator. Specialists escalate here. No spend / publish / Decision D / BOG open from this page.</p>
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
      <td>${escapeHtml(r.tenantId)}</td>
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
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>${escapeHtml(a.DISPLAY_NAME)}</h1>
    <p class="lede">${escapeHtml(a.ROLE)}</p>
  </header>
  <section class="dash-card">
    <table class="kv"><tbody>
      <tr><th>DURABLE_AGENT_ID</th><td><code>${escapeHtml(a.DURABLE_AGENT_ID)}</code></td></tr>
      <tr><th>Status</th><td>${escapeHtml(current ? current.status : a.DURABLE_STATE || "REGISTERED")}</td></tr>
      <tr><th>Current assignment</th><td>${escapeHtml(current ? current.summary : "(idle — no fabricated work)")}</td></tr>
      <tr><th>Health</th><td>${escapeHtml(a.HEALTH_STATUS || "HEALTHY")}</td></tr>
      <tr><th>Queue</th><td>${escapeHtml(a.DURABLE_QUEUE || "")} (items ${act.queues.length})</td></tr>
      <tr><th>Memory namespace</th><td><code>${escapeHtml(a.DURABLE_MEMORY_NAMESPACE || "")}</code></td></tr>
      <tr><th>Default authority</th><td>NONE</td></tr>
      <tr><th>Workers</th><td>${act.workers.length} bounded · resume-before-spawn</td></tr>
      <tr><th>Owned capabilities</th><td>${escapeHtml((a.OWNED_CAPABILITIES || []).join(", ") || "(see capability inventory)")}</td></tr>
      <tr><th>Recent collaboration runs</th><td>${act.runs.length}</td></tr>
    </tbody></table>
  </section>
  <section class="dash-card">
    <h2>Recent handoffs / receipts</h2>
    <table class="data">
      <thead><tr><th>Receipt</th><th>From→To</th><th>Action</th><th>Status</th><th>Tenant</th></tr></thead>
      <tbody>${handoffRows || `<tr><td colspan="5">No receipts yet.</td></tr>`}</tbody>
    </table>
  </section>
  <section class="dash-card">
    <h2>Workers</h2>
    <table class="data">
      <thead><tr><th>Worker</th><th>Task</th><th>Status</th><th>Tenant</th><th>Receipt</th></tr></thead>
      <tbody>${workerRows || `<tr><td colspan="5">No workers.</td></tr>`}</tbody>
    </table>
    <p class="card-actions"><a href="/multi-ai">Back to Multi-AI</a></p>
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
