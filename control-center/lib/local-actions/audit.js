/**
 * Durable audit for Stage 2A local_action.execute.
 * Never stores secret values. Returns evidenceId for Rick Chat.
 */

import fs from "node:fs";
import path from "node:path";
import { dataDir } from "../env.js";
import { newId } from "../security.js";
import { ACTION_LIMITS } from "./limits.js";
import { redactTextSecrets } from "../local-diagnostics/secrets.js";

export const ACTION_AUDIT_FILENAME = "local-actions-audit.jsonl";

function auditPath(opts = {}) {
  if (opts.auditFile) return opts.auditFile;
  return path.join(dataDir(), ACTION_AUDIT_FILENAME);
}

/**
 * @param {object} rec
 */
export function appendActionAudit(rec) {
  const evidenceId = rec.evidenceId || newId("laev");
  const entry = {
    evidenceId,
    timestamp: new Date().toISOString(),
    requestId: rec.requestId || newId("lact"),
    sessionId: rec.sessionId || rec.chatSessionId || null,
    chatSessionId: rec.chatSessionId || rec.sessionId || null,
    chatRequestId: rec.chatRequestId || null,
    clientRequestId: rec.clientRequestId || null,
    actor: String(rec.actor || "rick"),
    actionId: String(rec.actionId || "unknown"),
    authorityClass: String(rec.authorityClass || "UNKNOWN"),
    startTime: rec.startTime || null,
    endTime: rec.endTime || new Date().toISOString(),
    resultStatus: String(rec.status || "UNKNOWN"),
    exitCode: rec.exitCode ?? null,
    durationMs: Number(rec.durationMs) || 0,
    affectedPaths: Array.isArray(rec.affectedPaths)
      ? rec.affectedPaths.slice(0, 16)
      : [],
    affectedProcesses: Array.isArray(rec.affectedProcesses)
      ? rec.affectedProcesses.slice(0, 8)
      : [],
    observedSourceCommit: rec.observedSourceCommit || null,
    artifactHash: rec.artifactHash || null,
    redactionApplied: rec.redactionApplied === true ? "YES" : "NO",
    errorCode: rec.errorCode || null,
  };
  if (rec.outputSummary) {
    entry.outputSummary = redactTextSecrets(String(rec.outputSummary)).slice(
      0,
      ACTION_LIMITS.AUDIT_MAX_DETAIL_CHARS,
    );
  }
  let line = JSON.stringify(entry) + "\n";
  if (
    /sk-[A-Za-z0-9]{10,}|OPENAI_API_KEY\s*=\s*[^\s\[]/i.test(line) &&
    !/\[REDACTED\]/.test(line)
  ) {
    entry.outputSummary = "[AUDIT_REFUSED_SECRET_CONTENT]";
    line = JSON.stringify(entry) + "\n";
  }
  const file = auditPath(rec);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, line, "utf8");
  return entry;
}

export function readActionAuditTail(limit = 20, opts = {}) {
  const file = auditPath(opts);
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, "utf8");
  return raw
    .split("\n")
    .filter(Boolean)
    .slice(-limit)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return { parseError: true };
      }
    });
}
