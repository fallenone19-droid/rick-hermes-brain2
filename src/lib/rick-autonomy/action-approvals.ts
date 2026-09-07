/**
 * Scoped, single-use tool approvals for autonomy enforcement.
 * Approval binds toolName + parameter hash — not broad permanent consent.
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

const SECRET_KEY_RE =
  /^(api[_-]?key|password|token|authorization|secret|cookie|credit|card|ssn)$/i;

export type ToolActionApproval = {
  id: string;
  toolName: string;
  consequence: ToolConsequence;
  /** sha256 of sanitized args — parameter binding */
  paramHash: string;
  actionSummary: string;
  status: "pending" | "approved" | "rejected" | "consumed" | "expired";
  singleUse: true;
  createdAt: string;
  expiresAt: string;
  resolvedAt?: string;
  consumedAt?: string;
};

type Store = { version: 1; approvals: ToolActionApproval[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      approvals: Array.isArray(parsed.approvals) ? parsed.approvals : [],
    };
  } catch {
    return { version: 1, approvals: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

/** Strip secrets before hashing / summarizing. */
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
  const store = await load();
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
  };
  store.approvals = [approval, ...store.approvals].slice(0, 200);
  await save(store);
  return approval;
}

export async function grantToolApproval(opts: {
  toolName: string;
  consequence: ToolConsequence;
  args: Record<string, unknown>;
  actionSummary?: string;
  ttlMs?: number;
}): Promise<ToolActionApproval> {
  const store = await load();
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
  };
  store.approvals = [approval, ...store.approvals].slice(0, 200);
  await save(store);
  return approval;
}

export async function resolveToolApproval(
  id: string,
  status: "approved" | "rejected",
): Promise<ToolActionApproval | null> {
  const store = await load();
  const found = store.approvals.find((a) => a.id === id);
  if (!found) return null;
  if (found.status !== "pending") return found;
  found.status = status;
  found.resolvedAt = new Date().toISOString();
  await save(store);
  return found;
}

/**
 * Find a valid approved (not consumed/expired) approval matching tool + params.
 * Does not consume.
 */
export async function findMatchingApproval(opts: {
  toolName: string;
  args: Record<string, unknown>;
}): Promise<ToolActionApproval | null> {
  const store = await load();
  const hash = hashToolParams(opts.args);
  const now = Date.now();
  for (const a of store.approvals) {
    if (a.toolName !== opts.toolName) continue;
    if (a.paramHash !== hash) continue;
    if (a.status !== "approved") continue;
    if (Date.parse(a.expiresAt) < now) {
      a.status = "expired";
      await save(store);
      continue;
    }
    return a;
  }
  return null;
}

/** Consume a matching approval (single-use). */
export async function consumeMatchingApproval(opts: {
  toolName: string;
  args: Record<string, unknown>;
}): Promise<ToolActionApproval | null> {
  const store = await load();
  const hash = hashToolParams(opts.args);
  const now = Date.now();
  const found = store.approvals.find(
    (a) =>
      a.toolName === opts.toolName &&
      a.paramHash === hash &&
      a.status === "approved" &&
      Date.parse(a.expiresAt) >= now,
  );
  if (!found) return null;
  found.status = "consumed";
  found.consumedAt = new Date().toISOString();
  await save(store);
  return found;
}

export async function listToolApprovals(): Promise<ToolActionApproval[]> {
  return (await load()).approvals;
}

/** Test isolation — wipe approval store. */
export async function clearToolApprovalsForTests(): Promise<void> {
  await save({ version: 1, approvals: [] });
}
