/**
 * Durable audit log for every local-diagnostics tool call.
 * Never stores secret contents — status + metadata only.
 */

import fs from "node:fs";
import path from "node:path";
import { dataDir } from "../env.js";
import { newId } from "../security.js";
import { LIMITS } from "./limits.js";
import { redactTextSecrets } from "./secrets.js";

export const AUDIT_FILENAME = "local-diagnostics-audit.jsonl";

function auditPath(opts = {}) {
  if (opts.auditFile) return opts.auditFile;
  return path.join(dataDir(), AUDIT_FILENAME);
}

/**
 * @param {{
 *   requestId?: string,
 *   sessionId?: string,
 *   chatSessionId?: string,
 *   toolName: string,
 *   targetAlias?: string,
 *   status: string,
 *   durationMs: number,
 *   bytesReturned?: number,
 *   redactionApplied?: boolean,
 *   errorCode?: string|null,
 *   detail?: string,
 *   auditFile?: string,
 * }} rec
 */
export function appendDiagnosticAudit(rec) {
  const entry = {
    timestamp: new Date().toISOString(),
    requestId: rec.requestId || newId("ldiag"),
    sessionId: rec.sessionId || rec.chatSessionId || null,
    chatSessionId: rec.chatSessionId || rec.sessionId || null,
    toolName: String(rec.toolName || "unknown"),
    targetAlias: rec.targetAlias || null,
    resultStatus: String(rec.status || "UNKNOWN"),
    durationMs: Number(rec.durationMs) || 0,
    bytesReturned: Number(rec.bytesReturned) || 0,
    redactionApplied: rec.redactionApplied === true ? "YES" : "NO",
    errorCode: rec.errorCode || null,
  };
  if (rec.detail) {
    entry.detail = redactTextSecrets(String(rec.detail)).slice(
      0,
      LIMITS.AUDIT_MAX_DETAIL_CHARS,
    );
  }
  const line = JSON.stringify(entry) + "\n";
  // Refuse to persist anything that still looks like a secret value dump.
  if (
    /sk-[A-Za-z0-9]{10,}|OPENAI_API_KEY\s*=\s*[^\s\[]/i.test(line) &&
    !/\[REDACTED\]/.test(line)
  ) {
    entry.detail = "[AUDIT_REFUSED_SECRET_CONTENT]";
  }
  const file = auditPath(rec);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

export function readDiagnosticAuditTail(limit = 20, opts = {}) {
  const file = auditPath(opts);
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, "utf8");
  const lines = raw.split("\n").filter(Boolean);
  return lines.slice(-limit).map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return { parseError: true };
    }
  });
}

/**
 * Newest trusted Stage 1 diagnostic observation matching tool filter.
 *
 * Trust rule: only audit entries with ldiag_* requestId and a parseable
 * (non-future) timestamp. Does not invent times from render/startup clocks.
 *
 * @param {{
 *   toolName?: string,
 *   toolNames?: string[],
 *   limit?: number,
 *   auditFile?: string,
 *   now?: number,
 * }} [opts]
 * @returns {{
 *   timestamp: string,
 *   requestId: string,
 *   toolName: string,
 *   targetAlias: string|null,
 *   resultStatus: string|null,
 * }|null}
 */
export function latestDiagnosticObservation(opts = {}) {
  const toolNames = opts.toolNames
    ? opts.toolNames.map(String)
    : opts.toolName
      ? [String(opts.toolName)]
      : null;
  const limit = Math.min(Math.max(Number(opts.limit) || 200, 1), 2000);
  const now = opts.now ?? Date.now();
  const tail = readDiagnosticAuditTail(limit, opts);

  /** @type {null | { timestamp: string, requestId: string, toolName: string, targetAlias: string|null, resultStatus: string|null, _ms: number }} */
  let best = null;

  for (let i = tail.length - 1; i >= 0; i--) {
    const e = tail[i];
    if (!e || e.parseError) continue;
    const rid = e.requestId != null ? String(e.requestId) : "";
    if (!rid.startsWith("ldiag_")) continue;
    if (!e.timestamp) continue;
    if (toolNames && !toolNames.includes(String(e.toolName || ""))) continue;

    const ms = Date.parse(String(e.timestamp));
    if (!Number.isFinite(ms)) continue;
    if (ms > now + 5 * 60 * 1000) continue;

    if (!best || ms > best._ms) {
      best = {
        timestamp: String(e.timestamp),
        requestId: rid,
        toolName: String(e.toolName || "unknown"),
        targetAlias: e.targetAlias || null,
        resultStatus: e.resultStatus != null ? String(e.resultStatus) : null,
        _ms: ms,
      };
    }
  }

  if (!best) return null;
  const { _ms, ...out } = best;
  void _ms;
  return out;
}

/**
 * Sync-card component id → Stage 1 tool names that back its observations.
 * Acceptance set from PR #364 session-open + manual Stage 1.
 */
export const SYNC_COMPONENT_PROBE_TOOLS = Object.freeze({
  canonical_repo: Object.freeze([
    "git.head",
    "git.origin_main",
    "git.status",
  ]),
  windows_runtime: Object.freeze(["runtime.manifests"]),
  hermes: Object.freeze(["runtime.manifests"]),
  control_center: Object.freeze(["runtime.manifests"]),
  discord_rick: Object.freeze(["runtime.manifests"]),
});

export const SYNC_SECTION_PROBE_TOOLS = Object.freeze([
  "git.head",
  "git.origin_main",
  "git.status",
  "runtime.manifests",
]);

/**
 * Latest observation for a sync status-card component id.
 * @param {string} componentId
 * @param {object} [opts]
 */
export function latestObservationForSyncComponent(componentId, opts = {}) {
  const tools = SYNC_COMPONENT_PROBE_TOOLS[componentId];
  if (!tools || !tools.length) return null;
  return latestDiagnosticObservation({ ...opts, toolNames: [...tools] });
}
