/**
 * Chat integration for Stage 2A local action broker.
 * Distinguishes approved structured actions from unrestricted shell requests.
 */

import { executeLocalAction, localActionsCapabilitySummary } from "./index.js";
import { AUTHORITY_CLASSES } from "./authority.js";
import { classifySensitivity } from "../task-command.js";

/**
 * Detect approved Stage 2A operational intents (natural language).
 * Phrases intentionally avoid bare "powershell"/"shell" so sensitivity
 * classification does not block them; positive unrestricted shell still blocks.
 *
 * @param {string} text
 * @returns {{ actionId: string, authorityClass: string } | null}
 */
export function matchLocalActionIntent(text) {
  const t = String(text || "").trim();
  if (!t) return null;

  // Never treat unrestricted shell enablement as an action intent.
  const sens = classifySensitivity(t);
  if (sens.sensitivity === "sensitive" && sens.reason === "unrestricted_shell") {
    return null;
  }

  if (
    /run\s+(the\s+)?(canonical\s+)?(rick\s+)?sync\b/i.test(t) ||
    /canonical\s+rick\s+sync/i.test(t) ||
    /rick_canonical_sync/i.test(t)
  ) {
    return {
      actionId: "powershell.rick_canonical_sync",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    };
  }

  if (
    /run\s+(the\s+)?(control\s+center|cc)\s+tests\b/i.test(t) ||
    /control\s+center\s+test\s+suite/i.test(t) ||
    /run_control_center_tests/i.test(t)
  ) {
    return {
      actionId: "powershell.run_control_center_tests",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    };
  }

  if (
    /build\s+(the\s+)?(latest\s+)?(rick\s+)?control\s+center\s+installer/i.test(
      t,
    ) ||
    /package\s+(the\s+)?(rick\s+)?control\s+center/i.test(t) ||
    /build_control_center_installer/i.test(t)
  ) {
    return {
      actionId: "powershell.build_control_center_installer",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    };
  }

  if (
    /copy\s+(the\s+)?(verified\s+)?(installer|setup)\s+to\s+(the\s+)?desktop/i.test(
      t,
    ) ||
    /copy_verified_installer/i.test(t)
  ) {
    return {
      actionId: "powershell.copy_verified_installer_to_desktop",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    };
  }

  if (
    /control\s+center\s+(process\s+)?status/i.test(t) ||
    /is\s+(the\s+)?(rick\s+)?control\s+center\s+running/i.test(t)
  ) {
    return {
      actionId: "powershell.control_center_process_status",
      authorityClass: AUTHORITY_CLASSES.READ_ONLY,
    };
  }

  if (
    /^(please\s+)?(start|launch)\s+(the\s+)?(rick\s+)?control\s+center\b/i.test(
      t,
    ) ||
    /\bstart_control_center\b/i.test(t)
  ) {
    return {
      actionId: "powershell.start_control_center",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    };
  }

  if (
    /restart\s+(the\s+)?(rick\s+)?control\s+center\b/i.test(t) ||
    /\brestart_control_center\b/i.test(t)
  ) {
    return {
      actionId: "powershell.restart_control_center",
      authorityClass: AUTHORITY_CLASSES.BOUNDED_REPAIR,
    };
  }

  return null;
}

export function isLocalActionIntent(text) {
  return matchLocalActionIntent(text) != null;
}

/**
 * Deterministic chat handler for Stage 2A actions.
 * Returns null when not an action intent.
 * BOUNDED_REPAIR returns waiting-approval text without executing.
 *
 * @param {string} text
 * @param {object} [opts]
 * @returns {Promise<string|null>}
 */
export async function tryLocalActionChatAnswer(text, opts = {}) {
  const matched = matchLocalActionIntent(text);
  if (!matched) return null;

  if (matched.authorityClass === AUTHORITY_CLASSES.BOUNDED_REPAIR) {
    return [
      "BOUNDED_REPAIR action recognized: powershell.restart_control_center",
      "This requires an approved bound approval before execution.",
      "Chat wording alone does not authorize repair.",
      "ARBITRARY_POWERSHELL = NO · MODEL_GENERATED_SHELL = NO",
      "Create/approve a LOCAL_ACTION_RESTART_CONTROL_CENTER bound approval, then retry via local_action.execute.",
    ].join("\n");
  }

  const result = await executeLocalAction({
    actionId: matched.actionId,
    validatedParams: {},
    actor: opts.actor || "rick-chat",
    sessionId: opts.sessionId,
    chatSessionId: opts.chatSessionId,
    auditFile: opts.auditFile,
    deps: opts.deps,
  });

  return formatLocalActionReply(matched.actionId, result);
}

export function formatLocalActionReply(actionId, result) {
  const lines = [
    `Local action broker (Stage 2A) — actionId=${actionId}`,
    `STATUS = ${result.status || (result.ok ? "OK" : "BLOCKED")}`,
    `EVIDENCE_ID = ${result.evidenceId || "UNKNOWN"}`,
    `AUTHORITY_CLASS = ${result.authorityClass || "UNKNOWN"}`,
    `EPISTEMOLOGY = ${result.epistemology || "UNKNOWN"}`,
  ];
  if (result.errorCode) lines.push(`ERROR = ${result.errorCode}`);
  if (result.message) lines.push(`MESSAGE = ${result.message}`);
  if (result.observedSourceCommit) {
    lines.push(`OBSERVED_SOURCE_COMMIT = ${result.observedSourceCommit}`);
  }
  if (result.verdict) lines.push(`VERDICT = ${result.verdict}`);
  if (result.counts) {
    lines.push(
      `TEST_COUNTS = pass=${result.counts.pass} fail=${result.counts.fail} tests=${result.counts.tests}`,
    );
  }
  if (result.installerPath) lines.push(`INSTALLER_PATH = ${result.installerPath}`);
  if (result.installerSha256) {
    lines.push(`INSTALLER_SHA256 = ${result.installerSha256}`);
  }
  if (result.PACKAGED_CONTROL_CENTER_COMMIT_VALID) {
    lines.push(
      `PACKAGED_CONTROL_CENTER_COMMIT_VALID = ${result.PACKAGED_CONTROL_CENTER_COMMIT_VALID}`,
    );
  }
  if (result.destinationPath) {
    lines.push(`DESTINATION = ${result.destinationPath}`);
  }
  if (typeof result.running === "boolean") {
    lines.push(`RUNNING = ${result.running ? "YES" : "NO"}`);
  }
  if (result.sha256) lines.push(`SHA256 = ${result.sha256}`);
  lines.push(
    "MODEL_GENERATED_SHELL = NO · ARBITRARY_POWERSHELL = NO · GIT_PUSH = DEFERRED_STAGE_2B",
  );
  return lines.join("\n");
}

export function localActionsSystemHint() {
  const cap = localActionsCapabilitySummary();
  return [
    "Stage 2A local action broker: local_action.execute({ actionId, validatedParams }).",
    `Approved actions: ${cap.actions.join(", ")}`,
    "Never invent PowerShell -Command text. Never claim arbitrary shell.",
    `GIT_PUSH_CAPABILITY=${cap.gitPushCapability}.`,
    "Diagnostician remains READ-ONLY and cannot execute these actions.",
  ].join(" ");
}
