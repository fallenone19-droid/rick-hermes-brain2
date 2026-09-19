/**
 * Durable consequential execution ledger for crash/retry safety.
 * Prevents: claim → side effect → crash → blind re-exec.
 * TI-C2B: NEW keys are tenant/{id}:: or legacy-unbound:: namespaced.
 * Does not rewrite historical raw keys already present (D6D/D6E preserve).
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  resolveDurableBinding,
  resolveLedgerKey,
  assertTenantPreservedAcross,
  type DurableBinding,
} from "@/lib/rick-tenant-isolation-propagation/c2b-durable";
import { authorizeDurableTenantPersist } from "@/lib/rick-tenant-isolation-propagation/durable-wall";
import type { ExecutionClaimState } from "./types";

const DEFAULT_LEDGER_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-ordered-execution-claims.json",
);

function ledgerPath(): string {
  if (process.env.RICK_AGO_LEDGER_PATH) {
    return path.resolve(process.env.RICK_AGO_LEDGER_PATH);
  }
  return DEFAULT_LEDGER_PATH;
}

function lockPath(): string {
  return `${ledgerPath()}.lock`;
}
export type DurableExecutionRow = {
  key: string;
  approvalId: string;
  toolName: string;
  paramHash: string;
  operationId: string;
  state: ExecutionClaimState;
  sideEffectPossible: boolean;
  receiptPresent: boolean;
  updatedAt: string;
  /** C2B binding metadata (NEW rows); historical rows may omit */
  tenant_binding_status?: "BOUND" | "LEGACY_UNBOUND";
  tenant_id?: string | null;
};

type Ledger = { version: 1; rows: DurableExecutionRow[] };

export type AgoC2bOpts = {
  context?: unknown;
  allowLegacyUnbound?: boolean;
};

let activeOpts: AgoC2bOpts = { allowLegacyUnbound: true };

export function setAgoDurableTenantOpts(opts: AgoC2bOpts): void {
  activeOpts = opts;
}

function resolveBinding(opts?: AgoC2bOpts): DurableBinding {
  const use = opts ?? activeOpts;
  const auth = authorizeDurableTenantPersist({
    surface: "ago_durable_ledger",
  });
  if (!auth.ok) {
    throw new Error(`C2B_AGO_AUTH_REJECTED:${auth.code}:${auth.detail}`);
  }
  const r = resolveDurableBinding({
    surface: "ago_durable_ledger",
    context: use.context,
    allowLegacyUnbound:
      use.allowLegacyUnbound === true ||
      (use.context == null && use.allowLegacyUnbound !== false),
    failClosedIfMissing:
      use.context == null && use.allowLegacyUnbound === false,
  });
  if (!r.ok) {
    throw new Error(`C2B_AGO_BINDING_REJECTED:${r.code}:${r.detail}`);
  }
  return r.binding;
}

async function acquireLock(timeoutMs = 5000): Promise<() => Promise<void>> {
  const start = Date.now();
  const LOCK_PATH = lockPath();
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
  throw new Error("ORDERED_EXECUTION_LOCK_TIMEOUT");
}

async function load(): Promise<Ledger> {
  try {
    const raw = await fs.readFile(ledgerPath(), "utf8");
    const parsed = JSON.parse(raw) as Ledger;
    return {
      version: 1,
      rows: Array.isArray(parsed.rows) ? parsed.rows : [],
    };
  } catch {
    return { version: 1, rows: [] };
  }
}

async function save(ledger: Ledger): Promise<void> {
  const LEDGER_PATH = ledgerPath();
  await fs.mkdir(path.dirname(LEDGER_PATH), { recursive: true, mode: 0o700 });
  await fs.writeFile(LEDGER_PATH, `${JSON.stringify(ledger, null, 2)}\n`, {
    mode: 0o600,
  });
}

export function executionKey(opts: {
  approvalId: string;
  toolName: string;
  paramHash: string;
}): string {
  return `${opts.approvalId}|${opts.toolName}|${opts.paramHash}`;
}

/** C2B namespaced durable key for NEW claims */
export function namespacedExecutionKey(
  opts: {
    approvalId: string;
    toolName: string;
    paramHash: string;
  },
  c2b?: AgoC2bOpts,
): { durableKey: string; binding: DurableBinding; rawKey: string } {
  const rawKey = executionKey(opts);
  const binding = resolveBinding(c2b);
  const keyed = resolveLedgerKey(rawKey, binding);
  return { durableKey: keyed.durableKey, binding, rawKey };
}

/**
 * Before re-using an approval for consequential execution:
 * if prior claim/attempt lacks conclusive receipt → RECONCILE_REQUIRED.
 */
export async function checkDurableRetryGuard(opts: {
  approvalId: string;
  toolName: string;
  paramHash: string;
  tenantContext?: unknown;
  allowLegacyUnbound?: boolean;
}): Promise<{
  allow: boolean;
  reconcile: boolean;
  reason: string;
  row: DurableExecutionRow | null;
}> {
  const release = await acquireLock();
  try {
    const ledger = await load();
    const { durableKey, binding } = namespacedExecutionKey(opts, {
      context: opts.tenantContext,
      allowLegacyUnbound: opts.allowLegacyUnbound,
    });
    // Prefer namespaced NEW key; also check historical raw key (no rebind)
    const row =
      ledger.rows.find((r) => r.key === durableKey) ||
      ledger.rows.find((r) => r.key === executionKey(opts)) ||
      null;
    if (row?.tenant_id != null || row?.tenant_binding_status) {
      const prior: DurableBinding = {
        status:
          row.tenant_binding_status === "BOUND" ? "BOUND" : "LEGACY_UNBOUND",
        tenantId: row.tenant_id ?? null,
        tenant_binding_status:
          row.tenant_binding_status === "BOUND" ? "BOUND" : "LEGACY_UNBOUND",
        source:
          row.tenant_binding_status === "BOUND"
            ? "TRUSTED_CONTEXT"
            : "EXPLICIT_LEGACY_UNBOUND",
        surface: "ago_durable_ledger",
      };
      const preserved = assertTenantPreservedAcross(prior, binding);
      if (!preserved.ok) {
        return {
          allow: false,
          reconcile: true,
          reason: preserved.detail,
          row,
        };
      }
    }
    if (!row) {
      return { allow: true, reconcile: false, reason: "no_prior_claim", row: null };
    }
    if (row.state === "VERIFIED" && row.receiptPresent) {
      return {
        allow: false,
        reconcile: false,
        reason: "already_verified_do_not_replay",
        row,
      };
    }
    if (
      (row.state === "CLAIMED" ||
        row.state === "ATTEMPTED" ||
        row.state === "UNKNOWN" ||
        row.state === "RECONCILE_REQUIRED") &&
      row.sideEffectPossible &&
      !row.receiptPresent
    ) {
      row.state = "RECONCILE_REQUIRED";
      row.updatedAt = new Date().toISOString();
      await save(ledger);
      return {
        allow: false,
        reconcile: true,
        reason: "uncertain_crash_after_claim_or_attempt",
        row,
      };
    }
    if (row.state === "FAILED" && !row.sideEffectPossible) {
      return { allow: true, reconcile: false, reason: "prior_failed_clean", row };
    }
    if (row.state === ("CONSUMED" as ExecutionClaimState)) {
      return {
        allow: false,
        reconcile: false,
        reason: "approval_execution_already_consumed",
        row,
      };
    }
    return { allow: true, reconcile: false, reason: "prior_state_ok", row };
  } finally {
    await release();
  }
}

export async function upsertDurableExecution(
  row: DurableExecutionRow,
  c2b?: AgoC2bOpts,
): Promise<void> {
  const release = await acquireLock();
  try {
    const ledger = await load();
    const binding = resolveBinding(c2b ?? activeOpts);
    // If caller passed raw key, namespace it for NEW writes
    let key = row.key;
    if (
      !key.startsWith("tenant/") &&
      !key.startsWith("legacy-unbound::") &&
      !key.startsWith("legacy-unbound/")
    ) {
      key = resolveLedgerKey(row.key, binding).durableKey;
    }
    const next: DurableExecutionRow = {
      ...row,
      key,
      tenant_binding_status: binding.status,
      tenant_id: binding.tenantId,
    };
    const idx = ledger.rows.findIndex((r) => r.key === next.key);
    if (idx >= 0) {
      const existing = ledger.rows[idx]!;
      if (
        existing.tenant_id != null ||
        existing.tenant_binding_status === "BOUND"
      ) {
        const prior: DurableBinding = {
          status:
            existing.tenant_binding_status === "BOUND"
              ? "BOUND"
              : "LEGACY_UNBOUND",
          tenantId: existing.tenant_id ?? null,
          tenant_binding_status:
            existing.tenant_binding_status === "BOUND"
              ? "BOUND"
              : "LEGACY_UNBOUND",
          source:
            existing.tenant_binding_status === "BOUND"
              ? "TRUSTED_CONTEXT"
              : "EXPLICIT_LEGACY_UNBOUND",
          surface: "ago_durable_ledger",
        };
        const preserved = assertTenantPreservedAcross(prior, binding);
        if (!preserved.ok) {
          throw new Error(`C2B_AGO_CROSS_TENANT:${preserved.detail}`);
        }
      }
      ledger.rows[idx] = next;
    } else {
      ledger.rows.push(next);
    }
    // Bound retention
    if (ledger.rows.length > 500) {
      ledger.rows = ledger.rows.slice(-400);
    }
    await save(ledger);
  } finally {
    await release();
  }
}

export async function __resetDurableExecutionLedgerForTests(): Promise<void> {
  activeOpts = { allowLegacyUnbound: true };
  try {
    await fs.unlink(ledgerPath());
  } catch {
    /* ok */
  }
  try {
    await fs.unlink(lockPath());
  } catch {
    /* ok */
  }
}
