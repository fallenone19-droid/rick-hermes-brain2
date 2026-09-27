/**
 * Ownership-safe exclusive lock for `.hermes/memory/rick-opportunity.json` (CC sync).
 * Payload/protocol MUST match `src/lib/rick-opportunity/opportunity-json-lock.ts`.
 *
 * ## Recovery lease protocol (Repair 4)
 *
 * Recovery coordination uses a DIRECTORY lease at `<store>.lock.recovering/`:
 *   mkdir(leaseDir)           — atomic exclusive acquire (ABSENT → LIVE_OWNED)
 *   owner.json                — { recoveryLeaseId, pid, hostId, platform, acquiredAt, owner }
 *
 * Stale reclaim NEVER renames/moves/deletes the directory while ownership of
 * a live replacement might still be claimed. Instead:
 *   rename(owner.json → owner.dead.<id>)  — content claim; directory stays
 *   verify tomb identity; restore on mismatch; only then unlink + rmdir
 *
 * Because the directory remains until rmdir of an empty dir, another contender
 * cannot mkdir while a live owner.json might transiently have been moved aside.
 * Mismatch → restore owner.json → abort (no rmdir). Thus two live recovery
 * holders are impossible.
 *
 * State model: ABSENT | LIVE_OWNED(id) | STALE_OWNED(id) |
 *   RECOVERY_IN_PROGRESS(stale-id) | REPLACED_BY_LIVE(id) | RECOVERED(=ABSENT)
 *
 * PID liveness only when hostId AND platform match.
 * No `.recovering.recovering` hierarchy.
 */
import {
  openSync,
  closeSync,
  unlinkSync,
  writeFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmdirSync,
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
export const RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS = 1;

/** @type {null | (() => void)} */
let afterStaleObserveBeforeLeaseHook = null;
/** @type {null | (() => void)} */
let afterLeaseBeforeUnlinkHook = null;
/** @type {null | (() => void)} */
let beforeRecoveryLeaseOwnershipTransitionHook = null;
/** @type {null | Int32Array} */
let recoveryCsCounter = null;
let aliveProbeCount = 0;

export function opportunityJsonLockPath(storeFilePath) {
  return `${storeFilePath}.lock`;
}

/** Canonical recovery lease = directory path. */
export function opportunityJsonRecoveryLeasePath(storeFilePath) {
  return `${storeFilePath}.lock.recovering`;
}

export function recoveryLeaseOwnerPath(leaseDir) {
  return path.join(leaseDir, "owner.json");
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

export function __setRecoveryTestHooksForTests(hooks = {}) {
  afterStaleObserveBeforeLeaseHook =
    typeof hooks.afterStaleObserveBeforeLease === "function"
      ? hooks.afterStaleObserveBeforeLease
      : null;
  afterLeaseBeforeUnlinkHook =
    typeof hooks.afterLeaseBeforeUnlink === "function"
      ? hooks.afterLeaseBeforeUnlink
      : null;
  beforeRecoveryLeaseOwnershipTransitionHook =
    typeof hooks.beforeRecoveryLeaseOwnershipTransition === "function"
      ? hooks.beforeRecoveryLeaseOwnershipTransition
      : null;
}

export function __clearRecoveryTestHooksForTests() {
  afterStaleObserveBeforeLeaseHook = null;
  afterLeaseBeforeUnlinkHook = null;
  beforeRecoveryLeaseOwnershipTransitionHook = null;
}

/** SharedArrayBuffer Int32: [0]=inCS, [1]=maxCS */
export function __bindRecoveryCriticalSectionCounterForTests(sab) {
  recoveryCsCounter = sab ? new Int32Array(sab) : null;
}

function enterRecoveryCs() {
  if (!recoveryCsCounter) return;
  const cur = Atomics.add(recoveryCsCounter, 0, 1) + 1;
  let max = Atomics.load(recoveryCsCounter, 1);
  while (cur > max) {
    const prev = Atomics.compareExchange(recoveryCsCounter, 1, max, cur);
    if (prev === max) break;
    max = Atomics.load(recoveryCsCounter, 1);
  }
}

function leaveRecoveryCs() {
  if (!recoveryCsCounter) return;
  Atomics.add(recoveryCsCounter, 0, -1);
}

function samePidNamespace(payload) {
  return (
    payload.hostId === currentLockHostId() &&
    payload.platform === currentLockPlatform()
  );
}

function pathKind(p) {
  try {
    const st = statSync(p);
    if (st.isDirectory()) return "dir";
    if (st.isFile()) return "file";
    return "other";
  } catch {
    return "absent";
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

export function readRecoveryLeasePayload(leaseDirOrOwner) {
  let ownerFile;
  const kind = pathKind(leaseDirOrOwner);
  if (kind === "dir") {
    ownerFile = recoveryLeaseOwnerPath(leaseDirOrOwner);
  } else if (kind === "file") {
    // Direct owner.json or owner.dead.* tomb file.
    ownerFile = leaseDirOrOwner;
  } else {
    ownerFile = recoveryLeaseOwnerPath(leaseDirOrOwner);
  }
  try {
    if (!existsSync(ownerFile)) return { ok: false, reason: "empty" };
    const raw = readFileSync(ownerFile, "utf8").trim();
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

function lockMtimeAgeMs(filePath) {
  try {
    return Date.now() - statSync(filePath).mtimeMs;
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

function writeRecoveryOwnerFile(ownerFile, owner, recoveryLeaseId) {
  const payload = {
    recoveryLeaseId,
    pid: process.pid,
    hostId: currentLockHostId(),
    platform: currentLockPlatform(),
    acquiredAt: new Date().toISOString(),
    owner: owner || "cc",
  };
  writeFileSync(ownerFile, `${JSON.stringify(payload)}\n`, "utf8");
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
 * Release recovery lease ONLY if owner.json still holds our recoveryLeaseId.
 * Then rmdir. Never removes another holder's owner.json.
 */
export function releaseOwnedRecoveryLease(leaseDir, recoveryLeaseId, _fd) {
  if (!recoveryLeaseId || pathKind(leaseDir) !== "dir") return false;
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (!existsSync(ownerFile)) {
    // Our owner.json gone — do not rmdir (may be mid-reclaim / other holder).
    return false;
  }
  const current = readRecoveryLeasePayload(leaseDir);
  if (!current.ok || current.payload.recoveryLeaseId !== recoveryLeaseId) {
    return false;
  }
  try {
    unlinkSync(ownerFile);
  } catch {
    return false;
  }
  try {
    // Remove any leftover tombs we own naming, then rmdir if empty.
    cleanupRecoveryTombs(leaseDir);
    rmdirSync(leaseDir);
    return true;
  } catch {
    return false;
  }
}

function cleanupRecoveryTombs(leaseDir) {
  try {
    for (const name of readdirSync(leaseDir)) {
      if (name.startsWith("owner.dead.")) {
        try {
          unlinkSync(path.join(leaseDir, name));
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
}

function isStaleIdentityHolder(parsed, filePath, staleMs, idKey) {
  if (parsed.ok) {
    const payload = parsed.payload;
    if (!samePidNamespace(payload)) {
      return {
        stale: false,
        observedId:
          typeof payload[idKey] === "string" ? payload[idKey] : null,
      };
    }
    if (isProcessAlive(payload.pid)) {
      return {
        stale: false,
        observedId:
          typeof payload[idKey] === "string" ? payload[idKey] : null,
      };
    }
    return {
      stale: true,
      observedId: typeof payload[idKey] === "string" ? payload[idKey] : null,
    };
  }
  if (lockMtimeAgeMs(filePath) >= staleMs) {
    return { stale: true, observedId: null };
  }
  return { stale: false, observedId: null };
}

function isStaleCandidate(lockFile, parsed, staleMs) {
  const r = isStaleIdentityHolder(parsed, lockFile, staleMs, "lockId");
  return { stale: r.stale, observedLockId: r.observedId };
}

function isStaleRecoveryOwner(ownerFile, parsed, staleMs) {
  const r = isStaleIdentityHolder(parsed, ownerFile, staleMs, "recoveryLeaseId");
  return { stale: r.stale, observedLeaseId: r.observedId };
}

/**
 * Reclaim empty/orphan recovery directory (no valid live owner.json).
 * Directory presence still blocks mkdir — safe to clear when empty/stale.
 */
function reclaimEmptyOrTombOnlyDir(leaseDir, staleMs) {
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (existsSync(ownerFile)) return false;
  // No owner.json: remove tombs; if dir empty and aged (or staleMs=0), rmdir.
  cleanupRecoveryTombs(leaseDir);
  let remaining;
  try {
    remaining = readdirSync(leaseDir);
  } catch {
    return false;
  }
  if (remaining.length > 0) return false;
  if (staleMs > 0 && lockMtimeAgeMs(leaseDir) < staleMs) return false;
  try {
    rmdirSync(leaseDir);
    return true;
  } catch {
    return false;
  }
}

/**
 * Legacy file-shaped lease from older builds: remove only if stale, using
 * rename-aside of the FILE then immediate identity check. New code never
 * creates file leases; this only clears orphans so writers are not bricked.
 * After rename the path is vacant — that is acceptable ONLY because a live
 * same-namespace holder would not be classified stale (fail-closed). Foreign
 * / live never enter this path.
 */
function reclaimLegacyFileLease(leaseFile, staleMs) {
  // Read as if owner payload were the file body (legacy shape).
  let first;
  try {
    const raw = readFileSync(leaseFile, "utf8").trim();
    if (!raw) {
      first = { ok: false, reason: "empty" };
    } else {
      const parsed = JSON.parse(raw);
      if (
        typeof parsed?.recoveryLeaseId === "string" &&
        parsed.recoveryLeaseId &&
        Number.isInteger(parsed?.pid) &&
        typeof parsed?.hostId === "string" &&
        typeof parsed?.platform === "string"
      ) {
        first = { ok: true, payload: parsed };
      } else {
        first = { ok: false, reason: "malformed" };
      }
    }
  } catch {
    first = { ok: false, reason: "unreadable" };
  }
  const decision = isStaleRecoveryOwner(leaseFile, first, staleMs);
  if (!decision.stale) return false;
  if (beforeRecoveryLeaseOwnershipTransitionHook) {
    beforeRecoveryLeaseOwnershipTransitionHook();
  }
  // Re-validate after any pause.
  if (pathKind(leaseFile) !== "file") return false;
  let again;
  try {
    const raw = readFileSync(leaseFile, "utf8").trim();
    again = raw
      ? { ok: true, payload: JSON.parse(raw) }
      : { ok: false, reason: "empty" };
    if (
      again.ok &&
      (typeof again.payload?.recoveryLeaseId !== "string" ||
        !Number.isInteger(again.payload?.pid))
    ) {
      again = { ok: false, reason: "malformed" };
    }
  } catch {
    again = { ok: false, reason: "unreadable" };
  }
  const second = isStaleRecoveryOwner(leaseFile, again, staleMs);
  if (!second.stale) return false;
  if (
    decision.observedLeaseId != null &&
    second.observedLeaseId !== decision.observedLeaseId
  ) {
    return false;
  }
  try {
    unlinkSync(leaseFile);
    return true;
  } catch {
    return false;
  }
}

/**
 * Directory lease stale reclaim — atomic ownership boundary is rename of
 * owner.json INSIDE the directory (canonical lease dir never vacated until
 * empty rmdir after successful claim of the observed stale id).
 */
export function tryReclaimStaleRecoveryLease(storeFilePath, opts = {}) {
  const leaseDir = opportunityJsonRecoveryLeasePath(storeFilePath);
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS;
  const kind = pathKind(leaseDir);
  if (kind === "absent") return false;
  if (kind === "file") {
    return reclaimLegacyFileLease(leaseDir, staleMs);
  }
  if (kind !== "dir") return false;

  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (!existsSync(ownerFile)) {
    return reclaimEmptyOrTombOnlyDir(leaseDir, staleMs);
  }

  const first = readRecoveryLeasePayload(leaseDir);
  const firstDecision = isStaleRecoveryOwner(ownerFile, first, staleMs);
  if (!firstDecision.stale) return false;

  // Contender barrier: pause BEFORE ownership transition; then MUST re-validate.
  if (beforeRecoveryLeaseOwnershipTransitionHook) {
    beforeRecoveryLeaseOwnershipTransitionHook();
  }

  // Re-validate after pause — live replacement must abort here.
  if (pathKind(leaseDir) !== "dir" || !existsSync(ownerFile)) {
    // Dir gone or owner gone — if empty dir left, try clear; else abort.
    if (pathKind(leaseDir) === "dir") {
      return reclaimEmptyOrTombOnlyDir(leaseDir, 0);
    }
    return false;
  }
  const again = readRecoveryLeasePayload(leaseDir);
  const second = isStaleRecoveryOwner(ownerFile, again, staleMs);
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

  const observedId =
    firstDecision.observedLeaseId || `empty_${randomBytes(4).toString("hex")}`;
  const tomb = path.join(leaseDir, `owner.dead.${observedId}`);

  // Atomic content claim: directory remains → mkdir still fails for others.
  try {
    renameSync(ownerFile, tomb);
  } catch {
    return false;
  }

  const tombPayload = readRecoveryLeasePayload(tomb);
  const tombOk =
    firstDecision.observedLeaseId == null
      ? !tombPayload.ok
      : tombPayload.ok &&
        tombPayload.payload.recoveryLeaseId === firstDecision.observedLeaseId;

  if (!tombOk) {
    // Renamed a live replacement (or unexpected content) — restore; no rmdir.
    try {
      if (!existsSync(ownerFile)) renameSync(tomb, ownerFile);
      else unlinkSync(tomb);
    } catch {
      /* best-effort restore */
    }
    return false;
  }

  try {
    unlinkSync(tomb);
  } catch {
    /* ignore */
  }
  cleanupRecoveryTombs(leaseDir);
  try {
    rmdirSync(leaseDir);
    return true;
  } catch {
    // Not empty / raced — leave dir; do not force.
    return false;
  }
}

function tryMkdirRecoveryLease(leaseDir) {
  try {
    mkdirSync(leaseDir);
    return true;
  } catch (e) {
    if (e && e.code === "EEXIST") return false;
    throw e;
  }
}

function acquireRecoveryLease(storeFilePath, owner = "cc") {
  const leaseDir = opportunityJsonRecoveryLeasePath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });

  const tryOnce = () => {
    if (!tryMkdirRecoveryLease(leaseDir)) return null;
    const recoveryLeaseId = mintRecoveryLeaseId();
    const ownerFile = recoveryLeaseOwnerPath(leaseDir);
    try {
      writeRecoveryOwnerFile(ownerFile, owner, recoveryLeaseId);
      return { recoveryLeaseId, leaseDir, ownerFile, fd: null };
    } catch (e) {
      // Creation succeeded but payload failed — remove only our empty/partial dir.
      try {
        if (existsSync(ownerFile)) unlinkSync(ownerFile);
      } catch {
        /* ignore */
      }
      try {
        rmdirSync(leaseDir);
      } catch {
        /* ignore */
      }
      throw e;
    }
  };

  let acquired = tryOnce();
  if (acquired) return acquired;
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

  enterRecoveryCs();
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
    leaveRecoveryCs();
    releaseOwnedRecoveryLease(lease.leaseDir, lease.recoveryLeaseId, lease.fd);
  }
}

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

export function __acquireRecoveryLeaseForTests(storeFilePath, owner = "cc") {
  return acquireRecoveryLease(storeFilePath, owner);
}

/** Plant a recovery lease directory + owner.json (tests / crash simulation). */
export function __plantRecoveryLeaseForTests(storeFilePath, payload) {
  const leaseDir = opportunityJsonRecoveryLeasePath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  if (pathKind(leaseDir) === "file") {
    unlinkSync(leaseDir);
  }
  if (pathKind(leaseDir) !== "dir") {
    mkdirSync(leaseDir);
  }
  writeFileSync(
    recoveryLeaseOwnerPath(leaseDir),
    `${JSON.stringify(payload)}\n`,
    "utf8",
  );
  return leaseDir;
}
