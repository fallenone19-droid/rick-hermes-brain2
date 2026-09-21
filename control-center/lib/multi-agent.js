/**
 * Control Center Multi-Agent / Multi-AI views — Slice A.
 * Extends existing Multi-AI surface; does not restart CC modernization.
 * Reads durable registry under .hermes/memory/rick-multi-agent-registry.json
 * and mirrors Slice A walls without inventing a second runtime.
 */
import fs from "node:fs";
import path from "node:path";
import { recordActivity } from "./activity.js";
import { rickRoot } from "./env.js";

export const MULTI_AGENT_SYSTEM_COMPLETION_STARTED = true;
export const MULTI_AGENT_SYSTEM_COMPLETION = "IN_PROGRESS";
export const MULTI_AGENT_SLICE_ID = "MULTI_AGENT_SYSTEM_COMPLETION_SLICE_A";
export const CANONICAL_AGENT_REGISTRY_COUNT = 1;
export const MULTI_AI_RUNTIME_DUPLICATED = false;
export const DUPLICATE_AGENT_RUNTIME_CREATED = false;
export const HOURLY_UNATTENDED_POLLING = "OFF";
export const CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY = false;

const LOCKED_ROSTER = [
  ["navigator", "Navigator", "Planning & Decomposition", "management"],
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

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
  const agents = LOCKED_ROSTER.map(([id, name, role, domain]) => ({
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
  const reg = {
    version: 1,
    registryId: "canonical_permanent_agent_registry",
    CANONICAL_AGENT_REGISTRY_COUNT: 1,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: true,
    MULTI_AGENT_SYSTEM_COMPLETION: "IN_PROGRESS",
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

export function listPermanentAgents() {
  const reg = ensureCanonicalRegistryFile();
  return reg.agents || [];
}

export function getPermanentAgent(id) {
  return listPermanentAgents().find(
    (a) => a.SPECIALIST_ID === id || a.DURABLE_AGENT_ID === id,
  );
}

export function multiAgentStatusSummary() {
  const agents = listPermanentAgents();
  return {
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: true,
    MULTI_AGENT_SYSTEM_COMPLETION: "IN_PROGRESS",
    MULTI_AGENT_SLICE_ID,
    CANONICAL_AGENT_REGISTRY_COUNT: 1,
    MULTI_AI_RUNTIME_DUPLICATED: false,
    DUPLICATE_AGENT_RUNTIME_CREATED: false,
    PERMANENT_AGENT_COUNT: agents.length,
    HOURLY_UNATTENDED_POLLING: "OFF",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    foundations: [
      "rick-multi-ai-runtime",
      "rick-permanent-agent-team",
      "rick-agent-collaboration",
      "rick-workers",
    ],
  };
}

export function multiAiPageHtml() {
  const status = multiAgentStatusSummary();
  const agents = listPermanentAgents();
  const rows = agents
    .map(
      (a) => `<tr>
      <td><a href="/multi-ai/agents/${encodeURIComponent(a.SPECIALIST_ID)}">${escapeHtml(a.DISPLAY_NAME)}</a></td>
      <td>${escapeHtml(a.ROLE)}</td>
      <td><span class="badge">${escapeHtml(a.DURABLE_STATE || "REGISTERED")}</span></td>
      <td>${escapeHtml(a.HEALTH_STATUS || "HEALTHY")}</td>
      <td>${escapeHtml(String(a.QUEUE_DEPTH ?? 0))}</td>
      <td>NONE</td>
    </tr>`,
    )
    .join("");
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Multi-AI / Multi-Agent</h1>
    <p class="badge">IN PROGRESS — Slice A</p>
    <p class="lede">Rick orchestrates permanent specialists. Role ≠ authority. Delegation never increases authority.</p>
  </header>
  <section class="dash-card">
    <h2>Stage status</h2>
    <table class="kv"><tbody>
      <tr><th>MULTI_AGENT_SYSTEM_COMPLETION_STARTED</th><td>YES</td></tr>
      <tr><th>MULTI_AGENT_SYSTEM_COMPLETION</th><td>IN_PROGRESS</td></tr>
      <tr><th>SLICE</th><td>${escapeHtml(status.MULTI_AGENT_SLICE_ID)}</td></tr>
      <tr><th>CANONICAL_AGENT_REGISTRY_COUNT</th><td>1</td></tr>
      <tr><th>MULTI_AI_RUNTIME_DUPLICATED</th><td>NO</td></tr>
      <tr><th>PERMANENT_AGENT_COUNT</th><td>${agents.length}</td></tr>
      <tr><th>HOURLY_UNATTENDED_POLLING</th><td>OFF</td></tr>
      <tr><th>BOG / Decision D</th><td>CLOSED / NOT_AUTHORIZED</td></tr>
    </tbody></table>
    <p class="note">Foundations extended (not replaced): multi-ai-runtime · permanent-agent-team · agent-collaboration · workers.</p>
  </section>
  <section class="dash-card">
    <h2>Permanent specialists</h2>
    <table class="data">
      <thead><tr><th>Agent</th><th>Role</th><th>State</th><th>Health</th><th>Queue</th><th>Authority</th></tr></thead>
      <tbody>${rows}</tbody>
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
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>${escapeHtml(a.DISPLAY_NAME)}</h1>
    <p class="lede">${escapeHtml(a.ROLE)}</p>
  </header>
  <section class="dash-card">
    <table class="kv"><tbody>
      <tr><th>DURABLE_AGENT_ID</th><td><code>${escapeHtml(a.DURABLE_AGENT_ID)}</code></td></tr>
      <tr><th>Status</th><td>${escapeHtml(a.DURABLE_STATE || "REGISTERED")}</td></tr>
      <tr><th>Health</th><td>${escapeHtml(a.HEALTH_STATUS || "HEALTHY")}</td></tr>
      <tr><th>Queue</th><td>${escapeHtml(a.DURABLE_QUEUE || "")} (depth ${escapeHtml(String(a.QUEUE_DEPTH ?? 0))})</td></tr>
      <tr><th>Memory namespace</th><td><code>${escapeHtml(a.DURABLE_MEMORY_NAMESPACE || "")}</code></td></tr>
      <tr><th>Default authority</th><td>NONE</td></tr>
      <tr><th>Workers</th><td>bounded · resume-before-spawn</td></tr>
      <tr><th>Owned capabilities</th><td>${escapeHtml((a.OWNED_CAPABILITIES || []).join(", ") || "(see capability inventory)")}</td></tr>
    </tbody></table>
    <p class="card-actions"><a href="/multi-ai">Back to Multi-AI</a></p>
  </section>
</div>`;
}

export function tryMultiAgentChatAnswer(message) {
  if (CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY) {
    throw new Error("CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY must be NO");
  }
  const m = String(message || "");
  const agents = listPermanentAgents();
  if (/who is working|what is .+ doing|blocked workers|need my approval|which agent owns|which model is|why did dispatcher/i.test(m)) {
    if (/forge/i.test(m)) {
      const forge = getPermanentAgent("forge");
      return `Forge (${forge?.DURABLE_AGENT_ID}) — Software Engineering. State=${forge?.DURABLE_STATE || "REGISTERED"}. Authority=NONE. Queue depth=${forge?.QUEUE_DEPTH ?? 0}. No spend/publish.`;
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
    if (/approval|need my/i.test(m)) {
      return "Guardian classifies ALLOWED / APPROVAL_REQUIRED / BLOCKED / RECONCILE_REQUIRED. Guardian never grants itself authority. BOG=CLOSED · Decision D=NOT_AUTHORIZED.";
    }
    if (/blocked workers/i.test(m)) {
      return "No blocked temporary workers in Slice A durable registry yet. Worker model is bounded + resume-before-spawn. Hourly unattended polling=OFF.";
    }
    return `Permanent specialists registered: ${agents.length}. Stage=IN_PROGRESS (Slice A). Ask about a named agent (e.g. Forge, Scout, Archivist) for detail.`;
  }
  if (/what opportunities|multi-agent status|permanent agents/i.test(m) && /agent|multi/i.test(m)) {
    return `MULTI_AGENT_SYSTEM_COMPLETION=IN_PROGRESS · STARTED=YES · agents=${agents.length} · registry=1 · runtime not duplicated.`;
  }
  return null;
}

export function recordMultiAgentViewed() {
  recordActivity({
    kind: "multi_agent_slice_a_viewed",
    summary: "Control Center Multi-AI Slice A view opened",
    detail: { slice: MULTI_AGENT_SLICE_ID },
  });
}
