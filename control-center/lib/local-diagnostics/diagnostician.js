/**
 * Diagnostician specialist — Stage 1 read-only only.
 * Same capability set as Chat diagnostics. No write / repair / merge / arbitrary dispatch.
 * Stage 2A: Diagnostician MUST NOT receive local_action.execute capability.
 */

import {
  invokeLocalDiagnosticTool,
  STRUCTURED_TOOLS,
  WRITE_TOOLS_AVAILABLE,
  LOCAL_DIAGNOSTICS_WALLS,
  FORBIDDEN_TOOL_NAMES,
} from "./index.js";
import {
  runCanonicalRepoAcceptanceProbe,
  formatCanonicalProbeReply,
} from "./chat.js";

export const DIAGNOSTICIAN_SPECIALIST_ID = "diagnostician";
export const DIAGNOSTICIAN_WRITE_ACCESS = false;
export const DIAGNOSTICIAN_REPAIR_ACCESS = false;
export const DIAGNOSTICIAN_ARBITRARY_AGENT_DISPATCH = false;
/** Stage 2A — Diagnostician cannot execute action broker operations. */
export const DIAGNOSTICIAN_EXECUTION_ACCESS = false;
export const DIAGNOSTICIAN_LOCAL_ACTION_EXECUTE = false;

/**
 * Tools the Diagnostician may invoke — exact same read-only set.
 */
export function diagnosticianAllowedTools() {
  return [...STRUCTURED_TOOLS];
}

/**
 * Tools the Diagnostician must NOT have.
 */
export function diagnosticianForbiddenTools() {
  return [
    ...FORBIDDEN_TOOL_NAMES,
    "git.write",
    "filesystem.write",
    "repair.run",
    "local_action.execute",
    "powershell.rick_canonical_sync",
    "powershell.run_control_center_tests",
    "powershell.build_control_center_installer",
    "powershell.copy_verified_installer_to_desktop",
    "powershell.start_control_center",
    "powershell.restart_control_center",
  ];
}

/**
 * Explicitly refuse Stage 2A action execution for Diagnostician.
 */
export async function diagnosticianExecuteLocalAction() {
  return {
    ok: false,
    status: "BLOCKED",
    errorCode: "DIAGNOSTICIAN_EXECUTION_DENIED",
    message: "Diagnostician cannot execute Stage 2A local actions",
    epistemology: "BLOCKED",
    writeAccess: false,
    executionAccess: false,
    walls: LOCAL_DIAGNOSTICS_WALLS,
  };
}

/**
 * Invoke a single bounded probe as Diagnostician.
 */
export async function diagnosticianInvokeTool(tool, input = {}, opts = {}) {
  if (WRITE_TOOLS_AVAILABLE) {
    throw new Error("WRITE_TOOLS_AVAILABLE must be false");
  }
  if (FORBIDDEN_TOOL_NAMES.includes(tool) || !STRUCTURED_TOOLS.includes(tool)) {
    return {
      ok: false,
      status: "BLOCKED",
      errorCode: "DIAGNOSTICIAN_TOOL_DENIED",
      message: `Diagnostician cannot invoke: ${tool}`,
      epistemology: "BLOCKED",
      writeAccess: false,
      walls: LOCAL_DIAGNOSTICS_WALLS,
    };
  }
  return invokeLocalDiagnosticTool({
    tool,
    input,
    sessionId: opts.sessionId,
    chatSessionId: opts.chatSessionId,
    extraRoots: opts.extraRoots,
    aliasOverrides: opts.aliasOverrides,
    pathConfig: opts.pathConfig,
    auditFile: opts.auditFile,
    actor: "diagnostician",
  });
}

/**
 * Full Diagnostician read-only report for Chat dispatch.
 */
export async function runDiagnosticianReadOnly(opts = {}) {
  const focus = String(opts.focus || "canonical_repo");
  const probe = await runCanonicalRepoAcceptanceProbe(opts);

  let processLines = [];
  for (const id of ["control_center", "hermes", "discord_gateway"]) {
    const r = await diagnosticianInvokeTool(
      "process.status",
      { known_process_id: id },
      opts,
    );
    const state =
      r.epistemology === "OBSERVED"
        ? r.running
          ? "RUNNING"
          : "NOT_RUNNING"
        : r.epistemology || "UNKNOWN";
    processLines.push(`${r.epistemology || "UNKNOWN"} process.${id} = ${state}`);
  }

  const chatText = [
    `Diagnostician (read-only) focus=${focus}`,
    formatCanonicalProbeReply(probe),
    "Process probes:",
    ...processLines.map((l) => `  - ${l}`),
    "DIAGNOSTICIAN_WRITE_ACCESS = NO",
    "DIAGNOSTICIAN_REPAIR_ACCESS = NO",
    "DIAGNOSTICIAN_EXECUTION_ACCESS = NO",
    "DIAGNOSTICIAN_LOCAL_ACTION_EXECUTE = NO",
    "No autonomous merge. Same walls as Chat.",
  ].join("\n");

  return {
    specialistId: DIAGNOSTICIAN_SPECIALIST_ID,
    writeAccess: DIAGNOSTICIAN_WRITE_ACCESS,
    repairAccess: DIAGNOSTICIAN_REPAIR_ACCESS,
    executionAccess: DIAGNOSTICIAN_EXECUTION_ACCESS,
    localActionExecute: DIAGNOSTICIAN_LOCAL_ACTION_EXECUTE,
    allowedTools: diagnosticianAllowedTools(),
    forbiddenTools: diagnosticianForbiddenTools(),
    probe,
    chatText,
    walls: LOCAL_DIAGNOSTICS_WALLS,
  };
}
