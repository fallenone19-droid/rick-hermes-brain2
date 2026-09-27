/**
 * Stage 1 — bounded READ-ONLY local computer diagnostics for Rick Chat.
 *
 * ABSOLUTE SAFETY:
 * - No arbitrary shell / PowerShell / cmd
 * - No write / repair / admin / registry / network mutation
 * - Allowlisted Rick roots only
 * - Secret denylist + redaction
 * - Timeouts, size limits, concurrency limits, durable audit
 */

import { newId } from "../security.js";
import { buildPathConfig, listAliasNames, DEFAULT_ALLOWED_ROOTS } from "./aliases.js";
import { LIMITS, withConcurrencyLimit, truncateBytes } from "./limits.js";
import { appendDiagnosticAudit } from "./audit-log.js";
import { TOOL_HANDLERS, STRUCTURED_TOOLS, KNOWN_PROCESS_IDS } from "./tools.js";

export {
  STRUCTURED_TOOLS,
  KNOWN_PROCESS_IDS,
  DEFAULT_ALLOWED_ROOTS,
  LIMITS,
};
export { listAliasNames, buildPathConfig };
export { readDiagnosticAuditTail } from "./audit-log.js";
export {
  latestDiagnosticObservation,
  completeSetCompositeObservation,
  latestObservationForSyncComponent,
  SYNC_COMPONENT_PROBE_TOOLS,
  SYNC_SECTION_PROBE_TOOLS,
} from "./audit-log.js";

/** Walls — Stage 1 does not weaken any of these. */
export const LOCAL_DIAGNOSTICS_WALLS = Object.freeze({
  BUSINESS_OPERATIONS_GATE: "CLOSED",
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
  AUTHORITY_EXPANSION: "NO",
  LIVE_SECRET_ROTATION: "NO",
  LIVE_SPEND_EXECUTION: "NO",
  LIVE_PUBLISH_EXECUTION: "NO",
  NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY: "PARKED_HUMAN",
  HOURLY_UNATTENDED_POLLING: "OFF",
  ARBITRARY_SHELL_AVAILABLE: "NO",
  ARBITRARY_POWERSHELL_AVAILABLE: "NO",
  WRITE_TOOLS_AVAILABLE: "NO",
  REPAIR_TOOLS_AVAILABLE: "NO",
});

export const ARBITRARY_SHELL_AVAILABLE = false;
export const WRITE_TOOLS_AVAILABLE = false;

/**
 * Forbidden entry points — explicitly absent from the public API.
 * Tests assert these symbols are not exported / not callable via invoke.
 */
export const FORBIDDEN_TOOL_NAMES = Object.freeze([
  "shell",
  "exec",
  "command",
  "powershell",
  "pwsh",
  "cmd",
  "bash",
  "run",
  "filesystem.write",
  "filesystem.delete",
  "git.fetch",
  "git.pull",
  "git.push",
  "process.kill",
  "repair",
  "mutate",
]);

/**
 * @param {{
 *   tool: string,
 *   input?: object,
 *   sessionId?: string,
 *   chatSessionId?: string,
 *   requestId?: string,
 *   pathConfig?: ReturnType<typeof buildPathConfig>,
 *   extraRoots?: string[],
 *   aliasOverrides?: Record<string, string>,
 *   auditFile?: string,
 *   actor?: string,
 * }} req
 */
export async function invokeLocalDiagnosticTool(req) {
  const started = Date.now();
  const requestId = req.requestId || newId("ldiag");
  const toolName = String(req.tool || "").trim();
  const input = req.input && typeof req.input === "object" ? req.input : {};

  // Reject command-string style payloads immediately.
  if (
    Object.prototype.hasOwnProperty.call(input, "command") ||
    Object.prototype.hasOwnProperty.call(input, "shell") ||
    Object.prototype.hasOwnProperty.call(input, "powershell") ||
    Object.prototype.hasOwnProperty.call(input, "script")
  ) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "ARBITRARY_COMMAND_DENIED",
      message: "arbitrary command strings are not available",
      epistemology: "BLOCKED",
      walls: LOCAL_DIAGNOSTICS_WALLS,
    };
    appendDiagnosticAudit({
      requestId,
      sessionId: req.sessionId,
      chatSessionId: req.chatSessionId,
      toolName: toolName || "invalid",
      targetAlias: input.target || input.repo || null,
      status: "BLOCKED",
      durationMs: Date.now() - started,
      bytesReturned: 0,
      redactionApplied: false,
      errorCode: "ARBITRARY_COMMAND_DENIED",
      auditFile: req.auditFile,
    });
    return blocked;
  }

  if (FORBIDDEN_TOOL_NAMES.includes(toolName) || !STRUCTURED_TOOLS.includes(toolName)) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: "UNKNOWN_OR_FORBIDDEN_TOOL",
      message: `tool not available: ${toolName || "(empty)"}`,
      epistemology: "BLOCKED",
      availableTools: [...STRUCTURED_TOOLS],
      walls: LOCAL_DIAGNOSTICS_WALLS,
    };
    appendDiagnosticAudit({
      requestId,
      sessionId: req.sessionId,
      chatSessionId: req.chatSessionId,
      chatRequestId: req.chatRequestId || null,
      clientRequestId: req.clientRequestId || null,
      toolName: toolName || "invalid",
      targetAlias: input.target || input.repo || null,
      status: "BLOCKED",
      durationMs: Date.now() - started,
      bytesReturned: 0,
      redactionApplied: false,
      errorCode: "UNKNOWN_OR_FORBIDDEN_TOOL",
      auditFile: req.auditFile,
    });
    return blocked;
  }

  const cfg =
    req.pathConfig ||
    buildPathConfig({
      extraRoots: req.extraRoots,
      aliasOverrides: req.aliasOverrides,
    });

  const handler = TOOL_HANDLERS[toolName];

  return withConcurrencyLimit(async () => {
    let result;
    try {
      result = await Promise.race([
        handler(input, cfg),
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                ok: false,
                status: "BLOCKED",
                errorCode: "TIMEOUT",
                message: "operation timed out",
                epistemology: "BLOCKED",
              }),
            LIMITS.DEFAULT_TIMEOUT_MS + LIMITS.GIT_TIMEOUT_MS,
          ),
        ),
      ]);
    } catch (e) {
      result = {
        ok: false,
        status: "BLOCKED",
        errorCode: "INTERNAL_ERROR",
        message: e instanceof Error ? e.message : String(e),
        epistemology: "BLOCKED",
      };
    }

    const payload = {
      ...result,
      tool: toolName,
      requestId,
      walls: LOCAL_DIAGNOSTICS_WALLS,
      arbitraryShellAvailable: false,
      writeToolsAvailable: false,
    };

    const serialized = JSON.stringify(payload);
    const cut = truncateBytes(serialized, LIMITS.MAX_OUTPUT_BYTES);
    let finalPayload = payload;
    if (cut.truncated) {
      finalPayload = {
        ok: payload.ok,
        status: "TRUNCATED",
        errorCode: payload.errorCode || null,
        message: "result exceeded output limit",
        epistemology: payload.epistemology || "OBSERVED",
        tool: toolName,
        requestId,
        truncated: true,
        preview: cut.text.slice(0, 2000),
        walls: LOCAL_DIAGNOSTICS_WALLS,
      };
    }

    appendDiagnosticAudit({
      requestId,
      sessionId: req.sessionId,
      chatSessionId: req.chatSessionId,
      chatRequestId: req.chatRequestId || null,
      clientRequestId: req.clientRequestId || null,
      toolName,
      targetAlias: input.target || input.repo || input.component || null,
      status: finalPayload.status || (finalPayload.ok ? "OK" : "BLOCKED"),
      durationMs: Date.now() - started,
      bytesReturned: cut.bytes,
      redactionApplied: Boolean(finalPayload.redactionApplied),
      errorCode: finalPayload.errorCode || null,
      auditFile: req.auditFile,
      detail: finalPayload.message || undefined,
    });

    return finalPayload;
  });
}

/**
 * Capability descriptor for Chat / Diagnostician prompts.
 */
export function localDiagnosticsCapabilitySummary() {
  return {
    stage: "rick-local-computer-access-readonly-stage1",
    readOnly: true,
    arbitraryShellAvailable: false,
    writeToolsAvailable: false,
    tools: [...STRUCTURED_TOOLS],
    aliases: listAliasNames(buildPathConfig()),
    knownProcessIds: [...KNOWN_PROCESS_IDS],
    walls: LOCAL_DIAGNOSTICS_WALLS,
  };
}
