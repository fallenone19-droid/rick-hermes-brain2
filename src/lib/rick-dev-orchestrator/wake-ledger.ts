/**
 * Wake ledger — scheduled/triggered wake without chat dependence.
 * Duplicate wakes with the same idempotency key do not spawn duplicate work.
 */
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { appendAtomicLine, writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";

export const WAKE_LEDGER_PATH = path.join(DEV_ROOT, "WAKE_LEDGER.jsonl");
export const LAST_WAKE_PATH = path.join(DEV_ROOT, "LAST_WAKE.json");

export type WakeReason =
  | "SCHEDULED"
  | "MANUAL_CLI"
  | "CURSOR_AUTOMATION"
  | "POST_MERGE"
  | "QUOTA_RESUME"
  | "APPROVAL_CONSUME"
  | "REVIEW_RESUME"
  | "SOAK"
  | "ACCEPTANCE_FIXTURE"
  | "UNKNOWN";

export type WakeRecord = {
  wakeId: string;
  reason: WakeReason;
  triggeredAt: string;
  idempotencyKey: string;
  duplicateOf: string | null;
  suppressed: boolean;
  processPid: number;
  detail: string;
};

function wakeKey(opts: {
  reason: WakeReason;
  stageId?: string | null;
  sourceCommit?: string | null;
  windowSeconds?: number;
}): string {
  const window = Math.floor(
    Date.now() / 1000 / Math.max(1, opts.windowSeconds ?? 120),
  );
  return createHash("sha256")
    .update(
      [
        opts.reason,
        opts.stageId || "",
        opts.sourceCommit || "",
        String(window),
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 24);
}

export async function loadLastWake(): Promise<WakeRecord | null> {
  return readJson<WakeRecord>(LAST_WAKE_PATH);
}

/**
 * Record a wake. If an identical wake already landed in the current
 * idempotency window, mark this as suppressed (caller must not duplicate work).
 */
export async function recordWake(opts: {
  reason: WakeReason;
  stageId?: string | null;
  sourceCommit?: string | null;
  detail?: string;
  forceNew?: boolean;
}): Promise<WakeRecord> {
  const idempotencyKey = wakeKey({
    reason: opts.reason,
    stageId: opts.stageId,
    sourceCommit: opts.sourceCommit,
  });
  const last = await loadLastWake();
  if (
    !opts.forceNew &&
    last &&
    last.idempotencyKey === idempotencyKey &&
    !last.suppressed
  ) {
    const dup: WakeRecord = {
      wakeId: randomUUID().replace(/-/g, "").slice(0, 16),
      reason: opts.reason,
      triggeredAt: new Date().toISOString(),
      idempotencyKey,
      duplicateOf: last.wakeId,
      suppressed: true,
      processPid: process.pid,
      detail: opts.detail || `duplicate of ${last.wakeId}`,
    };
    await writeAtomicJson(LAST_WAKE_PATH, dup);
    await appendAtomicLine(WAKE_LEDGER_PATH, JSON.stringify(dup));
    return dup;
  }

  const wake: WakeRecord = {
    wakeId: randomUUID().replace(/-/g, "").slice(0, 16),
    reason: opts.reason,
    triggeredAt: new Date().toISOString(),
    idempotencyKey,
    duplicateOf: null,
    suppressed: false,
    processPid: process.pid,
    detail: opts.detail || opts.reason,
  };
  await writeAtomicJson(LAST_WAKE_PATH, wake);
  await appendAtomicLine(WAKE_LEDGER_PATH, JSON.stringify(wake));
  return wake;
}

export function parseWakeReason(raw: string | undefined | null): WakeReason {
  const v = String(raw || "")
    .trim()
    .toUpperCase();
  const allowed: WakeReason[] = [
    "SCHEDULED",
    "MANUAL_CLI",
    "CURSOR_AUTOMATION",
    "POST_MERGE",
    "QUOTA_RESUME",
    "APPROVAL_CONSUME",
    "REVIEW_RESUME",
    "SOAK",
    "ACCEPTANCE_FIXTURE",
    "UNKNOWN",
  ];
  return (allowed.find((a) => a === v) || "UNKNOWN") as WakeReason;
}
