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
/** Fires after second stale revalidation, immediately before rename(owner→tomb). */
/** @type {null | (() => void)} */
let afterSecondRevalidationBeforeRenameHook = null;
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
  afterSecondRevalidationBeforeRenameHook =
    typeof hooks.afterSecondRevalidationBeforeRename === "function"
      ? hooks.afterSecondRevalidationBeforeRename
      : null;
}

export function __clearRecoveryTestHooksForTests() {
  afterStaleObserveBeforeLeaseHook = null;
  afterLeaseBeforeUnlinkHook = null;
  beforeRecoveryLeaseOwnershipTransitionHook = null;
  afterSecondRevalidationBeforeRenameHook = null;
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
 * Release recovery lease for OUR recoveryLeaseId only.
 * Handles:
 * - normal owner.json == id
 * - temporary tomb containing our id (live holder tombed by racing reclaim)
 * Never deletes another holder's identity. Never blindly wipes tombs.
 */
export function releaseOwnedRecoveryLease(leaseDir, recoveryLeaseId, _fd) {
  if (!recoveryLeaseId || pathKind(leaseDir) !== "dir") return false;
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  const staleMs = OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS;

  // Path 1: owner.json holds our id.
  if (existsSync(ownerFile)) {
    const current = readRecoveryLeasePayload(leaseDir);
    if (current.ok && current.payload.recoveryLeaseId === recoveryLeaseId) {
      try {
        unlinkSync(ownerFile);
      } catch {
        return false;
      }
      removeTombsWithRecoveryLeaseId(leaseDir, recoveryLeaseId);
      tryRmdirIfSafe(leaseDir, staleMs);
      return true;
    }
    // owner.json belongs to someone else — do not touch it.
    // Our id might still be in a tomb from a double-write race; remove only our tomb.
    const removedOurTomb = removeTombsWithRecoveryLeaseId(
      leaseDir,
      recoveryLeaseId,
    );
    return removedOurTomb;
  }

  // Path 2: owner.json absent — our record may be in a transitional tomb.
  const ourTomb = findTombPathWithRecoveryLeaseId(leaseDir, recoveryLeaseId);
  if (ourTomb) {
    try {
      unlinkSync(ourTomb);
    } catch {
      return false;
    }
    removeTombsWithRecoveryLeaseId(leaseDir, recoveryLeaseId);
    tryRmdirIfSafe(leaseDir, staleMs);
    return true;
  }

  // Path 3: nothing of ours remains (already cleaned / never ours).
  return false;
}

/** Tomb classification labels (Repair 5). */
export const TOMB_CLASS = Object.freeze({
  LIVE_SAME_NAMESPACE_OWNER: "LIVE_SAME_NAMESPACE_OWNER",
  DEAD_SAME_NAMESPACE_OWNER: "DEAD_SAME_NAMESPACE_OWNER",
  FOREIGN_NAMESPACE_OWNER: "FOREIGN_NAMESPACE_OWNER",
  MALFORMED_RECENT: "MALFORMED_RECENT",
  MALFORMED_STALE: "MALFORMED_STALE",
});

export function classifyRecoveryTomb(tombPath, staleMs = OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS) {
  const parsed = readRecoveryLeasePayload(tombPath);
  if (parsed.ok) {
    if (!samePidNamespace(parsed.payload)) {
      return {
        class: TOMB_CLASS.FOREIGN_NAMESPACE_OWNER,
        payload: parsed.payload,
      };
    }
    if (isProcessAlive(parsed.payload.pid)) {
      return {
        class: TOMB_CLASS.LIVE_SAME_NAMESPACE_OWNER,
        payload: parsed.payload,
      };
    }
    return {
      class: TOMB_CLASS.DEAD_SAME_NAMESPACE_OWNER,
      payload: parsed.payload,
    };
  }
  if (lockMtimeAgeMs(tombPath) >= staleMs) {
    return { class: TOMB_CLASS.MALFORMED_STALE, payload: null };
  }
  return { class: TOMB_CLASS.MALFORMED_RECENT, payload: null };
}

function listTombPaths(leaseDir) {
  try {
    return readdirSync(leaseDir)
      .filter((name) => name.startsWith("owner.dead."))
      .map((name) => path.join(leaseDir, name));
  } catch {
    return [];
  }
}

function findTombPathWithRecoveryLeaseId(leaseDir, recoveryLeaseId) {
  for (const tomb of listTombPaths(leaseDir)) {
    const parsed = readRecoveryLeasePayload(tomb);
    if (parsed.ok && parsed.payload.recoveryLeaseId === recoveryLeaseId) {
      return tomb;
    }
  }
  return null;
}

/** Remove tombs whose payload recoveryLeaseId matches. Returns true if any removed. */
function removeTombsWithRecoveryLeaseId(leaseDir, recoveryLeaseId) {
  let removed = false;
  for (const tomb of listTombPaths(leaseDir)) {
    const parsed = readRecoveryLeasePayload(tomb);
    if (parsed.ok && parsed.payload.recoveryLeaseId === recoveryLeaseId) {
      try {
        unlinkSync(tomb);
        removed = true;
      } catch {
        /* ignore */
      }
    }
  }
  return removed;
}

/**
 * Identity-aware tomb reconciliation.
 * NEVER blindly deletes owner.dead.*.
 * LIVE/FOREIGN/MALFORMED_RECENT: preserve (restore live if owner.json absent).
 * DEAD/MALFORMED_STALE: may delete when reclaimDead=true.
 */
function reconcileRecoveryTombs(leaseDir, opts = {}) {
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS;
  const reclaimDead = opts.reclaimDead === true;
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  let restoredLiveId = null;
  let blocked = false;

  for (const tomb of listTombPaths(leaseDir)) {
    const { class: cls, payload } = classifyRecoveryTomb(tomb, staleMs);

    if (cls === TOMB_CLASS.LIVE_SAME_NAMESPACE_OWNER) {
      const liveId = payload.recoveryLeaseId;
      if (!existsSync(ownerFile)) {
        try {
          renameSync(tomb, ownerFile);
          restoredLiveId = liveId;
        } catch {
          blocked = true;
        }
      } else {
        const cur = readRecoveryLeasePayload(leaseDir);
        if (cur.ok && cur.payload.recoveryLeaseId === liveId) {
          // Duplicate tomb of current live owner — safe to drop.
          try {
            unlinkSync(tomb);
          } catch {
            /* ignore */
          }
        } else {
          // Different live id in owner.json — preserve tomb; fail closed.
          blocked = true;
        }
      }
      continue;
    }

    if (
      cls === TOMB_CLASS.FOREIGN_NAMESPACE_OWNER ||
      cls === TOMB_CLASS.MALFORMED_RECENT
    ) {
      blocked = true;
      continue;
    }

    if (
      reclaimDead &&
      (cls === TOMB_CLASS.DEAD_SAME_NAMESPACE_OWNER ||
        cls === TOMB_CLASS.MALFORMED_STALE)
    ) {
      try {
        unlinkSync(tomb);
      } catch {
        blocked = true;
      }
      continue;
    }

    // Dead/malformed_stale without reclaim permission — leave in place.
    if (
      cls === TOMB_CLASS.DEAD_SAME_NAMESPACE_OWNER ||
      cls === TOMB_CLASS.MALFORMED_STALE
    ) {
      blocked = true;
    }
  }

  return { restoredLiveId, blocked };
}

/**
 * rmdir only when no owner.json and no blocking tombs remain after
 * identity-aware reconciliation (live restored → abort; dead cleared).
 */
function tryRmdirIfSafe(leaseDir, staleMs) {
  if (pathKind(leaseDir) !== "dir") return false;
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (existsSync(ownerFile)) return false;

  const { restoredLiveId, blocked } = reconcileRecoveryTombs(leaseDir, {
    staleMs,
    reclaimDead: true,
  });
  if (restoredLiveId) return false;
  if (existsSync(ownerFile)) return false;
  if (blocked) return false;

  let remaining;
  try {
    remaining = readdirSync(leaseDir);
  } catch {
    return false;
  }
  if (remaining.length > 0) return false;
  try {
    rmdirSync(leaseDir);
    return true;
  } catch {
    return false;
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
 * Reclaim directory with no owner.json: identity-aware tomb handling.
 * LIVE tombs are restored (not deleted). Only then may empty dir be removed.
 * Tomb classification always uses OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS
 * (emptyDirStaleMs only gates empty-directory age for rmdir).
 */
function reclaimEmptyOrTombOnlyDir(leaseDir, emptyDirStaleMs) {
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (existsSync(ownerFile)) return false;

  const { restoredLiveId } = reconcileRecoveryTombs(leaseDir, {
    staleMs: OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS,
    reclaimDead: true,
  });
  // Restored a live owner — directory must stay; acquisition blocked.
  if (restoredLiveId || existsSync(ownerFile)) return false;

  let remaining;
  try {
    remaining = readdirSync(leaseDir);
  } catch {
    return false;
  }
  if (remaining.length > 0) return false;
  if (emptyDirStaleMs > 0 && lockMtimeAgeMs(leaseDir) < emptyDirStaleMs) {
    return false;
  }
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

  // Post-revalidation barrier: AFTER second validation, IMMEDIATELY before rename.
  if (afterSecondRevalidationBeforeRenameHook) {
    afterSecondRevalidationBeforeRenameHook();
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
    // Renamed unexpected content (often a live replacement L).
    // Prefer restore when owner.json absent; NEVER delete a live/foreign tomb.
    if (!existsSync(ownerFile)) {
      try {
        renameSync(tomb, ownerFile);
      } catch {
        /* leave tomb — identity-aware reconcile will preserve/restore */
      }
    } else {
      const cls = classifyRecoveryTomb(tomb, staleMs).class;
      if (
        cls === TOMB_CLASS.DEAD_SAME_NAMESPACE_OWNER ||
        cls === TOMB_CLASS.MALFORMED_STALE
      ) {
        try {
          unlinkSync(tomb);
        } catch {
          /* ignore */
        }
      }
      // LIVE / FOREIGN / MALFORMED_RECENT: preserve tomb.
    }
    return false;
  }

  // Successful claim of observed stale id — remove THIS dead tomb only.
  try {
    unlinkSync(tomb);
  } catch {
    /* ignore */
  }
  // Identity-aware: clear only other dead tombs; restore/preserve live ones.
  const { restoredLiveId } = reconcileRecoveryTombs(leaseDir, {
    staleMs,
    reclaimDead: true,
  });
  if (restoredLiveId || existsSync(ownerFile)) {
    // A live owner appeared/restored — do not rmdir.
    return false;
  }
  try {
    const remaining = readdirSync(leaseDir);
    if (remaining.length > 0) return false;
    rmdirSync(leaseDir);
    return true;
  } catch {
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

/** Plant/move owner into a named tomb (tests). */
export function __plantRecoveryTombForTests(
  storeFilePath,
  tombSuffix,
  payload,
  { removeOwnerJson = true } = {},
) {
  const leaseDir = opportunityJsonRecoveryLeasePath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  if (pathKind(leaseDir) !== "dir") {
    if (pathKind(leaseDir) === "file") unlinkSync(leaseDir);
    mkdirSync(leaseDir);
  }
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (removeOwnerJson && existsSync(ownerFile)) {
    unlinkSync(ownerFile);
  }
  const tomb = path.join(leaseDir, `owner.dead.${tombSuffix}`);
  writeFileSync(tomb, `${JSON.stringify(payload)}\n`, "utf8");
  return tomb;
}

export function __listRecoveryTombPathsForTests(storeFilePath) {
  return listTombPaths(opportunityJsonRecoveryLeasePath(storeFilePath));
}

export function __reconcileRecoveryTombsForTests(storeFilePath, opts = {}) {
  return reconcileRecoveryTombs(
    opportunityJsonRecoveryLeasePath(storeFilePath),
    opts,
  );
}

export function __reclaimEmptyOrTombOnlyDirForTests(storeFilePath, emptyDirStaleMs = 0) {
  return reclaimEmptyOrTombOnlyDir(
    opportunityJsonRecoveryLeasePath(storeFilePath),
    emptyDirStaleMs,
  );
}
