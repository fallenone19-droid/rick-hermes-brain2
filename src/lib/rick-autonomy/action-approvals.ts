/**
 * Stage 5 — atomic approval consume with file lock + policy version binding.
 * Fixes TOCTOU / concurrent reuse / replay after restart.
 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { ToolConsequence } from "@/lib/rick-autonomy/consequence";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-tool-approvals.json",
);
const LOCK_PATH = `${STORE_PATH}.lock`;

/** Bump when autonomy/security policy semantics change materially. */
export const AUTONOMY_POLICY_VERSION = "rick-autonomy-policy-v5";

const SECRET_KEY_RE =
  /^(api[_-]?key|password|token|authorization|secret|cookie|credit|card|ssn)$/i;

export type ToolActionApproval = {
  id: string;
  toolName: string;
  consequence: ToolConsequence;
  paramHash: string;
  actionSummary: string;
  status: "pending" | "approved" | "rejected" | "consumed" | "expired";
  singleUse: true;
  createdAt: string;
  expiresAt: string;
  resolvedAt?: string;
  consumedAt?: string;
  /** Policy version at grant time — must match at consume */
  policyVersion: string;
};

type Store = { version: 2; approvals: ToolActionApproval[] };

async function acquireLock(timeoutMs = 5000): Promise<() => Promise<void>> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const fh = await fs.open(LOCK_PATH, "wx");
      await fh.writeFile(String(process.pid));
      await fh.close();
      return async () => {
        try {
          await fs.unlink(LOCK_PATH);
        } catch {
          /* ignore */
        }
      };
    } catch {
      await new Promise((r) => setTimeout(r, 15 + Math.random() * 30));
    }
  }
  throw new Error("APPROVAL_LOCK_TIMEOUT");
}

async function loadUnlocked(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store> & {
      approvals?: Array<Partial<ToolActionApproval>>;
    };
    const approvals = (Array.isArray(parsed.approvals) ? parsed.approvals : []).map(
      (a) =>
        ({
          ...a,
          policyVersion: a.policyVersion ?? AUTONOMY_POLICY_VERSION,
          singleUse: true as const,
          status: (a.status ?? "pending") as ToolActionApproval["status"],
          id: String(a.id ?? "unknown"),
          toolName: String(a.toolName ?? ""),
          consequence: (a.consequence ?? "UNKNOWN") as ToolConsequence,
          paramHash: String(a.paramHash ?? ""),
          actionSummary: String(a.actionSummary ?? ""),
          createdAt: String(a.createdAt ?? new Date().toISOString()),
          expiresAt: String(a.expiresAt ?? new Date().toISOString()),
        }) satisfies ToolActionApproval,
    );
    return { version: 2, approvals };
  } catch {
    return { version: 2, approvals: [] };
  }
}

async function saveUnlocked(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true, mode: 0o700 });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, {
    mode: 0o600,
  });
  try {
    await fs.chmod(STORE_PATH, 0o600);
  } catch {
    /* ignore */
  }
}

async function withStoreLock<T>(fn: (store: Store) => Promise<T>): Promise<T> {
  const release = await acquireLock();
  try {
    const store = await loadUnlocked();
    const result = await fn(store);
    await saveUnlocked(store);
    return result;
  } finally {
    await release();
  }
}

export function sanitizeArgsForPolicy(
  args: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args ?? {})) {
    if (SECRET_KEY_RE.test(k)) {
      out[k] = "[REDACTED]";
      continue;
    }
    if (typeof v === "string" && /sk-[a-zA-Z0-9]{10,}|Bearer\s+\S+/i.test(v)) {
      out[k] = "[REDACTED]";
      continue;
    }
    out[k] = v;
  }
  return out;
}

export function hashToolParams(args: Record<string, unknown>): string {
  const sanitized = sanitizeArgsForPolicy(args);
  const stable = JSON.stringify(sanitized, Object.keys(sanitized).sort());
  return crypto.createHash("sha256").update(stable).digest("hex");
}

export function summarizeParams(args: Record<string, unknown>): string {
  const s = sanitizeArgsForPolicy(args);
  const raw = JSON.stringify(s);
  return raw.length > 240 ? `${raw.slice(0, 240)}…` : raw;
}

export async function createPendingToolApproval(opts: {
  toolName: string;
  consequence: ToolConsequence;
  args: Record<string, unknown>;
  actionSummary: string;
  ttlMs?: number;
}): Promise<ToolActionApproval> {
  return withStoreLock(async (store) => {
    const now = Date.now();
    const approval: ToolActionApproval = {
      id: `ta_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      toolName: opts.toolName,
      consequence: opts.consequence,
      paramHash: hashToolParams(opts.args),
      actionSummary: opts.actionSummary.slice(0, 400),
      status: "pending",
      singleUse: true,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + (opts.ttlMs ?? 60 * 60 * 1000)).toISOString(),
      policyVersion: AUTONOMY_POLICY_VERSION,
    };
    store.approvals = [approval, ...store.approvals].slice(0, 200);
    return approval;
  });
}

export async function grantToolApproval(opts: {
  toolName: string;
  consequence: ToolConsequence;
  args: Record<string, unknown>;
  actionSummary?: string;
  ttlMs?: number;
}): Promise<ToolActionApproval> {
  return withStoreLock(async (store) => {
    const now = Date.now();
    const approval: ToolActionApproval = {
      id: `ta_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      toolName: opts.toolName,
      consequence: opts.consequence,
      paramHash: hashToolParams(opts.args),
      actionSummary: (opts.actionSummary ?? opts.toolName).slice(0, 400),
      status: "approved",
      singleUse: true,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + (opts.ttlMs ?? 60 * 60 * 1000)).toISOString(),
      resolvedAt: new Date(now).toISOString(),
      policyVersion: AUTONOMY_POLICY_VERSION,
    };
    store.approvals = [approval, ...store.approvals].slice(0, 200);
    return approval;
  });
}

export async function resolveToolApproval(
  id: string,
  status: "approved" | "rejected",
): Promise<ToolActionApproval | null> {
  return withStoreLock(async (store) => {
    const found = store.approvals.find((a) => a.id === id);
    if (!found) return null;
    if (found.status !== "pending") return found;
    found.status = status;
    found.resolvedAt = new Date().toISOString();
    return found;
  });
}

export async function findMatchingApproval(opts: {
  toolName: string;
  args: Record<string, unknown>;
}): Promise<ToolActionApproval | null> {
  return withStoreLock(async (store) => {
    const hash = hashToolParams(opts.args);
    const now = Date.now();
    for (const a of store.approvals) {
      if (a.toolName !== opts.toolName) continue;
      if (a.paramHash !== hash) continue;
      if (a.status !== "approved") continue;
      if (a.policyVersion !== AUTONOMY_POLICY_VERSION) continue;
      if (Date.parse(a.expiresAt) < now) {
        a.status = "expired";
        continue;
      }
      return { ...a };
    }
    return null;
  });
}

export type ConsumeResult =
  | { ok: true; approval: ToolActionApproval }
  | {
      ok: false;
      code:
        | "APPROVAL_NOT_FOUND"
        | "APPROVAL_EXPIRED"
        | "APPROVAL_ALREADY_CONSUMED"
        | "APPROVAL_INVALIDATED"
        | "APPROVAL_POLICY_MISMATCH";
      reason: string;
    };

/**
 * Atomically consume matching approval.
 * Recomputes hash at consume boundary (TOCTOU protection).
 */
export async function consumeMatchingApproval(opts: {
  toolName: string;
  args: Record<string, unknown>;
  /** Expected hash from earlier check — if provided and differs, invalidate */
  expectedParamHash?: string;
}): Promise<ToolActionApproval | null> {
  const result = await consumeMatchingApprovalDetailed(opts);
  return result.ok ? result.approval : null;
}

export async function consumeMatchingApprovalDetailed(opts: {
  toolName: string;
  args: Record<string, unknown>;
  expectedParamHash?: string;
}): Promise<ConsumeResult> {
  const hashNow = hashToolParams(opts.args);
  if (opts.expectedParamHash && opts.expectedParamHash !== hashNow) {
    return {
      ok: false,
      code: "APPROVAL_INVALIDATED",
      reason: "Parameter hash changed between check and consume (TOCTOU).",
    };
  }

  return withStoreLock(async (store) => {
    const now = Date.now();
    const found = store.approvals.find(
      (a) =>
        a.toolName === opts.toolName &&
        a.paramHash === hashNow &&
        a.status === "approved",
    );
    if (!found) {
      const any = store.approvals.find(
        (a) => a.toolName === opts.toolName && a.paramHash === hashNow,
      );
      if (any?.status === "consumed") {
        return {
          ok: false,
          code: "APPROVAL_ALREADY_CONSUMED",
          reason: "Single-use approval already consumed (concurrent/replay).",
        };
      }
      return {
        ok: false,
        code: "APPROVAL_NOT_FOUND",
        reason: "No matching approved approval.",
      };
    }
    if (found.policyVersion !== AUTONOMY_POLICY_VERSION) {
      return {
        ok: false,
        code: "APPROVAL_POLICY_MISMATCH",
        reason: `Approval policyVersion=${found.policyVersion} != ${AUTONOMY_POLICY_VERSION}`,
      };
    }
    if (Date.parse(found.expiresAt) < now) {
      found.status = "expired";
      return {
        ok: false,
        code: "APPROVAL_EXPIRED",
        reason: "Approval expired at execution boundary.",
      };
    }
    // Atomic consume under lock — second concurrent waiter will not find approved
    found.status = "consumed";
    found.consumedAt = new Date().toISOString();
    return { ok: true, approval: { ...found } };
  });
}

export async function listToolApprovals(): Promise<ToolActionApproval[]> {
  const store = await loadUnlocked();
  return store.approvals;
}

export async function clearToolApprovalsForTests(): Promise<void> {
  try {
    await fs.unlink(LOCK_PATH);
  } catch {
    /* ignore */
  }
  await saveUnlocked({ version: 2, approvals: [] });
}
