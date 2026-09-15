/**
 * Durable consequential execution ledger for crash/retry safety.
 * Prevents: claim → side effect → crash → blind re-exec.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { ExecutionClaimState } from "./types";

const LEDGER_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-ordered-execution-claims.json",
);
const LOCK_PATH = `${LEDGER_PATH}.lock`;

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
};

type Ledger = { version: 1; rows: DurableExecutionRow[] };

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
  throw new Error("ORDERED_EXECUTION_LOCK_TIMEOUT");
}

async function load(): Promise<Ledger> {
  try {
    const raw = await fs.readFile(LEDGER_PATH, "utf8");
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

/**
 * Before re-using an approval for consequential execution:
 * if prior claim/attempt lacks conclusive receipt → RECONCILE_REQUIRED.
 */
export async function checkDurableRetryGuard(opts: {
  approvalId: string;
  toolName: string;
  paramHash: string;
}): Promise<{
  allow: boolean;
  reconcile: boolean;
  reason: string;
  row: DurableExecutionRow | null;
}> {
  const release = await acquireLock();
  try {
    const ledger = await load();
    const key = executionKey(opts);
    const row = ledger.rows.find((r) => r.key === key) || null;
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
    if (row.state === "CONSUMED" as ExecutionClaimState) {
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
): Promise<void> {
  const release = await acquireLock();
  try {
    const ledger = await load();
    const idx = ledger.rows.findIndex((r) => r.key === row.key);
    if (idx >= 0) ledger.rows[idx] = row;
    else ledger.rows.push(row);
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
  try {
    await fs.unlink(LEDGER_PATH);
  } catch {
    /* ok */
  }
  try {
    await fs.unlink(LOCK_PATH);
  } catch {
    /* ok */
  }
}
