/**
 * Tamper-evident approval audit chain (mirrors src/lib/rick-security/approval-audit-chain.ts).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";

export const APPROVAL_SECURITY_AUDIT_FILENAME = "rick-approval-security-audit.jsonl";
export const GENESIS_HASH = "0".repeat(64);

export function approvalSecurityAuditPath(env = process.env) {
  const hermes = env.HERMES_HOME
    ? env.HERMES_HOME
    : env.LOCALAPPDATA
      ? path.join(env.LOCALAPPDATA, "hermes")
      : null;
  const base = hermes || path.join(rickRoot(env), ".hermes");
  return path.join(base, "memory", APPROVAL_SECURITY_AUDIT_FILENAME);
}

export function hashApprovalAuditPayload(prevHash, payload) {
  const body = JSON.stringify(payload);
  return createHash("sha256").update(`${prevHash}|${body}`).digest("hex");
}

export function verifyApprovalAuditChain(lines) {
  let prev = GENESIS_HASH;
  let seq = 0;
  for (const raw of lines) {
    const line = String(raw || "").trim();
    if (!line) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      return { ok: false, detail: "invalid_json_line", entries: seq };
    }
    seq += 1;
    if (row.seq !== seq) {
      return { ok: false, detail: `seq_gap expected=${seq} got=${row.seq}`, entries: seq - 1 };
    }
    if (row.prev_hash !== prev) {
      return { ok: false, detail: "prev_hash_mismatch", entries: seq - 1 };
    }
    const expect = hashApprovalAuditPayload(prev, {
      seq: row.seq,
      at: row.at,
      event: row.event,
      actor: row.actor,
      gate_id: row.gate_id,
      pr_number: row.pr_number,
      bound_head: row.bound_head,
      decision: row.decision,
      outcome: row.outcome,
      reason: row.reason,
    });
    if (row.entry_hash !== expect) {
      return { ok: false, detail: "entry_hash_tamper", entries: seq - 1 };
    }
    prev = row.entry_hash;
  }
  return { ok: true, detail: "chain_ok", entries: seq };
}

function readTail(filePath) {
  if (!existsSync(filePath)) return { prev: GENESIS_HASH, seq: 0 };
  const raw = readFileSync(filePath, "utf8");
  const lines = raw.split("\n").filter((l) => l.trim());
  if (!lines.length) return { prev: GENESIS_HASH, seq: 0 };
  try {
    const last = JSON.parse(lines[lines.length - 1]);
    return { prev: last.entry_hash || GENESIS_HASH, seq: last.seq || lines.length };
  } catch {
    return { corrupt: true };
  }
}

/**
 * @returns {object} audit row, or `{ refused: true, reason: 'AUDIT_CHAIN_CORRUPT' }`
 */
export function appendApprovalSecurityAudit(input, env = process.env) {
  const filePath = approvalSecurityAuditPath(env);
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tail = readTail(filePath);
  if (tail.corrupt) {
    return { refused: true, reason: "AUDIT_CHAIN_CORRUPT" };
  }
  const { prev, seq } = tail;
  const at = new Date().toISOString();
  const nextSeq = seq + 1;
  const payload = {
    seq: nextSeq,
    at,
    event: input.event,
    actor: input.actor ?? null,
    gate_id: input.gate_id ?? null,
    pr_number: input.pr_number ?? null,
    bound_head: input.bound_head ?? null,
    decision: input.decision ?? null,
    outcome: input.outcome,
    reason: input.reason ?? null,
  };
  const entry_hash = hashApprovalAuditPayload(prev, payload);
  const row = { ...payload, prev_hash: prev, entry_hash };
  appendFileSync(filePath, `${JSON.stringify(row)}\n`, "utf8");
  return row;
}

export function readApprovalSecurityAudit(opts = {}) {
  const env = opts.env || process.env;
  const filePath = opts.auditPath || approvalSecurityAuditPath(env);
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, "utf8");
  const lines = raw.split("\n").filter((l) => l.trim());
  const slice = opts.limit ? lines.slice(-opts.limit) : lines;
  const rows = [];
  for (const l of slice) {
    try {
      rows.push(JSON.parse(l));
    } catch {
      /* skip corrupt lines in the table; summary still reports chain broken */
    }
  }
  return rows;
}

export function approvalSecurityAuditSummary(env = process.env) {
  const filePath = approvalSecurityAuditPath(env);
  if (!existsSync(filePath)) {
    return { path: filePath, entries: 0, chainOk: true, detail: "empty" };
  }
  const raw = readFileSync(filePath, "utf8");
  const lines = raw.split("\n").filter((l) => l.trim());
  const verify = verifyApprovalAuditChain(lines);
  return {
    path: filePath,
    entries: verify.entries,
    chainOk: verify.ok,
    detail: verify.detail,
  };
}
