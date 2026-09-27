/**
 * Ownership-safe exclusive lock for `.hermes/memory/rick-opportunity.json`.
 *
 * Protocol (CC + Hermes MUST match):
 * - Payload: { lockId, pid, hostId, platform, acquiredAt, owner }
 * - Holder releases ONLY if pathname still contains its lockId
 * - Stale recovery uses a recovery lease (.lock.recovering) and re-reads
 *   the primary lock under that lease before unlinking — never deletes a
 *   replacement lock acquired after the initial stale observation
 * - PID-dead recovery only when hostId matches this host (same PID namespace).
 *   Foreign-host locks are fail-closed (not reclaimed via PID)
 * - Async wait yields the event loop (never Atomics.wait)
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
import { randomBytes } from "node:crypto";
import os from "node:os";

export const OPPORTUNITY_JSON_LOCK_STALE_MS = 30_000;
export const OPPORTUNITY_JSON_LOCK_WAIT_MS = 20;
export const OPPORTUNITY_JSON_LOCK_TIMEOUT_MS = 8_000;

/** Same-host required for PID-liveness checks (WSL vs Windows ≠ same PID namespace). */
export const LOCK_PID_NAMESPACE_STATUS = "SAME_HOST_REQUIRED";

export type OpportunityJsonLockPayload = {
  lockId: string;
  pid: number;
  hostId: string;
  platform: string;
  acquiredAt: string;
  owner: "hermes" | "cc";
};

export type AcquiredLock = {
  fd: number;
  lockId: string;
  lockFile: string;
};

export function opportunityJsonLockPath(storeFilePath: string): string {
  return `${storeFilePath}.lock`;
}

export function opportunityJsonRecoveryLeasePath(storeFilePath: string): string {
  return `${storeFilePath}.lock.recovering`;
}

export function currentLockHostId(): string {
  return String(os.hostname() || "unknown-host");
}

function mintLockId(): string {
  return `lk_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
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
    return err.code === "EPERM";
  }
}

export function readLockPayload(
  lockFile: string,
): { ok: true; payload: OpportunityJsonLockPayload } | { ok: false; reason: string } {
  try {
    const raw = readFileSync(lockFile, "utf8").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const parsed = JSON.parse(raw) as OpportunityJsonLockPayload;
    if (
      typeof parsed?.lockId !== "string" ||
      !parsed.lockId ||
      !Number.isInteger(parsed?.pid) ||
      typeof parsed?.acquiredAt !== "string" ||
      typeof parsed?.hostId !== "string"
    ) {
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

function writeLockPayloadToFd(
  fd: number,
  owner: "hermes" | "cc",
  lockId: string,
): OpportunityJsonLockPayload {
  const payload: OpportunityJsonLockPayload = {
    lockId,
    pid: process.pid,
    hostId: currentLockHostId(),
    platform: process.platform,
    acquiredAt: new Date().toISOString(),
    owner,
  };
  writeFileSync(fd, `${JSON.stringify(payload)}\n`, "utf8");
  try {
    fsyncSync(fd);
  } catch {
    /* best-effort */
  }
  return payload;
}

/**
 * Release only if pathname still holds our lockId.
 * Returns true if unlinked, false if left alone (replaced / missing / other owner).
 */
export function releaseOwnedOpportunityJsonLock(
  lockFile: string,
  lockId: string,
  fd?: number | null,
): boolean {
  if (fd != null) {
    try {
      closeSync(fd);
    } catch {
      /* ignore */
    }
  }
  if (!lockId || !existsSync(lockFile)) return false;
  const current = readLockPayload(lockFile);
  if (!current.ok || current.payload.lockId !== lockId) {
    // Pathname replaced or not ours — do NOT unlink.
    return false;
  }
  try {
    unlinkSync(lockFile);
    return true;
  } catch {
    return false;
  }
}

function acquireRecoveryLease(storeFilePath: string): number | null {
  const lease = opportunityJsonRecoveryLeasePath(storeFilePath);
  try {
    return openSync(lease, "wx");
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "EEXIST") return null;
    throw e;
  }
}

function releaseRecoveryLease(storeFilePath: string, fd: number | null): void {
  const lease = opportunityJsonRecoveryLeasePath(storeFilePath);
  if (fd != null) {
    try {
      closeSync(fd);
    } catch {
      /* ignore */
    }
  }
  try {
    if (existsSync(lease)) unlinkSync(lease);
  } catch {
    /* ignore */
  }
}

function isStaleCandidate(
  lockFile: string,
  parsed: ReturnType<typeof readLockPayload>,
  staleMs: number,
): { stale: boolean; observedLockId: string | null } {
  if (parsed.ok) {
    const { payload } = parsed;
    // Foreign host: fail closed — cannot prove PID liveness across namespaces.
    if (payload.hostId !== currentLockHostId()) {
      return { stale: false, observedLockId: payload.lockId };
    }
    if (isProcessAlive(payload.pid)) {
      return { stale: false, observedLockId: payload.lockId };
    }
    return { stale: true, observedLockId: payload.lockId };
  }
  // Empty/malformed: only stale by age.
  if (lockMtimeAgeMs(lockFile) >= staleMs) {
    return { stale: true, observedLockId: null };
  }
  return { stale: false, observedLockId: null };
}

/**
 * Ownership-safe stale recovery.
 * Serializes via `.lock.recovering` lease; re-validates primary lock under lease
 * before unlink so a live replacement cannot be deleted.
 */
export function tryRecoverStaleOpportunityJsonLock(
  lockFile: string,
  opts: { staleMs?: number; storeFilePath?: string } = {},
): boolean {
  if (!existsSync(lockFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_LOCK_STALE_MS;
  const storeFilePath =
    opts.storeFilePath ||
    (lockFile.endsWith(".lock") ? lockFile.slice(0, -".lock".length) : lockFile);

  // Observe candidate outside lease (fast path).
  const first = readLockPayload(lockFile);
  const firstDecision = isStaleCandidate(lockFile, first, staleMs);
  if (!firstDecision.stale) return false;

  const leaseFd = acquireRecoveryLease(storeFilePath);
  if (leaseFd == null) {
    // Another recovery in progress — do not race unlink.
    return false;
  }

  try {
    if (!existsSync(lockFile)) return false;
    // Re-read + revalidate under lease.
    const again = readLockPayload(lockFile);
    const second = isStaleCandidate(lockFile, again, staleMs);
    if (!second.stale) return false;

    // Identity check: if we observed a specific lockId, it must still be that lockId.
    if (
      firstDecision.observedLockId != null &&
      second.observedLockId !== firstDecision.observedLockId
    ) {
      return false;
    }
    // For empty/malformed (no lockId), require still empty/malformed under lease.
    if (firstDecision.observedLockId == null && again.ok) {
      return false;
    }

    try {
      unlinkSync(lockFile);
      return true;
    } catch {
      return false;
    }
  } finally {
    releaseRecoveryLease(storeFilePath, leaseFd);
  }
}

/**
 * Ownership-safe cleanup after wx create when payload init fails.
 * Removes only this acquisition's partial/empty lock — never a replacement.
 */
function cleanupFailedAcquisition(
  lockFile: string,
  lockId: string | undefined,
  fd: number | undefined,
): void {
  if (fd != null) {
    try {
      closeSync(fd);
    } catch {
      /* ignore */
    }
  }
  if (!existsSync(lockFile)) return;
  const cur = readLockPayload(lockFile);
  if (!cur.ok) {
    try {
      unlinkSync(lockFile);
    } catch {
      /* ignore */
    }
    return;
  }
  if (lockId && cur.payload.lockId === lockId) {
    try {
      unlinkSync(lockFile);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Acquire lock once. On payload-write failure: close fd and remove ONLY this
 * acquisition's partial lock (never another holder's replacement).
 */
export function tryAcquireOpportunityJsonLock(
  storeFilePath: string,
  owner: "hermes" | "cc" = "hermes",
): AcquiredLock | null {
  const lockFile = opportunityJsonLockPath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  let fd: number | undefined;
  let lockId: string | undefined;
  try {
    fd = openSync(lockFile, "wx");
    lockId = mintLockId();
    writeLockPayloadToFd(fd, owner, lockId);
    return { fd, lockId, lockFile };
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "EEXIST") {
      return null;
    }
    cleanupFailedAcquisition(lockFile, lockId, fd);
    throw e;
  }
}

export async function withOpportunityJsonLockAsync<T>(
  storeFilePath: string,
  fn: () => Promise<T>,
  opts: { owner?: "hermes" | "cc"; timeoutMs?: number } = {},
): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? OPPORTUNITY_JSON_LOCK_TIMEOUT_MS;
  const owner = opts.owner ?? "hermes";
  const started = Date.now();
  let acquired: AcquiredLock | null = null;

  for (;;) {
    acquired = tryAcquireOpportunityJsonLock(storeFilePath, owner);
    if (acquired) break;
    tryRecoverStaleOpportunityJsonLock(opportunityJsonLockPath(storeFilePath), {
      storeFilePath,
    });
    if (Date.now() - started > timeoutMs) {
      throw new Error("opportunity store lock timeout");
    }
    await sleepAsync(OPPORTUNITY_JSON_LOCK_WAIT_MS);
  }

  try {
    return await fn();
  } finally {
    releaseOwnedOpportunityJsonLock(acquired.lockFile, acquired.lockId, acquired.fd);
  }
}

export function withOpportunityJsonLockSync<T>(
  storeFilePath: string,
  fn: () => T,
  opts: { owner?: "hermes" | "cc"; timeoutMs?: number } = {},
): T {
  const timeoutMs = opts.timeoutMs ?? OPPORTUNITY_JSON_LOCK_TIMEOUT_MS;
  const owner = opts.owner ?? "cc";
  const started = Date.now();
  let acquired: AcquiredLock | null = null;

  for (;;) {
    acquired = tryAcquireOpportunityJsonLock(storeFilePath, owner);
    if (acquired) break;
    tryRecoverStaleOpportunityJsonLock(opportunityJsonLockPath(storeFilePath), {
      storeFilePath,
    });
    if (Date.now() - started > timeoutMs) {
      throw new Error("opportunity store lock timeout");
    }
    const sab = new SharedArrayBuffer(4);
    Atomics.wait(new Int32Array(sab), 0, 0, OPPORTUNITY_JSON_LOCK_WAIT_MS);
  }

  try {
    return fn();
  } finally {
    releaseOwnedOpportunityJsonLock(acquired.lockFile, acquired.lockId, acquired.fd);
  }
}

/** Test helper: force a payload write failure after wx create. */
export function __acquireWithPayloadWriteHookForTests(
  storeFilePath: string,
  owner: "hermes" | "cc",
  writeHook: (fd: number, lockId: string) => void,
): AcquiredLock {
  const lockFile = opportunityJsonLockPath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  let fd: number | undefined;
  let lockId: string | undefined;
  try {
    fd = openSync(lockFile, "wx");
    lockId = mintLockId();
    writeHook(fd, lockId);
    return { fd, lockId, lockFile };
  } catch (e) {
    cleanupFailedAcquisition(lockFile, lockId, fd);
    throw e;
  }
}
