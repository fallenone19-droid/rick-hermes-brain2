import fs from "node:fs/promises";
import path from "node:path";
import type { ApprovalLevel, ApprovalRequest } from "@/lib/rick-core/types";

const APPROVALS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-approvals.json",
);

type Store = { version: 1; requests: ApprovalRequest[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(APPROVALS_PATH, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return { version: 1, requests: parsed.requests ?? [] };
  } catch {
    return { version: 1, requests: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(APPROVALS_PATH), { recursive: true });
  await fs.writeFile(
    APPROVALS_PATH,
    `${JSON.stringify(store, null, 2)}\n`,
    "utf8",
  );
}

export function inferApprovalLevel(action: string): ApprovalLevel {
  const a = action.toLowerCase();
  if (/\b(publish|upload|spend|pay|deploy|delete|email|post public)\b/.test(a)) {
    return 3;
  }
  if (/\b(write file|patch|sync|run script|create listing)\b/.test(a)) {
    return 2;
  }
  if (/\b(draft|plan|research|analyze|outline)\b/.test(a)) {
    return 1;
  }
  return 2;
}

export async function requestApproval(input: {
  action: string;
  reason: string;
  level?: ApprovalLevel;
}): Promise<ApprovalRequest> {
  const store = await load();
  const req: ApprovalRequest = {
    id: `ap_${Date.now().toString(36)}`,
    action: input.action,
    level: input.level ?? inferApprovalLevel(input.action),
    reason: input.reason,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  store.requests.push(req);
  await save(store);
  return req;
}

export async function resolveApproval(
  id: string,
  status: "approved" | "rejected",
): Promise<ApprovalRequest | null> {
  const store = await load();
  const req = store.requests.find((r) => r.id === id);
  if (!req) return null;
  req.status = status;
  req.resolvedAt = new Date().toISOString();
  await save(store);
  return req;
}

export async function listPendingApprovals(): Promise<ApprovalRequest[]> {
  const store = await load();
  return store.requests.filter((r) => r.status === "pending");
}

export function formatApproval(req: ApprovalRequest): string {
  return `Approval ${req.id} [L${req.level}] ${req.status}: ${req.action} — ${req.reason}`;
}
