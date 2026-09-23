/**
 * Stage 2A action catalog — APPROVED ACTION IDs only.
 * The model picks an actionId; never executable names, script paths, or shell text.
 */

import { AUTHORITY_CLASSES } from "./authority.js";

export const GIT_PUSH_CAPABILITY = "DEFERRED_STAGE_2B";

/** Fixed trusted identities — never from model input. */
export const TRUSTED = Object.freeze({
  CANONICAL_SYNC_SCRIPT_WIN:
    "C:\\Users\\falle\\AppData\\Local\\Rick\\rick-canonical-sync.ps1",
  CANONICAL_SYNC_SCRIPT_WSL:
    "/mnt/c/Users/falle/AppData/Local/Rick/rick-canonical-sync.ps1",
  CANONICAL_REPO_WSL: "/home/omni/rick-hermes-brain2",
  WINDOWS_RUNTIME_WSL:
    "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain",
  START_CC_SCRIPT_WSL:
    "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain/scripts/start-control-center.ps1",
  START_CC_SCRIPT_WIN_REL: "scripts\\start-control-center.ps1",
  DESKTOP_WSL: "/mnt/c/Users/falle/OneDrive/Desktop",
  DESKTOP_WIN: "C:\\Users\\falle\\OneDrive\\Desktop",
  NPM_TEST_CWD_REL: "control-center",
  NPM_TEST_ARGS: Object.freeze(["test"]),
  NPM_BUILD_ARGS: Object.freeze(["run", "desktop:package:win"]),
  INSTALLER_NAME_PREFIX: "Rick-Control-Center-Setup-",
  CONTROL_CENTER_PROCESS_ID: "control_center",
});

/**
 * @typedef {{
 *   actionId: string,
 *   authorityClass: string,
 *   description: string,
 *   paramKeys: string[],
 *   enabled: boolean,
 *   deferred?: string,
 * }} ActionDefinition
 */

/** @type {Readonly<Record<string, ActionDefinition>>} */
export const ACTION_CATALOG = Object.freeze({
  "powershell.rick_canonical_sync": Object.freeze({
    actionId: "powershell.rick_canonical_sync",
    authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    description: "Run fixed rick-canonical-sync.ps1 bootstrapper (no args)",
    paramKeys: Object.freeze([]),
    enabled: true,
  }),
  "powershell.run_control_center_tests": Object.freeze({
    actionId: "powershell.run_control_center_tests",
    authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    description: "Run fixed Control Center npm test in canonical repo",
    paramKeys: Object.freeze([]),
    enabled: true,
  }),
  "powershell.build_control_center_installer": Object.freeze({
    actionId: "powershell.build_control_center_installer",
    authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    description: "Build Rick Control Center installer via fixed npm script",
    paramKeys: Object.freeze([]),
    enabled: true,
  }),
  "powershell.copy_verified_installer_to_desktop": Object.freeze({
    actionId: "powershell.copy_verified_installer_to_desktop",
    authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    description: "Copy last verified installer to Desktop (trusted dest only)",
    paramKeys: Object.freeze([]),
    enabled: true,
  }),
  "powershell.control_center_process_status": Object.freeze({
    actionId: "powershell.control_center_process_status",
    authorityClass: AUTHORITY_CLASSES.READ_ONLY,
    description: "Read-only Rick Control Center process status",
    paramKeys: Object.freeze([]),
    enabled: true,
  }),
  "powershell.start_control_center": Object.freeze({
    actionId: "powershell.start_control_center",
    authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
    description: "Start approved Rick Control Center via fixed launcher",
    paramKeys: Object.freeze([]),
    enabled: true,
  }),
  "powershell.restart_control_center": Object.freeze({
    actionId: "powershell.restart_control_center",
    authorityClass: AUTHORITY_CLASSES.BOUNDED_REPAIR,
    description: "Bounded restart of Rick Control Center only",
    paramKeys: Object.freeze(["approvalId"]),
    enabled: true,
  }),
  "powershell.file_sha256": Object.freeze({
    actionId: "powershell.file_sha256",
    authorityClass: AUTHORITY_CLASSES.READ_ONLY,
    description: "SHA256 of a file under existing Stage 1 approved roots",
    paramKeys: Object.freeze(["target", "relative", "path"]),
    enabled: true,
  }),
  // Registered for architecture continuity — not executable in Stage 2A.
  "git.push_approved_branch": Object.freeze({
    actionId: "git.push_approved_branch",
    authorityClass: AUTHORITY_CLASSES.HUMAN_APPROVAL_REQUIRED,
    description: "Push approved development branch (deferred Stage 2B)",
    paramKeys: Object.freeze(["branch"]),
    enabled: false,
    deferred: GIT_PUSH_CAPABILITY,
  }),
});

export const STAGE2A_ACTION_IDS = Object.freeze(
  Object.keys(ACTION_CATALOG).filter((id) => ACTION_CATALOG[id].enabled),
);

export const DEFERRED_ACTION_IDS = Object.freeze(
  Object.keys(ACTION_CATALOG).filter((id) => !ACTION_CATALOG[id].enabled),
);

/**
 * Parse an exact enabled Stage 2A actionId token from text.
 * Unknown IDs (powershell.foo, etc.) return null — fail closed.
 * @param {string} text
 * @returns {{ actionId: string, authorityClass: string, index: number, length: number } | null}
 */
export function parseExactEnabledActionId(text) {
  const t = String(text || "");
  const re = /\b(powershell\.[a-z][a-z0-9_]*)\b/gi;
  let m;
  /** @type {{ actionId: string, authorityClass: string, index: number, length: number } | null} */
  let found = null;
  while ((m = re.exec(t)) !== null) {
    const id = String(m[1]).toLowerCase();
    const def = ACTION_CATALOG[id];
    if (!def || !def.enabled) {
      // Unknown / deferred IDs do not earn structured-action treatment.
      continue;
    }
    if (found && found.actionId !== id) {
      // Multiple distinct allowlisted IDs in one message — refuse exclusive parse.
      return null;
    }
    found = {
      actionId: id,
      authorityClass: def.authorityClass,
      index: m.index,
      length: m[0].length,
    };
  }
  return found;
}

/**
 * True when a shell/powershell keyword match is only the namespace of an
 * exact enabled Stage 2A actionId (e.g. "powershell" inside
 * "powershell.control_center_process_status").
 * Does NOT exempt bare "powershell", "powershell -Command", or unknown IDs.
 *
 * @param {string} text
 * @param {number} matchIndex
 * @param {number} matchLength
 */
export function shellKeywordMatchIsEnabledActionId(text, matchIndex, matchLength) {
  const t = String(text || "");
  const idx = Number(matchIndex) || 0;
  const len = Math.max(1, Number(matchLength) || 1);
  const matched = t.slice(idx, idx + len);
  if (!/^powershell$/i.test(matched)) return false;

  // Require dotted action form immediately after the keyword.
  const after = t.slice(idx + len);
  const idTail = after.match(/^\.([a-z][a-z0-9_]*)\b/i);
  if (!idTail) return false;
  const fullId = `powershell.${idTail[1].toLowerCase()}`;
  const def = ACTION_CATALOG[fullId];
  return Boolean(def && def.enabled);
}

/** Explicitly prohibited action id patterns / names. */
export const PROHIBITED_ACTION_IDS = Object.freeze([
  "shell",
  "exec",
  "command",
  "powershell",
  "powershell.arbitrary",
  "powershell.command",
  "powershell.-Command",
  "cmd",
  "bash",
  "run",
  "generic.shell",
  "process.kill_arbitrary",
  "git.merge",
  "git.force_push",
  "registry.write",
  "firewall.mutate",
  "service.mutate",
]);
