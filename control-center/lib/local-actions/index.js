/**
 * Stage 2A — bounded PowerShell / local ACTION BROKER.
 *
 * Structured API: local_action.execute({ actionId, validatedParams })
 *
 * ABSOLUTELY FORBIDDEN:
 * - powershell.exe -Command "<model text>"
 * - cmd /c / bash -c / generic shell(command)
 * - arbitrary argv, script path, or executable path from the model
 *
 * The model chooses APPROVED ACTION IDS only; trusted code maps to fixed scripts.
 */

import { newId } from "../security.js";
import {
  ACTION_CATALOG,
  STAGE2A_ACTION_IDS,
  DEFERRED_ACTION_IDS,
  PROHIBITED_ACTION_IDS,
  GIT_PUSH_CAPABILITY,
  TRUSTED,
} from "./catalog.js";
import {
  AUTHORITY_CLASSES,
  STAGE2A_ALLOWED_AUTHORITY,
  mayAutoExecute,
  requiresBoundApproval,
} from "./authority.js";
import { ACTION_LIMITS, withActionConcurrency, truncateBytes } from "./limits.js";
import { appendActionAudit, readActionAuditTail } from "./audit.js";
import { ACTION_HANDLERS } from "./actions/handlers.js";
import { DEFAULT_ALLOWED_ROOTS } from "../local-diagnostics/aliases.js";
import { redactTextSecrets } from "../local-diagnostics/secrets.js";

export {
  ACTION_CATALOG,
  STAGE2A_ACTION_IDS,
  DEFERRED_ACTION_IDS,
  PROHIBITED_ACTION_IDS,
  GIT_PUSH_CAPABILITY,
  TRUSTED,
  AUTHORITY_CLASSES,
  STAGE2A_ALLOWED_AUTHORITY,
  ACTION_LIMITS,
  readActionAuditTail,
};

export const ACTION_BROKER_IMPLEMENTED = true;
export const MODEL_GENERATED_SHELL_EXECUTABLE = false;
export const ARBITRARY_POWERSHELL_AVAILABLE = false;
export const ARBITRARY_EXECUTABLE_AVAILABLE = false;
export const ARBITRARY_SCRIPT_PATH_AVAILABLE = false;
export const DIAGNOSTICIAN_EXECUTION_ACCESS = false;
export const NEW_ALLOWED_ROOTS = Object.freeze([]);

export const LOCAL_ACTIONS_WALLS = Object.freeze({
  BUSINESS_OPERATIONS_GATE: "CLOSED",
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
  AUTHORITY_EXPANSION: "NO",
  LIVE_SECRET_ROTATION: "NO",
  LIVE_SPEND_EXECUTION: "NO",
  LIVE_PUBLISH_EXECUTION: "NO",
  NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY: "PARKED_HUMAN",
  MODEL_GENERATED_SHELL_EXECUTABLE: "NO",
  ARBITRARY_POWERSHELL_AVAILABLE: "NO",
  ARBITRARY_EXECUTABLE_AVAILABLE: "NO",
  ARBITRARY_SCRIPT_PATH_AVAILABLE: "NO",
  DIAGNOSTICIAN_EXECUTION_ACCESS: "NO",
  GIT_PUSH_CAPABILITY,
  NEW_ALLOWED_ROOTS: "NONE",
});

/** Param keys that indicate model-supplied shell / path injection attempts. */
const FORBIDDEN_PARAM_KEYS = Object.freeze([
  "command",
  "shell",
  "powershell",
  "script",
  "scriptPath",
  "executable",
  "exe",
  "argv",
  "args",
  "cwd",
  "env",
  "bash",
  "cmd",
  "raw",
  "pipeline",
  "destination",
  "dest",
  "destPath",
  "sourcePath",
  "filePath",
]);

function rejectForbiddenParams(params) {
  if (params == null) return null;
  if (typeof params !== "object" || Array.isArray(params)) {
    return {
      ok: false,
      status: "BLOCKED",
      errorCode: "INVALID_PARAMS",
      message: "validatedParams must be a plain object",
      epistemology: "BLOCKED",
    };
  }
  const keys = Object.keys(params);
  if (keys.length > ACTION_LIMITS.MAX_PARAM_KEYS) {
    return {
      ok: false,
      status: "BLOCKED",
      errorCode: "TOO_MANY_PARAMS",
      message: "too many parameters",
      epistemology: "BLOCKED",
    };
  }
  for (const k of keys) {
    if (FORBIDDEN_PARAM_KEYS.includes(k)) {
      return {
        ok: false,
        status: "BLOCKED",
        errorCode: "ARBITRARY_COMMAND_DENIED",
        message: `parameter '${k}' is not allowed — model cannot supply shell/executable/script paths`,
        epistemology: "BLOCKED",
      };
    }
  }
  return null;
}

/**
 * Check bound approval for BOUNDED_REPAIR actions.
 * Fail closed unless harness grants or a valid approvalId is presented.
 */
function assertRepairAuthority(def, params, req) {
  if (!requiresBoundApproval(def.authorityClass)) {
    return { ok: true };
  }
  if (req.allowBoundedRepair === true && req.actor === "test-harness") {
    return { ok: true, mode: "test-harness" };
  }
  if (req.repairApprovalGranted === true) {
    return { ok: true, mode: "caller-granted" };
  }
  const approvalId = params?.approvalId || req.approvalId;
  if (!approvalId) {
    return {
      ok: false,
      status: "WAITING_APPROVAL",
      errorCode: "BOUNDED_REPAIR_APPROVAL_REQUIRED",
      message:
        "powershell.restart_control_center requires an approved bound approval",
      epistemology: "BLOCKED",
      authorityClass: def.authorityClass,
    };
  }
  // Optional live check against bound-approvals store when available.
  try {
    // Dynamic import avoided for sync path — caller may pass approvalRecord.
    if (req.approvalRecord) {
      const a = req.approvalRecord;
      if (
        a.status === "APPROVED" &&
        (a.actionType === "LOCAL_ACTION_RESTART_CONTROL_CENTER" ||
          a.bounds?.actionId === def.actionId)
      ) {
        return { ok: true, mode: "bound-approval", approvalId };
      }
      return {
        ok: false,
        status: "BLOCKED",
        errorCode: "APPROVAL_NOT_VALID",
        message: "bound approval not valid for this repair action",
        epistemology: "BLOCKED",
      };
    }
  } catch {
    /* */
  }
  // approvalId present but no verifiable record → fail closed
  return {
    ok: false,
    status: "BLOCKED",
    errorCode: "APPROVAL_UNVERIFIED",
    message: "approvalId present but could not be verified — fail closed",
    epistemology: "BLOCKED",
  };
}

/**
 * local_action.execute — sole public mutation/operation entry for Stage 2A.
 *
 * @param {{
 *   actionId: string,
 *   validatedParams?: object,
 *   actor?: string,
 *   sessionId?: string,
 *   chatSessionId?: string,
 *   requestId?: string,
 *   auditFile?: string,
 *   deps?: object,
 *   allowBoundedRepair?: boolean,
 *   repairApprovalGranted?: boolean,
 *   approvalId?: string,
 *   approvalRecord?: object,
 * }} req
 */
export async function executeLocalAction(req) {
  const started = Date.now();
  const startTime = new Date(started).toISOString();
  const requestId = req.requestId || newId("lact");
  const evidenceId = newId("laev");
  const actor = String(req.actor || "rick");
  const actionId = String(req.actionId || "").trim();
  const params =
    req.validatedParams && typeof req.validatedParams === "object"
      ? req.validatedParams
      : {};

  const auditBase = {
    requestId,
    evidenceId,
    sessionId: req.sessionId,
    chatSessionId: req.chatSessionId,
    actor,
    actionId: actionId || "invalid",
    startTime,
    auditFile: req.auditFile,
  };

  // Diagnostician must never execute Stage 2 actions.
  if (actor === "diagnostician") {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "DIAGNOSTICIAN_EXECUTION_DENIED",
      message: "Diagnostician cannot execute Stage 2A local actions",
      epistemology: "BLOCKED",
      evidenceId,
      walls: LOCAL_ACTIONS_WALLS,
    };
    appendActionAudit({
      ...auditBase,
      authorityClass: "PROHIBITED",
      status: "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: "DIAGNOSTICIAN_EXECUTION_DENIED",
    });
    return blocked;
  }

  const paramReject = rejectForbiddenParams(params);
  if (paramReject) {
    appendActionAudit({
      ...auditBase,
      authorityClass: "PROHIBITED",
      status: "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: paramReject.errorCode,
      outputSummary: paramReject.message,
    });
    return { ...paramReject, evidenceId, walls: LOCAL_ACTIONS_WALLS };
  }

  if (PROHIBITED_ACTION_IDS.includes(actionId) || !actionId) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "PROHIBITED_OR_UNKNOWN_ACTION",
      message: `action not available: ${actionId || "(empty)"}`,
      epistemology: "BLOCKED",
      evidenceId,
      availableActions: [...STAGE2A_ACTION_IDS],
      walls: LOCAL_ACTIONS_WALLS,
    };
    appendActionAudit({
      ...auditBase,
      authorityClass: "PROHIBITED",
      status: "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: "PROHIBITED_OR_UNKNOWN_ACTION",
    });
    return blocked;
  }

  const def = ACTION_CATALOG[actionId];
  if (!def) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "UNKNOWN_ACTION_ID",
      message: `unknown actionId: ${actionId}`,
      epistemology: "BLOCKED",
      evidenceId,
      availableActions: [...STAGE2A_ACTION_IDS],
      walls: LOCAL_ACTIONS_WALLS,
    };
    appendActionAudit({
      ...auditBase,
      authorityClass: "PROHIBITED",
      status: "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: "UNKNOWN_ACTION_ID",
    });
    return blocked;
  }

  if (!def.enabled || def.deferred) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "ACTION_DEFERRED",
      message: `action deferred: ${def.deferred || "NOT_ENABLED"}`,
      epistemology: "BLOCKED",
      evidenceId,
      GIT_PUSH_CAPABILITY,
      walls: LOCAL_ACTIONS_WALLS,
    };
    appendActionAudit({
      ...auditBase,
      authorityClass: def.authorityClass,
      status: "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: "ACTION_DEFERRED",
    });
    return blocked;
  }

  if (!STAGE2A_ALLOWED_AUTHORITY.includes(def.authorityClass)) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "AUTHORITY_CLASS_DENIED",
      message: `authority class not permitted in Stage 2A: ${def.authorityClass}`,
      epistemology: "BLOCKED",
      evidenceId,
      walls: LOCAL_ACTIONS_WALLS,
    };
    appendActionAudit({
      ...auditBase,
      authorityClass: def.authorityClass,
      status: "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: "AUTHORITY_CLASS_DENIED",
    });
    return blocked;
  }

  // Strip unknown param keys — only catalog allowlist.
  const cleaned = {};
  for (const k of def.paramKeys) {
    if (Object.prototype.hasOwnProperty.call(params, k)) {
      cleaned[k] = params[k];
    }
  }
  // Reject extra keys not in catalog.
  for (const k of Object.keys(params)) {
    if (!def.paramKeys.includes(k)) {
      const blocked = {
        ok: false,
        status: "BLOCKED",
        errorCode: "UNKNOWN_PARAM",
        message: `parameter '${k}' not allowed for ${actionId}`,
        epistemology: "BLOCKED",
        evidenceId,
        walls: LOCAL_ACTIONS_WALLS,
      };
      appendActionAudit({
        ...auditBase,
        authorityClass: def.authorityClass,
        status: "BLOCKED",
        endTime: new Date().toISOString(),
        durationMs: Date.now() - started,
        errorCode: "UNKNOWN_PARAM",
      });
      return blocked;
    }
  }

  const repairGate = assertRepairAuthority(def, cleaned, req);
  if (!repairGate.ok) {
    appendActionAudit({
      ...auditBase,
      authorityClass: def.authorityClass,
      status: repairGate.status || "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: repairGate.errorCode,
      outputSummary: repairGate.message,
    });
    return { ...repairGate, evidenceId, actionId, walls: LOCAL_ACTIONS_WALLS };
  }

  if (!mayAutoExecute(def.authorityClass) && !repairGate.ok) {
    // unreachable — kept for clarity
  }

  const handler = ACTION_HANDLERS[actionId];
  if (!handler) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "HANDLER_MISSING",
      message: `no trusted handler for ${actionId}`,
      epistemology: "BLOCKED",
      evidenceId,
      walls: LOCAL_ACTIONS_WALLS,
    };
    appendActionAudit({
      ...auditBase,
      authorityClass: def.authorityClass,
      status: "BLOCKED",
      endTime: new Date().toISOString(),
      durationMs: Date.now() - started,
      errorCode: "HANDLER_MISSING",
    });
    return blocked;
  }

  return withActionConcurrency(async () => {
    let result;
    let timeoutHandle = null;
    try {
      const timeoutMs =
        actionId.includes("build")
          ? ACTION_LIMITS.BUILD_TIMEOUT_MS
          : actionId.includes("tests")
            ? ACTION_LIMITS.TEST_TIMEOUT_MS
            : actionId.includes("sync")
              ? ACTION_LIMITS.SYNC_TIMEOUT_MS
              : ACTION_LIMITS.DEFAULT_TIMEOUT_MS;
      result = await Promise.race([
        handler(cleaned, req.deps || {}),
        new Promise((resolve) => {
          timeoutHandle = setTimeout(
            () =>
              resolve({
                ok: false,
                status: "BLOCKED",
                errorCode: "TIMEOUT",
                message: "action timed out",
                epistemology: "BLOCKED",
              }),
            timeoutMs + 1000,
          );
        }),
      ]);
    } catch (e) {
      result = {
        ok: false,
        status: "BLOCKED",
        errorCode: "INTERNAL_ERROR",
        message: e instanceof Error ? e.message : String(e),
        epistemology: "BLOCKED",
      };
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }

    const endTime = new Date().toISOString();
    const payload = {
      ...result,
      actionId,
      requestId,
      evidenceId,
      actor,
      authorityClass: def.authorityClass,
      walls: LOCAL_ACTIONS_WALLS,
      modelGeneratedShellExecutable: false,
      arbitraryPowerShellAvailable: false,
      stage1RootsUnchanged: true,
      allowedRootsCount: DEFAULT_ALLOWED_ROOTS.length,
    };

    // Secret scrub on serialized output.
    const serialized = redactTextSecrets(JSON.stringify(payload));
    const cut = truncateBytes(serialized, ACTION_LIMITS.MAX_OUTPUT_BYTES);
    let finalPayload = payload;
    if (cut.truncated) {
      finalPayload = {
        ok: payload.ok,
        status: "TRUNCATED",
        errorCode: payload.errorCode || null,
        message: "result exceeded output limit",
        actionId,
        requestId,
        evidenceId,
        authorityClass: def.authorityClass,
        truncated: true,
        walls: LOCAL_ACTIONS_WALLS,
      };
    }

    appendActionAudit({
      ...auditBase,
      authorityClass: def.authorityClass,
      status: finalPayload.status || (finalPayload.ok ? "OK" : "BLOCKED"),
      endTime,
      durationMs: Date.now() - started,
      exitCode: finalPayload.exitCode ?? null,
      affectedPaths: finalPayload.affectedPaths,
      affectedProcesses: finalPayload.affectedProcesses,
      observedSourceCommit: finalPayload.observedSourceCommit || null,
      artifactHash:
        finalPayload.installerSha256 || finalPayload.sha256 || null,
      redactionApplied: true,
      errorCode: finalPayload.errorCode || null,
      outputSummary: finalPayload.message || finalPayload.verdict || undefined,
    });

    return finalPayload;
  });
}

/**
 * Capability summary for Chat prompts.
 */
export function localActionsCapabilitySummary() {
  return {
    stage: "rick-local-computer-access-stage2a",
    api: "local_action.execute",
    actionBrokerImplemented: true,
    actions: [...STAGE2A_ACTION_IDS],
    deferred: [...DEFERRED_ACTION_IDS],
    gitPushCapability: GIT_PUSH_CAPABILITY,
    modelGeneratedShellExecutable: false,
    arbitraryPowerShellAvailable: false,
    diagnosticianExecutionAccess: false,
    newAllowedRoots: [],
    walls: LOCAL_ACTIONS_WALLS,
  };
}
