/**
 * Permanent AI Team pane — income managers on canonical roster (no second registry).
 */
import { escapeHtml } from "./html.js";
import { emptyState, kvTable } from "./layout.js";
import { agentRecentActivity, readPermanentAgentRoster } from "./multi-agent.js";
import {
  INCOME_MANAGER_AREAS,
  readLauncherConcurrencyState,
  concurrencyHoldActive,
  effectiveWorkerConcurrencyLimit,
  concurrencyBlockedReason,
  CLEAN_LANDS_TO_RAISE,
  LAUNCHER_CONCURRENCY_ABSOLUTE_MAX,
} from "./income-manager-launcher.js";
import lockedSnapshot from "./locked-permanent-roster.snapshot.json" with { type: "json" };

function lastResultForSpecialist(specialistId) {
  const { runs, receipts } = agentRecentActivity(specialistId);
  const run = runs[runs.length - 1];
  if (run) {
    return `${run.STATUS || "—"} · ${run.FINAL_RESULT_STATE || run.CURRENT_STEP || "—"}`;
  }
  const receipt = receipts[receipts.length - 1];
  if (receipt) {
    return `${receipt.action} · ${receipt.status}`;
  }
  return "—";
}

function managerStatus(specialistId, agent) {
  const act = agentRecentActivity(specialistId);
  const current = act.queues.find((q) =>
    ["queued", "working", "waiting", "blocked", "assignment"].includes(q.status),
  );
  if (current) return current.status;
  const h = String(agent?.HEALTH_STATUS || agent?.DURABLE_STATE || "").toUpperCase();
  if (h === "WORKING" || h === "QUEUED") return h.toLowerCase();
  return agent?.DURABLE_STATE || "idle";
}

export function renderPermanentAiTeamPageHtml(fac) {
  const roster = readPermanentAgentRoster();
  const agentsById = new Map(
    (roster.agents || []).map((a) => [a.SPECIALIST_ID, a]),
  );
  const orch = fac?.permanent_ai_team?.orchestrator;
  const launcher = readLauncherConcurrencyState();
  const limit = effectiveWorkerConcurrencyLimit(launcher);

  const managerRows = INCOME_MANAGER_AREAS.map((area) => {
    const agent = agentsById.get(area.specialistId) || {};
    const status = managerStatus(area.specialistId, agent);
    const queueDepth = agentRecentActivity(area.specialistId).queues.length;
    const last = lastResultForSpecialist(area.specialistId);
    return `<tr>
      <td>${escapeHtml(area.label)}</td>
      <td><code>${escapeHtml(area.durableAgentId)}</code></td>
      <td>${escapeHtml(status)}</td>
      <td>${escapeHtml(String(queueDepth))}</td>
      <td>${escapeHtml(last)}</td>
    </tr>`;
  }).join("");

  const rosterSource =
    roster.source === "FILE"
      ? "Loaded from the canonical registry file."
      : "Canonical locked roster snapshot (matches src/lib/rick-multi-agent-completion/roster.ts).";

  return `<div class="page-shell">
    <header class="page-hero">
      <h1>Permanent AI Team</h1>
      <p class="lede">Rick orchestrates. Income-area managers plan and request Cursor build workers only through Rick&apos;s launcher.</p>
    </header>
    ${kvTable([
      ["Durable orchestrator", "Rick"],
      [
        "Advisory ORCHESTRATOR_AI",
        `${orch?.DISPLAY_NAME || "Navigator"} (${orch?.DURABLE_AGENT_ID || "agent_navigator"})`,
      ],
      ["Not durable scheduler", "YES"],
      ["Manager model", "ollama-cloud deepseek-v4-pro:0813 (fallback gpt-oss:120b)"],
      ["Cursor workers", "BUILD_ONLY"],
      ["Worker concurrency limit", `${limit}${concurrencyHoldActive(launcher) ? ` (held at 1 until ${String(launcher.concurrency_hold_until).slice(0, 16).replace("T", " ")} UTC: ${launcher.concurrency_hold_reason || "hold"})` : ""}${launcher.auto_raise === false ? "; Rick does not raise it by himself" : ""}`],
      ["Clean-land streak", `${launcher.clean_land_streak} / ${CLEAN_LANDS_TO_RAISE} to raise (max ${LAUNCHER_CONCURRENCY_ABSOLUTE_MAX})`],
      ["More than 1 worker", concurrencyBlockedReason() ? `blocked: ${concurrencyBlockedReason()}` : "allowed (both caps enforced)"],
      ["Daily launch cap", String(launcher.daily_launch_cap)],
      ["Spend cap (USD)", String(launcher.spend_cap_usd)],
      ["Roster source", rosterSource],
      ["Specialist count", String(lockedSnapshot.PERMANENT_AGENT_COUNT || roster.agents.length)],
    ])}
    <section class="dash-card">
      <h2>Income-area managers</h2>
      <table class="data">
        <thead><tr><th>Area</th><th>Manager</th><th>Status</th><th>Queue depth</th><th>Last result</th></tr></thead>
        <tbody>${managerRows || `<tr><td colspan="5">${emptyState("No managers configured.")}</td></tr>`}</tbody>
      </table>
    </section>
    <p class="note"><a href="/multi-ai">Agents</a> · <a href="/health">Health</a></p>
  </div>`;
}
