/** Watch the watcher. Pure decisions. The scheduled sentinel is PowerShell with no node. */

export const HEARTBEAT_STALE_MS = 12 * 60 * 1000;
export const WORKER_MAX_RUNTIME_MS = 90 * 60 * 1000;
export const SENTINEL_RESTARTS_BEFORE_URGENT = 2;

export type Heartbeat = {
  written_at: string;
  pass_id: string;
  result: "PASS" | "FAIL";
  steps: Array<{ name: string; ms: number; result: string }>;
};

export function parseHeartbeat(raw: string | null | undefined): Heartbeat | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Heartbeat>;
    if (!parsed.written_at || !parsed.pass_id || !parsed.result) return null;
    const when = Date.parse(parsed.written_at);
    if (!Number.isFinite(when)) return null;
    return {
      written_at: parsed.written_at,
      pass_id: String(parsed.pass_id),
      result: parsed.result === "PASS" ? "PASS" : "FAIL",
      steps: Array.isArray(parsed.steps) ? parsed.steps : [],
    };
  } catch {
    return null;
  }
}

export function heartbeatAgeMs(raw: string | null | undefined, now: Date): number | null {
  const beat = parseHeartbeat(raw);
  if (!beat) return null;
  return now.getTime() - Date.parse(beat.written_at);
}

/**
 * Missing or corrupt heartbeat restarts the reconciler.
 * A heartbeat that has never been installed yet (no file, and the sentinel has not seen one)
 * waits, so the first install does not kill a healthy machine.
 * Once a heartbeat has been seen, deleting it is a restart.
 */
export function sentinelDecision(opts: {
  raw: string | null;
  seenHeartbeatBefore: boolean;
  consecutiveRestartFailures: number;
  now: Date;
}): { action: "OK" | "WAIT" | "RESTART" | "URGENT"; reason: string } {
  const beat = parseHeartbeat(opts.raw);
  if (!beat) {
    if (!opts.seenHeartbeatBefore && opts.raw === null) return { action: "WAIT", reason: "HEARTBEAT_NOT_INSTALLED" };
    return { action: "RESTART", reason: opts.raw === null ? "HEARTBEAT_DELETED" : "HEARTBEAT_CORRUPT" };
  }
  const age = opts.now.getTime() - Date.parse(beat.written_at);
  if (age > HEARTBEAT_STALE_MS) {
    if (opts.consecutiveRestartFailures >= SENTINEL_RESTARTS_BEFORE_URGENT) {
      return { action: "URGENT", reason: "RESTARTS_FAILED" };
    }
    return { action: "RESTART", reason: "HEARTBEAT_STALE" };
  }
  return { action: "OK", reason: "FRESH" };
}

/** Cursor 500s and timeouts back off. The pass never waits forever. */
export function cursorAttemptPlan(attempt: number, status: number | "TIMEOUT"): { retry: boolean; waitMs: number } {
  const retryable = status === "TIMEOUT" || status === 500 || status === 502 || status === 503 || status === 504;
  if (!retryable || attempt >= 3) return { retry: false, waitMs: 0 };
  return { retry: true, waitMs: Math.min(30_000, 1000 * 2 ** attempt) };
}

export function workerLeaseExpired(startedAt: string | null, now: Date, maxMs = WORKER_MAX_RUNTIME_MS): boolean {
  const started = Date.parse(startedAt || "");
  if (!Number.isFinite(started)) return false;
  return now.getTime() - started >= maxMs;
}

export function workerOvertimeAction(opts: { ageMs: number; doctorRetries: number }): "WAIT" | "CANCEL_RETRY" | "REPAIR" {
  if (opts.ageMs < WORKER_MAX_RUNTIME_MS) return "WAIT";
  if (opts.doctorRetries < 1) return "CANCEL_RETRY";
  return "REPAIR";
}
