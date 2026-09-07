/**
 * Narrow capability grants for cross-process workers — Stage 4.
 * Material safety: single-use, param-bound, expiry — no crypto theater.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export type CapabilityGrant = {
  id: string;
  tool: string;
  argsHash: string;
  issuedAt: string;
  expiresAt: string;
  singleUse: true;
  consumed: boolean;
  issuedBy: "main_autonomy_gate";
};

const STORE = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-capability-grants.json",
);

type Store = { version: 1; grants: CapabilityGrant[] };

function hashArgs(args: Record<string, unknown>): string {
  const keys = Object.keys(args).sort();
  const normalized: Record<string, unknown> = {};
  for (const k of keys) normalized[k] = args[k];
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return { version: 1, grants: Array.isArray(parsed.grants) ? parsed.grants : [] };
  } catch {
    return { version: 1, grants: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE), { recursive: true, mode: 0o700 });
  await fs.writeFile(STORE, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
}

/** Issue only after main autonomy approval — workers cannot self-issue. */
export async function issueCapabilityGrant(opts: {
  tool: string;
  args: Record<string, unknown>;
  ttlMs?: number;
}): Promise<CapabilityGrant> {
  const store = await load();
  const now = Date.now();
  const grant: CapabilityGrant = {
    id: `cap_${randomBytes(8).toString("hex")}`,
    tool: opts.tool,
    argsHash: hashArgs(opts.args),
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + (opts.ttlMs ?? 60_000)).toISOString(),
    singleUse: true,
    consumed: false,
    issuedBy: "main_autonomy_gate",
  };
  store.grants = [grant, ...store.grants].slice(0, 100);
  await save(store);
  return grant;
}

export async function consumeCapabilityGrant(opts: {
  grantId: string;
  tool: string;
  args: Record<string, unknown>;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const store = await load();
  const grant = store.grants.find((g) => g.id === opts.grantId);
  if (!grant) return { ok: false, reason: "GRANT_NOT_FOUND" };
  if (grant.consumed) return { ok: false, reason: "GRANT_ALREADY_CONSUMED" };
  if (grant.tool !== opts.tool) return { ok: false, reason: "GRANT_TOOL_MISMATCH" };
  if (grant.argsHash !== hashArgs(opts.args)) {
    return { ok: false, reason: "GRANT_ARGS_MISMATCH" };
  }
  if (Date.now() > Date.parse(grant.expiresAt)) {
    return { ok: false, reason: "GRANT_EXPIRED" };
  }
  grant.consumed = true;
  await save(store);
  return { ok: true };
}

export async function clearCapabilityGrantsForTests(): Promise<void> {
  await save({ version: 1, grants: [] });
}
