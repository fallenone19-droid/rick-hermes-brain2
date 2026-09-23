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
