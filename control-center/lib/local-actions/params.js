/**
 * Stage 2A.2 — schema-aware chat parameter extraction.
 *
 * Chat must forward only catalog-registered param keys for the matched
 * actionId. Never blind key/value pass-through. Unknown / forbidden /
 * duplicate conflicting assignments fail closed.
 */

import { ACTION_CATALOG } from "./catalog.js";

/**
 * Keys that appear in chat REPORT / OUTPUT templates — never action inputs.
 * Includes empty placeholders (`TESTS_PASSED =`) and status assertions
 * (`ARBITRARY_TEST_COMMAND = NO`).
 */
const REPORT_PLACEHOLDER_KEYS = Object.freeze([
  "ACTION_ID",
  "AUTHORITY_CLASS",
  "RESULT",
  "STATUS",
  "CONTROL_CENTER_RUNNING",
  "PROCESS_EVIDENCE",
  "AUDIT_EVIDENCE_ID",
  "EVIDENCE_ID",
  "EPISTEMOLOGY",
  "SHA256",
  "ARBITRARY_POWERSHELL",
  "ARBITRARY_SHELL",
  "ARBITRARY_TEST_COMMAND",
  "WRITE_OR_REPAIR",
  "ERROR",
  "MESSAGE",
  "TEST_RESULT",
  "TESTS_PASSED",
  "TESTS_FAILED",
  "TEST_COUNTS",
  "SOURCE_COMMIT",
  "OBSERVED_SOURCE_COMMIT",
  "VERDICT",
  "MODEL_GENERATED_SHELL",
  "GIT_PUSH",
]);

/**
 * Structural chat keys that select/describe the action — not handler params.
 * Always ignored by param extraction (actionId already resolved separately).
 */
const STRUCTURAL_CHAT_KEYS = Object.freeze([
  "actionid",
  "action_id",
  "validatedparams",
]);

/**
 * Forbidden injection keys — always reject when assigned a non-empty value,
 * even if not in the action schema (concealment / shell injection).
 */
export const CHAT_FORBIDDEN_PARAM_KEYS = Object.freeze([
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
  "source",
  "sourcePath",
  "filePath",
]);

/**
 * Approved Rick Windows roots → existing WSL mount representation.
 * Representation-only; does NOT add roots (same Stage 1 allowlist).
 */
const WIN_TO_WSL_ROOTS = Object.freeze([
  Object.freeze({
    win: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    wsl: "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain",
  }),
  Object.freeze({
    win: "C:\\Users\\falle\\AppData\\Local\\hermes",
    wsl: "/mnt/c/Users/falle/AppData/Local/hermes",
  }),
  Object.freeze({
    win: "C:\\Users\\falle\\AppData\\Local\\Rick",
    wsl: "/mnt/c/Users/falle/AppData/Local/Rick",
  }),
]);

/**
 * Capture assignment value after `=` without truncating Windows paths
 * (drive colon, backslashes, spaces, underscores, hyphens, periods).
 * @param {string} raw
 */
export function parseParamAssignmentValue(raw) {
  let v = String(raw ?? "");
  // Strip trailing CR from CRLF lines; preserve internal whitespace.
  if (v.endsWith("\r")) v = v.slice(0, -1);
  v = v.trim();
  if (
    (v.startsWith('"') && v.endsWith('"') && v.length >= 2) ||
    (v.startsWith("'") && v.endsWith("'") && v.length >= 2)
  ) {
    v = v.slice(1, -1);
  }
  return v;
}

/**
 * Map an approved Rick Windows path to its WSL mount form.
 * Returns null when the path is not under a known approved Windows root.
 * @param {string} winPath
 * @returns {string|null}
 */
export function mapApprovedWindowsPathToWsl(winPath) {
  const raw = String(winPath || "").trim();
  if (!/^[A-Za-z]:[\\/]/.test(raw) && !raw.startsWith("\\\\")) {
    return null;
  }
  const norm = raw.replace(/\//g, "\\");
  for (const { win, wsl } of WIN_TO_WSL_ROOTS) {
    const winLower = win.toLowerCase();
    const candLower = norm.toLowerCase();
    if (candLower === winLower) return wsl;
    const prefix = winLower + "\\";
    if (candLower.startsWith(prefix)) {
      const rest = norm
        .slice(win.length)
        .replace(/^\\+/, "")
        .replace(/\\/g, "/");
      return rest ? `${wsl}/${rest}` : wsl;
    }
  }
  return null;
}

/**
 * Convert extracted chat params into broker-ready validatedParams.
 * For file_sha256: alias names stay on `target`; absolute paths use `path`
 * (with approved Windows→WSL representation mapping).
 *
 * @param {string} actionId
 * @param {Record<string, string>} params
 * @returns {{
 *   ok: boolean,
 *   params?: Record<string, string>,
 *   displayParams?: Record<string, string>,
 *   errorCode?: string,
 *   message?: string,
 * }}
 */
export function normalizeParamsForBroker(actionId, params) {
  const input = params && typeof params === "object" ? { ...params } : {};
  const displayParams = { ...input };

  if (actionId !== "powershell.file_sha256") {
    return { ok: true, params: input, displayParams };
  }

  /** @type {Record<string, string>} */
  const out = {};
  if (input.relative) out.relative = input.relative;

  const targetVal = input.target;
  const pathVal = input.path;

  if (pathVal) {
    const mapped = mapApprovedWindowsPathToWsl(pathVal);
    out.path = mapped || pathVal;
  }

  if (targetVal) {
    const looksLikePath =
      /[\\/]/.test(targetVal) ||
      /^[A-Za-z]:[\\/]/.test(targetVal) ||
      targetVal.startsWith("\\\\");
    if (looksLikePath) {
      const mapped = mapApprovedWindowsPathToWsl(targetVal) || targetVal;
      if (out.path && out.path !== mapped) {
        return {
          ok: false,
          errorCode: "DUPLICATE_PARAM",
          message: "conflicting path-like target and path parameters",
        };
      }
      out.path = mapped;
    } else {
      // Alias token (canonical_repo, windows_runtime, …)
      out.target = targetVal;
    }
  }

  return { ok: true, params: out, displayParams };
}

/**
 * True when an assignment sits in a REPORT / OUTPUT format section
 * (after "Report exactly:" / "Report:" / "Also report:"), not an input-param block.
 * `validatedParams:` sections are never treated as report context.
 *
 * @param {string} text
 * @param {number} assignmentIndex
 */
export function assignmentIsInReportSection(text, assignmentIndex) {
  const t = String(text || "");
  const idx = Math.max(0, Number(assignmentIndex) || 0);
  const before = t.slice(0, idx);
  // Nearest preceding section header wins (`m` so `$` = end of line).
  const reportHeader =
    /(?:^|\n)\s*(?:report\s+exactly|also\s+report|report)\s*:\s*$/gim;
  const paramsHeader = /(?:^|\n)\s*validatedParams\s*:\s*$/gim;
  let lastReport = -1;
  let lastParams = -1;
  let m;
  while ((m = reportHeader.exec(before)) !== null) {
    lastReport = m.index;
  }
  while ((m = paramsHeader.exec(before)) !== null) {
    lastParams = m.index;
  }
  return lastReport >= 0 && lastReport > lastParams;
}

/**
 * Empty placeholders and YES/NO-style report assertions — not action inputs.
 * @param {string} value
 */
function isReportFormatValue(value) {
  const v = String(value || "").trim();
  if (!v) return true;
  return /^(YES|NO|UNKNOWN|NONE|N\/A|YES\/NO(?:\/UNKNOWN)?)$/i.test(v);
}

/**
 * Scan chat text for `key = value` / `validatedParams.key = value` assignments.
 * Line-oriented: horizontal whitespace only around `=` so an empty
 * `ACTION_ID =` placeholder never swallows the next line as its value.
 *
 * @param {string} text
 * @returns {Array<{ key: string, value: string, index: number, inReportSection: boolean }>}
 */
export function scanParamAssignments(text) {
  const t = String(text || "");
  /** @type {Array<{ key: string, value: string, index: number, inReportSection: boolean }>} */
  const out = [];
  // validatedParams.key = value  OR  key = value (same line only — no cross-line \s)
  const re =
    /(?:^|\n)[^\S\n]*(?:validatedParams\s*[.]\s*)?([A-Za-z_][A-Za-z0-9_]*)[^\S\n]*=[^\S\n]*([^\n]*)/gi;
  let m;
  while ((m = re.exec(t)) !== null) {
    const key = String(m[1]);
    const value = parseParamAssignmentValue(m[2]);
    out.push({
      key,
      value,
      index: m.index,
      inReportSection: assignmentIsInReportSection(t, m.index),
    });
  }
  return out;
}

/**
 * Extract validatedParams for an exact registered Stage 2A action from chat text.
 *
 * @param {string} actionId
 * @param {string} text
 * @returns {{
 *   ok: boolean,
 *   params?: Record<string, string>,
 *   displayParams?: Record<string, string>,
 *   errorCode?: string,
 *   message?: string,
 * }}
 */
export function extractValidatedParamsFromChatText(actionId, text) {
  const def = ACTION_CATALOG[actionId];
  if (!def || !def.enabled) {
    return {
      ok: false,
      errorCode: "UNKNOWN_ACTION_ID",
      message: `cannot extract params for action: ${actionId}`,
    };
  }

  const allowed = new Set(def.paramKeys.map((k) => String(k).toLowerCase()));
  const allowedOriginal = new Map(
    def.paramKeys.map((k) => [String(k).toLowerCase(), k]),
  );
  const assignments = scanParamAssignments(text);

  /** @type {Map<string, string>} */
  const collected = new Map();
  /** @type {string[]} */
  const unknown = [];
  /** @type {string[]} */
  const forbidden = [];
  /** @type {string[]} */
  const duplicates = [];

  for (const { key, value, inReportSection } of assignments) {
    const keyLower = key.toLowerCase();

    // actionId = … / validatedParams: headers — not handler params.
    if (STRUCTURAL_CHAT_KEYS.includes(keyLower)) {
      continue;
    }

    const isKnownReportKey = REPORT_PLACEHOLDER_KEYS.some(
      (p) => p.toLowerCase() === keyLower,
    );

    // Report placeholders / assertions (ACTION_ID =, ARBITRARY_SHELL = NO).
    if (isKnownReportKey) {
      continue;
    }

    // Structural REPORT section: empty / YES-NO format labels are not inputs.
    // Non-assertion unknowns still fail closed. Forbidden keys always reject.
    const isForbidden =
      CHAT_FORBIDDEN_PARAM_KEYS.includes(keyLower) ||
      CHAT_FORBIDDEN_PARAM_KEYS.includes(key);

    if (
      inReportSection &&
      !allowed.has(keyLower) &&
      !isForbidden &&
      isReportFormatValue(value)
    ) {
      continue;
    }

    if (isForbidden) {
      if (value) {
        forbidden.push(key);
      }
      continue;
    }

    if (!allowed.has(keyLower)) {
      // Non-empty unknown key → fail closed (concealment).
      if (value) {
        unknown.push(key);
      }
      continue;
    }

    if (!value) {
      // Empty allowed key — ignore (do not treat as set).
      continue;
    }

    // Schema param names under a Report: header with only format-assertion
    // values are output labels, not broker inputs.
    if (inReportSection && isReportFormatValue(value)) {
      continue;
    }

    const canon = allowedOriginal.get(keyLower);
    if (collected.has(canon)) {
      if (collected.get(canon) !== value) {
        duplicates.push(canon);
      }
      continue;
    }
    collected.set(canon, value);
  }

  if (forbidden.length) {
    return {
      ok: false,
      errorCode: "FORBIDDEN_PARAM",
      message: `parameter(s) not allowed: ${[...new Set(forbidden)].join(", ")}`,
    };
  }
  if (unknown.length) {
    return {
      ok: false,
      errorCode: "UNKNOWN_PARAM",
      message: `unknown parameter(s) for ${actionId}: ${[...new Set(unknown)].join(", ")}`,
    };
  }
  if (duplicates.length) {
    return {
      ok: false,
      errorCode: "DUPLICATE_PARAM",
      message: `conflicting duplicate parameter(s): ${[...new Set(duplicates)].join(", ")}`,
    };
  }

  /** @type {Record<string, string>} */
  const rawParams = {};
  for (const [k, v] of collected.entries()) {
    rawParams[k] = v;
  }

  return normalizeParamsForBroker(actionId, rawParams);
}
