/**
 * Ownership-safe exclusive lock for `.hermes/memory/rick-opportunity.json` (CC sync).
 * Payload/protocol MUST match `src/lib/rick-opportunity/opportunity-json-lock.ts`.
 *
 * Protocol:
 * - Primary payload: { lockId, pid, hostId, platform, acquiredAt, owner }
 * - Holder releases ONLY if pathname still contains its lockId
 * - Stale recovery uses `.lock.recovering` lease with its own identity payload
 * - Recovery lease reclaim is bounded (rename-aside + identity verify) — no
 *   `.recovering.recovering` hierarchy
 * - PID-dead recovery only when hostId AND platform match (same PID namespace)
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
  renameSync,
} from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import os from "node:os";

export const OPPORTUNITY_JSON_LOCK_STALE_MS = 30_000;
export const OPPORTUNITY_JSON_LOCK_WAIT_MS = 20;
export const OPPORTUNITY_JSON_LOCK_TIMEOUT_MS = 8_000;
export const OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS = 30_000;
export const LOCK_PID_NAMESPACE_STATUS = "SAME_HOST_AND_PLATFORM_REQUIRED";

/** @type {null | (() => void)} */
let afterStaleObserveBeforeLeaseHook = null;
/** @type {null | (() => void)} */
let afterLeaseBeforeUnlinkHook = null;
let aliveProbeCount = 0;

export function opportunityJsonLockPath(storeFilePath) {
  return `${storeFilePath}.lock`;
}

export function opportunityJsonRecoveryLeasePath(storeFilePath) {
  return `${storeFilePath}.lock.recovering`;
}

export function currentLockHostId() {
  return String(os.hostname() || "unknown-host");
}

export function currentLockPlatform() {
  return process.platform;
}

function mintId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
}

function mintLockId() {
  return mintId("lk");
}

function mintRecoveryLeaseId() {
  return mintId("rl");
}

export function isProcessAlive(pid) {
  aliveProbeCount += 1;
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === "EPERM";
  }
}

export function __aliveProbeCountForTests() {
  return aliveProbeCount;
}

export function __resetAliveProbeCountForTests() {
  aliveProbeCount = 0;
}

/** Test-only barriers for deterministic recovery interleaving. */
export function __setRecoveryTestHooksForTests(hooks = {}) {
  afterStaleObserveBeforeLeaseHook =
    typeof hooks.afterStaleObserveBeforeLease === "function"
      ? hooks.afterStaleObserveBeforeLease
      : null;
  afterLeaseBeforeUnlinkHook =
    typeof hooks.afterLeaseBeforeUnlink === "function"
      ? hooks.afterLeaseBeforeUnlink
      : null;
}

export function __clearRecoveryTestHooksForTests() {
  afterStaleObserveBeforeLeaseHook = null;
  afterLeaseBeforeUnlinkHook = null;
}

function samePidNamespace(payload) {
  return (
    payload.hostId === currentLockHostId() &&
    payload.platform === currentLockPlatform()
  );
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
      typeof parsed?.hostId !== "string" ||
      typeof parsed?.platform !== "string" ||
      !parsed.platform
    ) {
      return { ok: false, reason: "malformed" };
    }
    return { ok: true, payload: parsed };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

export function readRecoveryLeasePayload(leaseFile) {
  try {
    const raw = readFileSync(leaseFile, "utf8").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.recoveryLeaseId !== "string" ||
      !parsed.recoveryLeaseId ||
      !Number.isInteger(parsed?.pid) ||
      typeof parsed?.acquiredAt !== "string" ||
      typeof parsed?.hostId !== "string" ||
      typeof parsed?.platform !== "string" ||
      !parsed.platform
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
    platform: currentLockPlatform(),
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

function writeRecoveryLeasePayloadToFd(fd, owner, recoveryLeaseId) {
  const payload = {
    recoveryLeaseId,
    pid: process.pid,
    hostId: currentLockHostId(),
    platform: currentLockPlatform(),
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

/**
 * Release recovery lease ONLY if pathname still holds our recoveryLeaseId.
 */
export function releaseOwnedRecoveryLease(leaseFile, recoveryLeaseId, fd) {
  if (fd != null) {
    try {
      closeSync(fd);
    } catch {
      /* ignore */
    }
  }
  if (!recoveryLeaseId || !existsSync(leaseFile)) return false;
  const current = readRecoveryLeasePayload(leaseFile);
  if (!current.ok || current.payload.recoveryLeaseId !== recoveryLeaseId) {
    return false;
  }
  try {
    unlinkSync(leaseFile);
    return true;
  } catch {
    return false;
  }
}

function isStaleIdentityHolder(parsed, filePath, staleMs) {
  if (parsed.ok) {
    const payload = parsed.payload;
    // Foreign host or platform: fail closed — do not probe PID.
    if (!samePidNamespace(payload)) {
      return {
        stale: false,
        observedId: payload.lockId || payload.recoveryLeaseId || null,
      };
    }
    if (isProcessAlive(payload.pid)) {
      return {
        stale: false,
        observedId: payload.lockId || payload.recoveryLeaseId || null,
      };
    }
    return {
      stale: true,
      observedId: payload.lockId || payload.recoveryLeaseId || null,
    };
  }
  if (lockMtimeAgeMs(filePath) >= staleMs) {
    return { stale: true, observedId: null };
  }
  return { stale: false, observedId: null };
}

function isStaleCandidate(lockFile, parsed, staleMs) {
  const r = isStaleIdentityHolder(parsed, lockFile, staleMs);
  return { stale: r.stale, observedLockId: r.observedId };
}

function isStaleRecoveryLease(leaseFile, parsed, staleMs) {
  const r = isStaleIdentityHolder(parsed, leaseFile, staleMs);
  return { stale: r.stale, observedLeaseId: r.observedId };
}

/**
 * Bounded reclaim of an orphan recovery lease via rename-aside + identity verify.
 * No nested `.recovering.recovering` file.
 */
export function tryReclaimStaleRecoveryLease(storeFilePath, opts = {}) {
  const leaseFile = opportunityJsonRecoveryLeasePath(storeFilePath);
  if (!existsSync(leaseFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS;

  const first = readRecoveryLeasePayload(leaseFile);
  const firstDecision = isStaleRecoveryLease(leaseFile, first, staleMs);
  if (!firstDecision.stale) return false;

  // Re-validate immediately before rename (ownership-safe).
  if (!existsSync(leaseFile)) return false;
  const again = readRecoveryLeasePayload(leaseFile);
  const second = isStaleRecoveryLease(leaseFile, again, staleMs);
  if (!second.stale) return false;
  if (
    firstDecision.observedLeaseId != null &&
    second.observedLeaseId !== firstDecision.observedLeaseId
  ) {
    return false;
  }
  if (firstDecision.observedLeaseId == null && again.ok) {
    return false;
  }

  const tombSuffix =
    firstDecision.observedLeaseId || `empty_${randomBytes(4).toString("hex")}`;
  const tomb = `${leaseFile}.dead.${tombSuffix}`;
  try {
    renameSync(leaseFile, tomb);
  } catch {
    return false;
  }

  // If we renamed a replacement lease, restore it and abort.
  const tombPayload = readRecoveryLeasePayload(tomb);
  if (firstDecision.observedLeaseId != null) {
    if (
      !tombPayload.ok ||
      tombPayload.payload.recoveryLeaseId !== firstDecision.observedLeaseId
    ) {
      try {
        if (!existsSync(leaseFile)) renameSync(tomb, leaseFile);
        else unlinkSync(tomb);
      } catch {
        /* best-effort restore */
      }
      return false;
    }
  } else if (tombPayload.ok) {
    try {
      if (!existsSync(leaseFile)) renameSync(tomb, leaseFile);
      else unlinkSync(tomb);
    } catch {
      /* best-effort */
    }
    return false;
  }

  try {
    unlinkSync(tomb);
  } catch {
    /* ignore */
  }
  return true;
}

function acquireRecoveryLease(storeFilePath, owner = "cc") {
  const leaseFile = opportunityJsonRecoveryLeasePath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });

  const tryOnce = () => {
    let fd;
    let recoveryLeaseId;
    try {
      fd = openSync(leaseFile, "wx");
      recoveryLeaseId = mintRecoveryLeaseId();
      writeRecoveryLeasePayloadToFd(fd, owner, recoveryLeaseId);
      return { fd, recoveryLeaseId, leaseFile };
    } catch (e) {
      if (e && e.code === "EEXIST") return null;
      // Payload init failure — cleanup our partial only.
      if (fd !== undefined) {
        try {
          closeSync(fd);
        } catch {
          /* ignore */
        }
        if (recoveryLeaseId) {
          releaseOwnedRecoveryLease(leaseFile, recoveryLeaseId, null);
        } else {
          const cur = readRecoveryLeasePayload(leaseFile);
          if (!cur.ok) {
            try {
              unlinkSync(leaseFile);
            } catch {
              /* ignore */
            }
          }
        }
      }
      throw e;
    }
  };

  let acquired = tryOnce();
  if (acquired) return acquired;

  // Orphan lease may permanently brick — reclaim if stale, then retry once.
  if (tryReclaimStaleRecoveryLease(storeFilePath)) {
    acquired = tryOnce();
    if (acquired) return acquired;
  }
  return null;
}

export function tryRecoverStaleOpportunityJsonLock(lockFile, opts = {}) {
  if (!existsSync(lockFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_LOCK_STALE_MS;
  const storeFilePath =
    opts.storeFilePath ||
    (lockFile.endsWith(".lock") ? lockFile.slice(0, -".lock".length) : lockFile);
  const owner = opts.owner ?? "cc";

  const first = readLockPayload(lockFile);
  const firstDecision = isStaleCandidate(lockFile, first, staleMs);
  if (!firstDecision.stale) return false;

  if (afterStaleObserveBeforeLeaseHook) {
    afterStaleObserveBeforeLeaseHook();
  }

  const lease = acquireRecoveryLease(storeFilePath, owner);
  if (lease == null) return false;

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

    if (afterLeaseBeforeUnlinkHook) {
      afterLeaseBeforeUnlinkHook();
    }

    try {
      unlinkSync(lockFile);
      return true;
    } catch {
      return false;
    }
  } finally {
    releaseOwnedRecoveryLease(lease.leaseFile, lease.recoveryLeaseId, lease.fd);
  }
}

/**
 * Ownership-safe cleanup after wx create when payload init fails.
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
      owner,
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

/** Test helper: acquire recovery lease directly. */
export function __acquireRecoveryLeaseForTests(storeFilePath, owner = "cc") {
  return acquireRecoveryLease(storeFilePath, owner);
}
