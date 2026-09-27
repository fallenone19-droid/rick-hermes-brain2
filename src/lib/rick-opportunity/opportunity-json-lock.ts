/**
 * Shared exclusive lock for `.hermes/memory/rick-opportunity.json`.
 * Hermes async path — wait must yield the event loop (never Atomics.wait).
 *
 * Lock file payload: { pid, acquiredAt, owner }
 * Stale recovery is conservative: only reclaim when owner PID is proven dead,
 * or when the payload is empty/malformed AND mtime is older than STALE_LOCK_MS.
 * Never steal a recent live lock.
 */
import {
  openSync,
  closeSync,
  unlinkSync,
  writeFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
  statSync,
  fsyncSync,
} from "node:fs";
import path from "node:path";

export const OPPORTUNITY_JSON_LOCK_STALE_MS = 30_000;
export const OPPORTUNITY_JSON_LOCK_WAIT_MS = 20;
export const OPPORTUNITY_JSON_LOCK_TIMEOUT_MS = 8_000;

export type OpportunityJsonLockPayload = {
  pid: number;
  acquiredAt: string;
  owner: "hermes" | "cc";
};

export function opportunityJsonLockPath(storeFilePath: string): string {
  return `${storeFilePath}.lock`;
}

function sleepAsync(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    // EPERM: process exists but we cannot signal it — treat as live.
    return err.code === "EPERM";
  }
}

function readLockPayload(
  lockFile: string,
): { ok: true; payload: OpportunityJsonLockPayload } | { ok: false; reason: string } {
  try {
    const raw = readFileSync(lockFile, "utf8").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const parsed = JSON.parse(raw) as OpportunityJsonLockPayload;
    if (!Number.isInteger(parsed?.pid) || typeof parsed?.acquiredAt !== "string") {
      return { ok: false, reason: "malformed" };
    }
    return { ok: true, payload: parsed };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

function lockMtimeAgeMs(lockFile: string): number {
  try {
    return Date.now() - statSync(lockFile).mtimeMs;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * Attempt conservative stale-lock recovery.
 * @returns true if lock file was removed (caller should retry acquire)
 */
export function tryRecoverStaleOpportunityJsonLock(
  lockFile: string,
  opts: { staleMs?: number; nowMs?: number } = {},
): boolean {
  if (!existsSync(lockFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_LOCK_STALE_MS;
  const age = lockMtimeAgeMs(lockFile);
  const parsed = readLockPayload(lockFile);

  if (parsed.ok) {
    if (isProcessAlive(parsed.payload.pid)) {
      // Live owner — never steal.
      return false;
    }
    // Owner PID is dead → safe orphan reclaim.
    try {
      unlinkSync(lockFile);
      return true;
    } catch {
      return false;
    }
  }

  // Empty/malformed: only reclaim if clearly stale by mtime (crash mid-write).
  if (age >= staleMs) {
    try {
      unlinkSync(lockFile);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function writeLockPayload(fd: number, owner: "hermes" | "cc"): void {
  const payload: OpportunityJsonLockPayload = {
    pid: process.pid,
    acquiredAt: new Date().toISOString(),
    owner,
  };
  writeFileSync(fd, `${JSON.stringify(payload)}\n`, "utf8");
  try {
    fsyncSync(fd);
  } catch {
    /* best-effort */
  }
}

/**
 * Acquire exclusive lock (async). Yields on contention — does not block the event loop.
 */
export async function withOpportunityJsonLockAsync<T>(
  storeFilePath: string,
  fn: () => Promise<T>,
  opts: { owner?: "hermes" | "cc"; timeoutMs?: number } = {},
): Promise<T> {
  const lockFile = opportunityJsonLockPath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  const timeoutMs = opts.timeoutMs ?? OPPORTUNITY_JSON_LOCK_TIMEOUT_MS;
  const owner = opts.owner ?? "hermes";
  const started = Date.now();
  let fd: number | undefined;

  for (;;) {
    try {
      fd = openSync(lockFile, "wx");
      writeLockPayload(fd, owner);
      break;
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code !== "EEXIST") throw e;
      // Non-blocking wait: yield so the lock holder can finish and release.
      tryRecoverStaleOpportunityJsonLock(lockFile);
      if (Date.now() - started > timeoutMs) {
        throw new Error("opportunity store lock timeout");
      }
      await sleepAsync(OPPORTUNITY_JSON_LOCK_WAIT_MS);
    }
  }

  try {
    return await fn();
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        /* ignore */
      }
      try {
        unlinkSync(lockFile);
      } catch {
        /* ignore */
      }
    }
  }
}

/** Sync variant for Control Center (no await inside critical section). */
export function withOpportunityJsonLockSync<T>(
  storeFilePath: string,
  fn: () => T,
  opts: { owner?: "hermes" | "cc"; timeoutMs?: number } = {},
): T {
  const lockFile = opportunityJsonLockPath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  const timeoutMs = opts.timeoutMs ?? OPPORTUNITY_JSON_LOCK_TIMEOUT_MS;
  const owner = opts.owner ?? "cc";
  const started = Date.now();
  let fd: number | undefined;

  for (;;) {
    try {
      fd = openSync(lockFile, "wx");
      writeLockPayload(fd, owner);
      break;
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code !== "EEXIST") throw e;
      tryRecoverStaleOpportunityJsonLock(lockFile);
      if (Date.now() - started > timeoutMs) {
        throw new Error("opportunity store lock timeout");
      }
      // Sync wait is acceptable here: CC critical sections do not await.
      const sab = new SharedArrayBuffer(4);
      Atomics.wait(new Int32Array(sab), 0, 0, OPPORTUNITY_JSON_LOCK_WAIT_MS);
    }
  }

  try {
    return fn();
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        /* ignore */
      }
      try {
        unlinkSync(lockFile);
      } catch {
        /* ignore */
      }
    }
  }
}
