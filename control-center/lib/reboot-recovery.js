/**
 * Reboot recovery decision and Health status.
 * Bringing Rick, the keepalive, the gate poll, and Discord back is recovery.
 * Windows Update active hours are a gated PC change and stay unapplied here.
 * Whitelist fields only. Never returns secret values.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const REBOOT_STATUS_KIND = "rick.survive_reboots.v1";
export const UPDATE_PROPOSAL_ID = "pc_windows_update_active_hours_v1";
export const UPDATE_APPROVAL_KIND = "rick.windows_update_active_hours_approval.v1";
export const UPDATE_STATE_KIND = "rick.windows_update_active_hours_state.v1";
export const QUIET_HOURS_TIMEZONE = "America/Indianapolis";
export const QUIET_HOURS_START = 22;
export const QUIET_HOURS_END = 7;
export const WINDOWS_UPDATE_ACTIVE_HOURS_MAX_SPAN = 18;
export const ROADMAP_ITEM = "rick-survive-reboots";
export const TASK_ID = "rt_8b124e3e52ed";

export const UPDATE_REQUESTED_ACTION =
  "Propose a gated PC change to Windows Update active hours. This is a system settings registry edit on Michael's PC. Set ActiveHoursStart to 7 and ActiveHoursEnd to 22 on the local America/Indianapolis clock so automatic update restarts happen only in quiet hours 22:00-07:00. Do not apply until Michael approves.";

const COMPONENT_KEYS = ["rick", "keepalive", "gatePoll", "discord"];

export function activeHoursFromQuietHours(
  quietStart = QUIET_HOURS_START,
  quietEnd = QUIET_HOURS_END,
) {
  const startHour = quietEnd;
  const endHour = quietStart;
  let spanHours = endHour - startHour;
  if (spanHours <= 0) spanHours += 24;
  return {
    startHour,
    endHour,
    spanHours,
    withinWindowsLimit:
      spanHours > 0 && spanHours <= WINDOWS_UPDATE_ACTIVE_HOURS_MAX_SPAN,
    timezone: QUIET_HOURS_TIMEZONE,
    quietHours: { startHour: quietStart, endHour: quietEnd, timezone: QUIET_HOURS_TIMEZONE },
  };
}

export function buildWindowsUpdateActiveHoursProposal() {
  const hours = activeHoursFromQuietHours();
  return {
    schemaVersion: 1,
    kind: "rick.windows_update_active_hours_proposal.v1",
    proposalId: UPDATE_PROPOSAL_ID,
    roadmapItem: ROADMAP_ITEM,
    taskId: TASK_ID,
    policyKind: "MICHAEL_PC_SYSTEM",
    verdict: "REQUIRES_GATE",
    applied: false,
    awaitingApproval: true,
    updateSettingsChanged: false,
    timezone: hours.timezone,
    quietHours: hours.quietHours,
    activeHoursStart: hours.startHour,
    activeHoursEnd: hours.endHour,
    spanHours: hours.spanHours,
    requestedAction: UPDATE_REQUESTED_ACTION,
    registryNotApplied: [
      {
        path: "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings",
        values: {
          ActiveHoursStart: hours.startHour,
          ActiveHoursEnd: hours.endHour,
        },
      },
    ],
  };
}

/**
 * Permission to apply. This function does not change Update settings.
 * updateSettingsChanged stays false even when allowed.
 */
export function planWindowsUpdateActiveHoursApply(approval) {
  const blocked = (reason) => ({
    allowed: false,
    reason,
    proposalId: UPDATE_PROPOSAL_ID,
    updateSettingsChanged: false,
    applied: false,
  });
  if (!approval || typeof approval !== "object") {
    return blocked("MICHAEL_APPROVAL_REQUIRED");
  }
  const kind = String(approval.kind || "");
  const proposalId = String(approval.proposalId || "");
  const decision = String(approval.decision || "");
  const approvedBy = String(approval.approvedBy || "").toLowerCase();
  if (kind !== UPDATE_APPROVAL_KIND) return blocked("APPROVAL_KIND_MISMATCH");
  if (proposalId !== UPDATE_PROPOSAL_ID) return blocked("PROPOSAL_ID_MISMATCH");
  if (decision !== "APPROVED") return blocked("NOT_APPROVED");
  if (approvedBy !== "michael") return blocked("APPROVED_BY_NOT_MICHAEL");
  return {
    allowed: true,
    reason: "MICHAEL_APPROVED",
    proposalId: UPDATE_PROPOSAL_ID,
    updateSettingsChanged: false,
    applied: false,
    activeHoursStart: 7,
    activeHoursEnd: 22,
    timezone: QUIET_HOURS_TIMEZONE,
  };
}

export function rickGatewayUp(text) {
  return /running|online|active|healthy/i.test(String(text || ""));
}

export function discordGatewayUp(text) {
  const raw = String(text || "");
  if (!raw) return false;
  if (/discord[\s\S]{0,80}(disconnect|offline|failed|error)/i.test(raw)) return false;
  if (/discord[\s\S]{0,200}(connected|ready|online|running|healthy|enabled)/i.test(raw)) {
    return true;
  }
  if (/(connected|ready|online)[\s\S]{0,80}discord/i.test(raw)) return true;
  return false;
}

export function evaluateRebootRecovery(components = {}) {
  const out = {};
  for (const key of COMPONENT_KEYS) {
    out[key] = String(components[key] || "").toUpperCase() === "UP" ? "UP" : "DOWN";
  }
  const recovered = COMPONENT_KEYS.every((key) => out[key] === "UP");
  return {
    recovered,
    label: recovered ? "YES" : "NO",
    components: out,
  };
}

export function buildRecoveryStatus(input) {
  const evaluated = evaluateRebootRecovery(input.components || {});
  const proposal = buildWindowsUpdateActiveHoursProposal();
  return {
    schemaVersion: 1,
    kind: REBOOT_STATUS_KIND,
    bootAt: String(input.bootAt || ""),
    recoveredAt: String(input.recoveredAt || ""),
    recovered: evaluated.recovered,
    label: evaluated.label,
    components: evaluated.components,
    updateActiveHours: {
      proposalId: proposal.proposalId,
      applied: false,
      awaitingApproval: true,
      activeHoursStart: proposal.activeHoursStart,
      activeHoursEnd: proposal.activeHoursEnd,
      timezone: proposal.timezone,
      updateSettingsChanged: false,
    },
  };
}

export function rebootRecoveryDir(env = process.env) {
  if (env.RICK_REBOOT_RECOVERY_DIR) return path.resolve(env.RICK_REBOOT_RECOVERY_DIR);
  const hermes =
    env.HERMES_HOME ||
    (env.LOCALAPPDATA
      ? path.join(env.LOCALAPPDATA, "hermes")
      : "/mnt/c/Users/falle/AppData/Local/hermes");
  return path.join(hermes, "rick-survive-reboots");
}

function readJson(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  const raw = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

function padHour(hour) {
  return String(hour).padStart(2, "0") + ":00";
}

function updateLabel(applied) {
  const hours = activeHoursFromQuietHours();
  const span = padHour(hours.startHour) + "-" + padHour(hours.endHour);
  if (applied) return `APPLIED · ${span} ${hours.timezone}`;
  return `PROPOSED · not applied · ${span} ${hours.timezone}`;
}

function componentsLabel(components, present) {
  if (!present) return "no reboot recorded";
  return [
    `rick ${components.rick}`,
    `keepalive ${components.keepalive}`,
    `gate poll ${components.gatePoll}`,
    `discord ${components.discord}`,
  ].join(" · ");
}

function stateSaysApplied(state) {
  if (!state || typeof state !== "object") return false;
  return (
    state.kind === UPDATE_STATE_KIND &&
    state.proposalId === UPDATE_PROPOSAL_ID &&
    state.applied === true &&
    state.activeHoursStart === 7 &&
    state.activeHoursEnd === 22 &&
    state.timezone === QUIET_HOURS_TIMEZONE
  );
}

export function readRebootRecoveryStatus(dirOrFile, env = process.env) {
  const statusPath = !dirOrFile
    ? path.join(rebootRecoveryDir(env), "LAST_REBOOT.json")
    : String(dirOrFile).endsWith(".json")
      ? dirOrFile
      : path.join(dirOrFile, "LAST_REBOOT.json");
  const statePath = path.join(path.dirname(statusPath), "UPDATE_ACTIVE_HOURS_STATE.json");
  const emptyComponents = {
    rick: "DOWN",
    keepalive: "DOWN",
    gatePoll: "DOWN",
    discord: "DOWN",
  };
  const base = {
    present: false,
    recovered: false,
    label: "NO",
    bootAt: "",
    recoveredAt: "",
    components: emptyComponents,
    componentsLabel: "no reboot recorded",
    updateApplied: false,
    updateLabel: updateLabel(false),
    proposalId: UPDATE_PROPOSAL_ID,
    path: statusPath,
  };
  try {
    let applied = false;
    try {
      applied = stateSaysApplied(readJson(statePath));
    } catch {
      applied = false;
    }
    if (!existsSync(statusPath)) {
      return { ...base, updateApplied: applied, updateLabel: updateLabel(applied) };
    }
    const parsed = readJson(statusPath);
    const evaluated = evaluateRebootRecovery((parsed && parsed.components) || {});
    const embedded = parsed && parsed.updateActiveHours;
    if (!applied && embedded && typeof embedded === "object") {
      applied = stateSaysApplied({
        kind: UPDATE_STATE_KIND,
        proposalId: embedded.proposalId,
        applied: embedded.applied,
        activeHoursStart: embedded.activeHoursStart,
        activeHoursEnd: embedded.activeHoursEnd,
        timezone: embedded.timezone,
      });
    }
    return {
      present: true,
      recovered: evaluated.recovered,
      label: evaluated.label,
      bootAt: String((parsed && parsed.bootAt) || ""),
      recoveredAt: String((parsed && parsed.recoveredAt) || ""),
      components: evaluated.components,
      componentsLabel: componentsLabel(evaluated.components, true),
      updateApplied: applied,
      updateLabel: updateLabel(applied),
      proposalId: UPDATE_PROPOSAL_ID,
      path: statusPath,
    };
  } catch {
    return {
      ...base,
      present: true,
      componentsLabel: "STATUS_UNREADABLE",
      updateLabel: updateLabel(false),
    };
  }
}
