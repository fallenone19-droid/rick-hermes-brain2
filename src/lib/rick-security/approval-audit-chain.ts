/**
 * Tamper-evident hash-chained audit log for approval actions.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { rickRepoRoot } from "@/lib/rick-repo-root";

export const APPROVAL_SECURITY_AUDIT_FILENAME = "rick-approval-security-audit.jsonl";
export const GENESIS_HASH = "0".repeat(64);

export type ApprovalSecurityAuditEntry = {
  seq: number;
  at: string;
  event: string;
  actor: string | null;
  gate_id: string | null;
  pr_number: number | null;
  bound_head: string | null;
  decision: string | null;
  outcome: "ok" | "refused";
  reason: string | null;
  prev_hash: string;
  entry_hash: string;
};

export function approvalSecurityAuditPath(opts?: { root?: string }): string {
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  const base = opts?.root || hermes || path.join(rickRepoRoot(), ".hermes");
  return path.join(base, "memory", APPROVAL_SECURITY_AUDIT_FILENAME);
}

export function hashApprovalAuditPayload(
  prevHash: string,
  payload: Record<string, unknown>,
): string {
  const body = JSON.stringify(payload);
  return createHash("sha256").update(`${prevHash}|${body}`).digest("hex");
}

export function verifyApprovalAuditChain(
  lines: readonly string[],
): { ok: boolean; detail: string; entries: number } {
  let prev = GENESIS_HASH;
  let seq = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    let row: ApprovalSecurityAuditEntry;
    try {
      row = JSON.parse(line) as ApprovalSecurityAuditEntry;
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

async function readTailHash(filePath: string): Promise<{ prev: string; seq: number }> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const lines = raw.split("\n").filter((l) => l.trim());
    if (!lines.length) return { prev: GENESIS_HASH, seq: 0 };
    const last = JSON.parse(lines[lines.length - 1]) as ApprovalSecurityAuditEntry;
    return { prev: last.entry_hash || GENESIS_HASH, seq: last.seq || lines.length };
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      return { prev: GENESIS_HASH, seq: 0 };
    }
    throw e;
  }
}

export async function appendApprovalSecurityAudit(
  input: {
    event: string;
    actor?: string | null;
    gate_id?: string | null;
    pr_number?: number | null;
    bound_head?: string | null;
    decision?: string | null;
    outcome: "ok" | "refused";
    reason?: string | null;
  },
  opts?: { auditPath?: string },
): Promise<ApprovalSecurityAuditEntry> {
  const filePath = opts?.auditPath || approvalSecurityAuditPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const { prev, seq } = await readTailHash(filePath);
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
  const row: ApprovalSecurityAuditEntry = { ...payload, prev_hash: prev, entry_hash };
  await fs.appendFile(filePath, `${JSON.stringify(row)}\n`, "utf8");
  return row;
}

export async function readApprovalSecurityAudit(opts?: {
  auditPath?: string;
  limit?: number;
}): Promise<ApprovalSecurityAuditEntry[]> {
  const filePath = opts?.auditPath || approvalSecurityAuditPath();
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const lines = raw.split("\n").filter((l) => l.trim());
    const slice = opts?.limit ? lines.slice(-opts.limit) : lines;
    return slice.map((l) => JSON.parse(l) as ApprovalSecurityAuditEntry);
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}
