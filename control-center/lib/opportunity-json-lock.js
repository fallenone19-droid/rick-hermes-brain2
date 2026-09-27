/**
 * Ownership-safe exclusive lock for `.hermes/memory/rick-opportunity.json` (CC sync).
 * Payload/protocol MUST match `src/lib/rick-opportunity/opportunity-json-lock.ts`.
 *
 * Protocol:
 * - Payload: { lockId, pid, hostId, platform, acquiredAt, owner }
 * - Holder releases ONLY if pathname still contains its lockId
 * - Stale recovery uses `.lock.recovering` lease + re-read before unlink
 * - PID-dead recovery only when hostId matches this host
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
export const LOCK_PID_NAMESPACE_STATUS = "SAME_HOST_REQUIRED";

export function opportunityJsonLockPath(storeFilePath) {
  return `${storeFilePath}.lock`;
}

export function opportunityJsonRecoveryLeasePath(storeFilePath) {
  return `${storeFilePath}.lock.recovering`;
}

export function currentLockHostId() {
  return String(os.hostname() || "unknown-host");
}

function mintLockId() {
  return `lk_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
}

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === "EPERM";
  }
}

export function readLockPayload(lockFile) {
  try {
    const raw = readFileSync(lockFile, "utf8").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const parsed = JSON.parse(raw);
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

function lockMtimeAgeMs(lockFile) {
  try {
    return Date.now() - statSync(lockFile).mtimeMs;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function writeLockPayloadToFd(fd, owner, lockId) {
  const payload = {
    lockId,
    pid: process.pid,
    hostId: currentLockHostId(),
    platform: process.platform,
    acquiredAt: new Date().toISOString(),
    owner: owner || "cc",
  };
  writeFileSync(fd, `${JSON.stringify(payload)}\n`, "utf8");
  try {
    fsyncSync(fd);
  } catch {
    /* best-effort */
  }
  return payload;
}

export function releaseOwnedOpportunityJsonLock(lockFile, lockId, fd) {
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
    return false;
  }
  try {
    unlinkSync(lockFile);
    return true;
  } catch {
    return false;
  }
}

function acquireRecoveryLease(storeFilePath) {
  const lease = opportunityJsonRecoveryLeasePath(storeFilePath);
  try {
    return openSync(lease, "wx");
  } catch (e) {
    if (e && e.code === "EEXIST") return null;
    throw e;
  }
}

function releaseRecoveryLease(storeFilePath, fd) {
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

function isStaleCandidate(lockFile, parsed, staleMs) {
  if (parsed.ok) {
    const payload = parsed.payload;
    if (payload.hostId !== currentLockHostId()) {
      return { stale: false, observedLockId: payload.lockId };
    }
    if (isProcessAlive(payload.pid)) {
      return { stale: false, observedLockId: payload.lockId };
    }
    return { stale: true, observedLockId: payload.lockId };
  }
  if (lockMtimeAgeMs(lockFile) >= staleMs) {
    return { stale: true, observedLockId: null };
  }
  return { stale: false, observedLockId: null };
}

export function tryRecoverStaleOpportunityJsonLock(lockFile, opts = {}) {
  if (!existsSync(lockFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_LOCK_STALE_MS;
  const storeFilePath =
    opts.storeFilePath ||
    (lockFile.endsWith(".lock") ? lockFile.slice(0, -".lock".length) : lockFile);

  const first = readLockPayload(lockFile);
  const firstDecision = isStaleCandidate(lockFile, first, staleMs);
  if (!firstDecision.stale) return false;

  const leaseFd = acquireRecoveryLease(storeFilePath);
  if (leaseFd == null) return false;

  try {
    if (!existsSync(lockFile)) return false;
    const again = readLockPayload(lockFile);
    const second = isStaleCandidate(lockFile, again, staleMs);
    if (!second.stale) return false;
    if (
      firstDecision.observedLockId != null &&
      second.observedLockId !== firstDecision.observedLockId
    ) {
      return false;
    }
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
function cleanupFailedAcquisition(lockFile, lockId, fd) {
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
    // Empty/malformed partial from our exclusive create — safe to remove.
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
  // else: pathname holds another holder's lockId — leave alone
}

export function tryAcquireOpportunityJsonLock(storeFilePath, owner = "cc") {
  const lockFile = opportunityJsonLockPath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  let fd;
  let lockId;
  try {
    fd = openSync(lockFile, "wx");
    lockId = mintLockId();
    writeLockPayloadToFd(fd, owner, lockId);
    return { fd, lockId, lockFile };
  } catch (e) {
    if (e && e.code === "EEXIST") return null;
    cleanupFailedAcquisition(lockFile, lockId, fd);
    throw e;
  }
}

function sleepSyncMs(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

export function withOpportunityJsonLockSync(storeFilePath, fn, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? OPPORTUNITY_JSON_LOCK_TIMEOUT_MS;
  const owner = opts.owner ?? "cc";
  const started = Date.now();
  let acquired = null;

  for (;;) {
    acquired = tryAcquireOpportunityJsonLock(storeFilePath, owner);
    if (acquired) break;
    tryRecoverStaleOpportunityJsonLock(opportunityJsonLockPath(storeFilePath), {
      storeFilePath,
    });
    if (Date.now() - started > timeoutMs) {
      throw new Error("opportunity store lock timeout");
    }
    sleepSyncMs(OPPORTUNITY_JSON_LOCK_WAIT_MS);
  }

  try {
    return fn();
  } finally {
    releaseOwnedOpportunityJsonLock(acquired.lockFile, acquired.lockId, acquired.fd);
  }
}

export function __acquireWithPayloadWriteHookForTests(
  storeFilePath,
  owner,
  writeHook,
) {
  const lockFile = opportunityJsonLockPath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  let fd;
  let lockId;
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
