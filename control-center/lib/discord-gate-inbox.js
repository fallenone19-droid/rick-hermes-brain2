/**
 * Command Center view of the Discord human-gate files.
 * Same store the poll reads. Decisions update that file. They do not merge.
 */
import { builtBy, cardFromGate, cardHeader } from "./plain-card-view.js";
import { appendApprovalSecurityAudit } from "./approval-security-audit.js";
import {
  canonicalGateApprovedBy,
  evaluateHumanGateDecision,
} from "./approval-security-integrity.js";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { invalidateFolderCache, readJsonFolderCached, unreadableJsonFiles } from "./folder-cache.js";

export const VERIFIED_APPROVALS_CHANNEL_ID = "1555002829209600060";
export const PRODUCTION_MERGE_SCOPE = "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD";

const PLAIN = {
  PENDING: "Waiting for your Approve.",
  APPROVED: "You approved this. Rick has not merged it yet.",
  CONSUMED: "Landed.",
  DENIED: "Denied.",
  STALE: "Stale. This gate cannot be approved.",
  CANCELLED: "Cancelled.",
};

export function plainEnglishGateStatus(status, staleReason) {
  const key = String(status || "UNKNOWN").toUpperCase();
  const base = PLAIN[key] || `Status ${key}.`;
  if (key === "STALE" && staleReason) {
    return `${base} ${staleReason}`;
  }
  return base;
}

export function discordGateDirs(env = process.env) {
  const dirs = [];
  if (env.RICK_DISCORD_GATE_INBOX_DIR) {
    dirs.push(env.RICK_DISCORD_GATE_INBOX_DIR);
  } else if (env.RICK_DISCORD_HUMAN_GATE_DIR) {
    dirs.push(env.RICK_DISCORD_HUMAN_GATE_DIR);
  } else {
    const base = env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
    dirs.push(path.join(base, "hermes", "rick-discord-human-gates"));
  }
  return dirs.filter((d) => d && existsSync(d));
}

// The gate folder sits on the Windows drive (slow from WSL): reading all ~300 files took ~0.8 s of blocked server per call,
// and a page asks several times. The files come from the shared folder cache (folder-cache.js); the sorted list is kept for
// a few seconds on top of that.
const GATE_LIST_TTL_MS = 3000;
let listCache = null;

export function clearGateRecordCache() {
  listCache = null;
  invalidateFolderCache();
}

export function listDiscordGateRecords(env = process.env) {
  const dirs = discordGateDirs(env);
  const key = dirs.join("|");
  const now = Date.now();
  if (listCache && listCache.key === key && now - listCache.at < GATE_LIST_TTL_MS) return listCache.records.slice();
  const records = [];
  for (const dir of dirs) {
    // The same shared folder cache the loop summary and the worker status use: one read of the folder serves them all.
    for (const row of readJsonFolderCached(dir)) {
      const gate = row.json;
      if (!gate || typeof gate !== "object") continue;
      if (!/^dhg_[a-f0-9]+$/.test(String(gate.gate_id || ""))) continue;
      records.push({ gate, file: row.file });
    }
  }
  records.sort((a, b) =>
    String(b.gate.created_at || "").localeCompare(String(a.gate.created_at || "")),
  );
  listCache = { key, at: Date.now(), records };
  return records.slice();
}

export function discordGateToAttentionItem(gate) {
  const status = String(gate.status || "UNKNOWN").toUpperCase();
  const channelOk =
    gate.human_gate_channel_id === VERIFIED_APPROVALS_CHANNEL_ID &&
    gate.human_gate_channel_verified === true;
  const scopeOk = gate.scope === PRODUCTION_MERGE_SCOPE;
  const pending = status === "PENDING";
  const actionable = pending && channelOk && scopeOk;
  const reason = plainEnglishGateStatus(status, gate.stale_reason);
  const why = !channelOk
    ? "Channel is not the verified #ricks-approvals channel."
    : !scopeOk
      ? "Scope is not the production merge scope."
      : reason;
  const plain = cardFromGate(gate);
  return {
    id: gate.gate_id,
    what: plain ? plain.what_it_does : `PR ${gate.pr_number || "?"} merge`,
    why: plain && actionable ? plain.why_it_matters : why,
    plainCard: plain,
    prNumber: gate.pr_number ?? null,
    roadmapItem: gate.roadmap_item || null,
    builtBy: builtBy(gate.branch),
    header: cardHeader({ prNumber: gate.pr_number, roadmapItem: gate.roadmap_item, branch: gate.branch, createdAt: gate.created_at }),
    riskColor: plain ? plain.risk : null,
    changedFiles: Array.isArray(gate.changed_files) ? gate.changed_files : [],
    technicalWhat: `PR ${gate.pr_number || "?"} merge`,
    whatRickWants: actionable ? "Your Approve or Deny on this exact pull request." : reason,
    requestedBy: "discord-human-gate",
    project: gate.stage_id || null,
    task: gate.task_id || null,
    actionType: "DISCORD_HUMAN_GATE",
    authorityClass: "HUMAN_GATE",
    risk: "One pull request at the bound head. No other action.",
    willHappen: actionable
      ? "Approve records the decision on this gate file. Rick merges only that pull request."
      : reason,
    willNotHappen: "No spend, no second pull request, no merge from this page.",
    boundTo: gate.bound_head || null,
    boundTarget: gate.gate_id,
    costsMoney: false,
    publishes: false,
    changesSecurity: false,
    reversible: false,
    createdAt: gate.created_at || null,
    status,
    blocker: actionable ? null : gate.stale_reason || (channelOk ? null : "CHANNEL_MISMATCH"),
    stale: status === "STALE" || status === "EXPIRED",
    actionable,
    discordGate: true,
    plainEnglish: reason,
    actions: {
      approve: actionable,
      deny: actionable || (status === "APPROVED" && channelOk && scopeOk),
      reviewDetails: "/approvals",
    },
  };
}

export function listDiscordGateAttentionItems(env = process.env) {
  return listDiscordGateRecords(env).map((row) => discordGateToAttentionItem(row.gate));
}

/** Gate files that could not be read as JSON, by name: the Approvals page says so instead of hiding them. */
export function listUnreadableGateFiles(env = process.env) {
  return discordGateDirs(env).flatMap((dir) => unreadableJsonFiles(dir));
}

/** Sidebar: only PENDING gates Michael can still Approve. Only the pending records become cards (a card costs time; most gates are history). */
export function listPendingMichaelGates(env = process.env) {
  return listDiscordGateRecords(env)
    .filter((row) => String(row.gate.status || "").toUpperCase() === "PENDING")
    .map((row) => discordGateToAttentionItem(row.gate))
    .filter((item) => item.status === "PENDING" && item.actionable === true);
}

function writeGate(file, gate) {
  const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(gate, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
  clearGateRecordCache();
}

/**
 * Same status guards as applyDiscordDecision, plus the poll's channel and scope checks.
 * Writes the gate file. Does not merge.
 */
export function decideDiscordGate({ gateId, decision, actor, env = process.env }) {
  const id = String(gateId || "");
  if (!/^dhg_[a-f0-9]+$/.test(id)) {
    return { ok: false, reason: "GATE_ID_MALFORMED" };
  }
  const choice = String(decision || "").toUpperCase();
  if (choice !== "APPROVE" && choice !== "DENY") {
    return { ok: false, reason: "DECISION_INVALID" };
  }
  const row = listDiscordGateRecords(env).find((r) => r.gate.gate_id === id);
  if (!row) return { ok: false, reason: "GATE_NOT_FOUND" };
  const g = row.gate;
  if (g.human_gate_channel_id !== VERIFIED_APPROVALS_CHANNEL_ID || g.human_gate_channel_verified !== true) {
    return { ok: false, reason: "CHANNEL_MISMATCH" };
  }
  if (g.scope !== PRODUCTION_MERGE_SCOPE) {
    return { ok: false, reason: "SCOPE_UNSUPPORTED" };
  }
  const status = String(g.status || "");
  if (status === "CONSUMED") return { ok: false, reason: "GATE_ALREADY_CONSUMED" };
  if (status === "STALE") return { ok: false, reason: "GATE_STALE" };
  if (status === "CANCELLED") return { ok: false, reason: "GATE_CANCELLED" };
  if (status === "DENIED") return { ok: false, reason: "GATE_DENIED" };
  const integrity = evaluateHumanGateDecision({
    gate: g,
    actor,
    decision: choice,
    env,
  });
  if (!integrity.allow) {
    const audit = appendApprovalSecurityAudit(
      {
        event: "DISCORD_GATE_DECISION",
        actor: actor || null,
        gate_id: id,
        pr_number: g.pr_number ?? null,
        bound_head: g.bound_head ?? null,
        decision: choice,
        outcome: "refused",
        reason: integrity.reason,
      },
      env,
    );
    if (audit.refused) return { ok: false, reason: audit.reason };
    return { ok: false, reason: integrity.reason };
  }
  const now = new Date().toISOString();
  if (choice === "DENY") {
    if (status !== "PENDING" && status !== "APPROVED") {
      return { ok: false, reason: `GATE_STATUS_${status}` };
    }
    // FAIL CLOSED: the audit row is written FIRST. If the log cannot take it (corrupt anywhere), the gate is not touched and stays as it was.
    const denyAudit = appendApprovalSecurityAudit(
      {
        event: "DISCORD_GATE_DECISION",
        actor: actor || null,
        gate_id: id,
        pr_number: g.pr_number ?? null,
        bound_head: g.bound_head ?? null,
        decision: "DENY",
        outcome: "ok",
        reason: null,
      },
      env,
    );
    if (denyAudit.refused) return { ok: false, reason: denyAudit.reason };
    g.status = "DENIED";
    g.denied_at = now;
    g.approved_by = canonicalGateApprovedBy(actor, env);
    g.approved_at = null;
    writeGate(row.file, g);
    return { ok: true, status: "DENIED", gateId: id };
  }
  if (status === "APPROVED") return { ok: true, status: "APPROVED", gateId: id };
  if (status !== "PENDING") return { ok: false, reason: `GATE_STATUS_${status}` };
  if (g.expires_at && g.expires_at < now) {
    g.status = "STALE";
    g.stale_at = now;
    g.stale_reason = "GATE_EXPIRED";
    writeGate(row.file, g);
    return { ok: false, reason: "GATE_EXPIRED" };
  }
  // FAIL CLOSED (see DENY above): no audit row, no approval. Before this fix the gate was written APPROVED first and the refusal came
  // after, so a corrupt log showed "Refused" while the gate on disk was APPROVED and Rick could merge it.
  const approveAudit = appendApprovalSecurityAudit(
    {
      event: "DISCORD_GATE_DECISION",
      actor: actor || null,
      gate_id: id,
      pr_number: g.pr_number ?? null,
      bound_head: g.bound_head ?? null,
      decision: "APPROVE",
      outcome: "ok",
      reason: null,
    },
    env,
  );
  if (approveAudit.refused) return { ok: false, reason: approveAudit.reason };
  g.status = "APPROVED";
  g.approved_by = canonicalGateApprovedBy(actor, env);
  g.approved_at = now;
  writeGate(row.file, g);
  try {
    const inbox = env.RICK_CONTROLLER_WAKE_INBOX || process.env.RICK_CONTROLLER_WAKE_INBOX;
    if (inbox) {
      mkdirSync(inbox, { recursive: true });
      const eventId = `cwe_${id.slice(4, 20)}`;
      const eventPath = path.join(inbox, `${eventId}.json`);
      if (!existsSync(eventPath)) {
        writeFileSync(
          eventPath,
          JSON.stringify({
            schemaVersion: 1,
            kind: "controller_wake_event_v1",
            event_id: eventId,
            wake_reason: "HUMAN_GATE_APPROVED",
            gate_id: id,
            task_id: g.task_id || null,
            created_at: now,
            source: "apply_discord_decision",
            authority: "NOTIFICATION_ONLY_NOT_AUTHORITY",
            forbidden_payload: {
              shell_command: null,
              merge_instruction: null,
              arbitrary_action: null,
            },
            walls: {
              businessOperationsGate: "CLOSED",
              liveAuthorityDecisionD: "NOT_AUTHORIZED",
              authorityExpansion: "NO",
              hourlyUnattendedPolling: "OFF",
            },
          }),
        );
      }
    }
  } catch {
    /* the gate file is the authority; the wake is only a nudge */
  }
  if (env === process.env && process.env.RICK_CC_WAKE_SPAWN !== "0") {
    try {
      const script = process.env.RICK_WAKE_ONCE_SCRIPT || "/mnt/c/Users/falle/AppData/Local/hermes/scripts/rick-controller-wake-once.ps1";
      if (existsSync(script)) {
        spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Reason", "HUMAN_GATE_APPROVED", "-GateId", id], {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        }).unref();
      }
    } catch {
      /* the reconciler lands an APPROVED gate if this nudge does not start */
    }
  }
  return { ok: true, status: "APPROVED", gateId: id };
}
