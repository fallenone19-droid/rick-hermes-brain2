/**
 * Ownership-safe exclusive lock for `.hermes/memory/rick-opportunity.json`.
 * Payload/protocol MUST match `control-center/lib/opportunity-json-lock.js`.
 *
 * ## Recovery lease protocol (Repair 6)
 *
 * Directory lease at `<store>.lock.recovering/`:
 *   mkdir(leaseDir)  — exclusive acquire (ABSENT only)
 *   owner.json       — LIVE_OWNER(id)
 *   owner.dead.<observedId>.<claimId> — UNIQUE tomb per claim attempt
 *
 * LIVE_TOMB(id) is an authoritative ownership representation (directory present
 * → mkdir fails). NEVER restore a live tomb to owner.json (tomb→owner races).
 *
 * Stale reclaim: rename(owner.json → unique tomb); verify identity; on mismatch
 * preserve live/foreign/recent tombs in place (no restore); unlink only claimed
 * dead identity; rmdir when empty.
 *
 * releaseOwnedRecoveryLease: bounded reconciliation loop — tolerates owner↔tomb
 * moves mid-release; never deletes another recoveryLeaseId.
 *
 * TOMB_PATH_REUSE=NO — unique claim suffix; never intentionally rewrite an
 * existing tomb pathname with a different identity.
 *
 * PID liveness only when hostId AND platform match.
 * Async wait yields the event loop (never Atomics.wait on async path).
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
/** Live tomb is ownership evidence; directory blocks acquire. */
export const LIVE_TOMB_IS_AUTHORITATIVE = true;
/** Repair 6: never rename live tomb → owner.json. */
export const LIVE_TOMB_RESTORATION = false;
/** Unique claim suffix; tomb pathnames are never intentionally reused. */
export const TOMB_PATH_REUSE = false;
export const RELEASE_RECONCILE_MAX_ATTEMPTS = 8;

export type OpportunityJsonLockPayload = {
  lockId: string;
  pid: number;
  hostId: string;
  platform: string;
  acquiredAt: string;
  owner: "hermes" | "cc";
};

export type RecoveryLeasePayload = {
  recoveryLeaseId: string;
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

export type AcquiredRecoveryLease = {
  recoveryLeaseId: string;
  leaseDir: string;
  ownerFile: string;
  fd: null;
};

type ReadResult<T> = { ok: true; payload: T } | { ok: false; reason: string };

let afterStaleObserveBeforeLeaseHook: null | (() => void) = null;
let afterLeaseBeforeUnlinkHook: null | (() => void) = null;
let beforeRecoveryLeaseOwnershipTransitionHook: null | (() => void) = null;
/** Fires after second stale revalidation, immediately before rename(owner→tomb). */
let afterSecondRevalidationBeforeRenameHook: null | (() => void) = null;
/** After release verified owner.json==id, before unlink(owner.json). */
let beforeReleaseUnlinkOwnerHook: null | (() => void) = null;
/** After release found own tomb, before unlink(tomb). */
let beforeReleaseUnlinkTombHook: null | ((tombPath: string) => void) = null;
/** Optional test override for tomb path selection (must still pass exists check). */
let selectTombPathHook: null | ((leaseDir: string, observedId: string) => string | null) = null;
/** Last tomb path allocated by a reclaim claim (tests). */
let lastClaimedTombPath: string | null = null;
let recoveryCsCounter: null | Int32Array = null;
let aliveProbeCount = 0;

export function opportunityJsonLockPath(storeFilePath: string): string {
  return `${storeFilePath}.lock`;
}

/** Canonical recovery lease = directory path. */
export function opportunityJsonRecoveryLeasePath(storeFilePath: string): string {
  return `${storeFilePath}.lock.recovering`;
}

export function recoveryLeaseOwnerPath(leaseDir: string): string {
  return path.join(leaseDir, "owner.json");
}

export function currentLockHostId(): string {
  return String(os.hostname() || "unknown-host");
}

export function currentLockPlatform(): string {
  return process.platform;
}

function mintId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
}

function mintLockId(): string {
  return mintId("lk");
}

function mintRecoveryLeaseId(): string {
  return mintId("rl");
}

function mintClaimId(): string {
  return mintId("claim");
}

/**
 * Allocate a unique tomb pathname: owner.dead.<observedId>.<claimId>
 * Never intentionally reuses an existing path (TOMB_PATH_REUSE=NO).
 */
export function allocateUniqueTombPath(
  leaseDir: string,
  observedId: string,
): string {
  if (typeof selectTombPathHook === "function") {
    const forced = selectTombPathHook(leaseDir, observedId);
    if (typeof forced === "string" && forced && !existsSync(forced)) {
      lastClaimedTombPath = forced;
      return forced;
    }
    // Forced path exists or invalid → fall through to fresh unique allocation.
  }
  for (let i = 0; i < 32; i++) {
    const tomb = path.join(
      leaseDir,
      `owner.dead.${observedId}.${mintClaimId()}`,
    );
    if (!existsSync(tomb)) {
      lastClaimedTombPath = tomb;
      return tomb;
    }
  }
  throw new Error("recovery tomb path allocation exhausted");
}

export function __lastClaimedTombPathForTests(): string | null {
  return lastClaimedTombPath;
}

function sleepAsync(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isProcessAlive(pid: number): boolean {
  aliveProbeCount += 1;
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    return err.code === "EPERM";
  }
}

export function __aliveProbeCountForTests(): number {
  return aliveProbeCount;
}

export function __resetAliveProbeCountForTests(): void {
  aliveProbeCount = 0;
}

export function __setRecoveryTestHooksForTests(
  hooks: {
    afterStaleObserveBeforeLease?: () => void;
    afterLeaseBeforeUnlink?: () => void;
    beforeRecoveryLeaseOwnershipTransition?: () => void;
    afterSecondRevalidationBeforeRename?: () => void;
    beforeReleaseUnlinkOwner?: () => void;
    beforeReleaseUnlinkTomb?: (tombPath: string) => void;
    selectTombPath?: (leaseDir: string, observedId: string) => string | null;
  } = {},
): void {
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
  beforeReleaseUnlinkOwnerHook =
    typeof hooks.beforeReleaseUnlinkOwner === "function"
      ? hooks.beforeReleaseUnlinkOwner
      : null;
  beforeReleaseUnlinkTombHook =
    typeof hooks.beforeReleaseUnlinkTomb === "function"
      ? hooks.beforeReleaseUnlinkTomb
      : null;
  selectTombPathHook =
    typeof hooks.selectTombPath === "function" ? hooks.selectTombPath : null;
}

export function __clearRecoveryTestHooksForTests(): void {
  afterStaleObserveBeforeLeaseHook = null;
  afterLeaseBeforeUnlinkHook = null;
  beforeRecoveryLeaseOwnershipTransitionHook = null;
  afterSecondRevalidationBeforeRenameHook = null;
  beforeReleaseUnlinkOwnerHook = null;
  beforeReleaseUnlinkTombHook = null;
  selectTombPathHook = null;
}

/** SharedArrayBuffer Int32: [0]=inCS, [1]=maxCS */
export function __bindRecoveryCriticalSectionCounterForTests(
  sab: SharedArrayBuffer | null,
): void {
  recoveryCsCounter = sab ? new Int32Array(sab) : null;
}

function enterRecoveryCs(): void {
  if (!recoveryCsCounter) return;
  const cur = Atomics.add(recoveryCsCounter, 0, 1) + 1;
  let max = Atomics.load(recoveryCsCounter, 1);
  while (cur > max) {
    const prev = Atomics.compareExchange(recoveryCsCounter, 1, max, cur);
    if (prev === max) break;
    max = Atomics.load(recoveryCsCounter, 1);
  }
}

function leaveRecoveryCs(): void {
  if (!recoveryCsCounter) return;
  Atomics.add(recoveryCsCounter, 0, -1);
}

function samePidNamespace(payload: {
  hostId: string;
  platform: string;
}): boolean {
  return (
    payload.hostId === currentLockHostId() &&
    payload.platform === currentLockPlatform()
  );
}

function pathKind(p: string): "dir" | "file" | "other" | "absent" {
  try {
    const st = statSync(p);
    if (st.isDirectory()) return "dir";
    if (st.isFile()) return "file";
    return "other";
  } catch {
    return "absent";
  }
}

export function readLockPayload(
  lockFile: string,
): ReadResult<OpportunityJsonLockPayload> {
  try {
    const raw = readFileSync(lockFile, "utf8").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const parsed = JSON.parse(raw) as OpportunityJsonLockPayload;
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

export function readRecoveryLeasePayload(
  leaseDirOrOwner: string,
): ReadResult<RecoveryLeasePayload> {
  let ownerFile: string;
  const kind = pathKind(leaseDirOrOwner);
  if (kind === "dir") {
    ownerFile = recoveryLeaseOwnerPath(leaseDirOrOwner);
  } else if (kind === "file") {
    ownerFile = leaseDirOrOwner;
  } else {
    ownerFile = recoveryLeaseOwnerPath(leaseDirOrOwner);
  }
  try {
    if (!existsSync(ownerFile)) return { ok: false, reason: "empty" };
    const raw = readFileSync(ownerFile, "utf8").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const parsed = JSON.parse(raw) as RecoveryLeasePayload;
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

function lockMtimeAgeMs(filePath: string): number {
  try {
    return Date.now() - statSync(filePath).mtimeMs;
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
    platform: currentLockPlatform(),
    acquiredAt: new Date().toISOString(),
    owner: owner || "hermes",
  };
  writeFileSync(fd, `${JSON.stringify(payload)}\n`, "utf8");
  try {
    fsyncSync(fd);
  } catch {
    /* best-effort */
  }
  return payload;
}

function writeRecoveryOwnerFile(
  ownerFile: string,
  owner: "hermes" | "cc",
  recoveryLeaseId: string,
): RecoveryLeasePayload {
  const payload: RecoveryLeasePayload = {
    recoveryLeaseId,
    pid: process.pid,
    hostId: currentLockHostId(),
    platform: currentLockPlatform(),
    acquiredAt: new Date().toISOString(),
    owner: owner || "hermes",
  };
  writeFileSync(ownerFile, `${JSON.stringify(payload)}\n`, "utf8");
  return payload;
}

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
 * Bounded reconciliation loop — tolerates owner↔tomb moves mid-release.
 * LIVE_TOMB(id) and LIVE_OWNER(id) are equally authoritative.
 * Never deletes another holder's identity. Never restores tombs.
 */
export function releaseOwnedRecoveryLease(
  leaseDir: string,
  recoveryLeaseId: string,
  _fd?: number | null,
): boolean {
  if (!recoveryLeaseId) return false;
  const staleMs = OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS;

  for (let attempt = 0; attempt < RELEASE_RECONCILE_MAX_ATTEMPTS; attempt++) {
    const kind = pathKind(leaseDir);
    if (kind === "absent") {
      // Directory gone — our lease is fully released.
      return true;
    }
    if (kind !== "dir") return false;

    const ownerFile = recoveryLeaseOwnerPath(leaseDir);
    let sawOurIdentity = false;

    if (existsSync(ownerFile)) {
      const current = readRecoveryLeasePayload(leaseDir);
      if (current.ok && current.payload.recoveryLeaseId === recoveryLeaseId) {
        sawOurIdentity = true;
        if (beforeReleaseUnlinkOwnerHook) {
          beforeReleaseUnlinkOwnerHook();
        }
        // Re-read after hook — another actor may have moved us to a tomb.
        if (!existsSync(ownerFile)) {
          continue;
        }
        const again = readRecoveryLeasePayload(leaseDir);
        if (
          !again.ok ||
          again.payload.recoveryLeaseId !== recoveryLeaseId
        ) {
          continue;
        }
        try {
          unlinkSync(ownerFile);
        } catch (e) {
          const err = e as NodeJS.ErrnoException;
          if (err.code === "ENOENT") {
            continue;
          }
          return false;
        }
        removeTombsWithRecoveryLeaseId(leaseDir, recoveryLeaseId);
        tryRmdirIfSafe(leaseDir, staleMs);
        return true;
      }
      // owner.json belongs to someone else — do not remove it.
    }

    const ourTomb = findTombPathWithRecoveryLeaseId(leaseDir, recoveryLeaseId);
    if (ourTomb) {
      sawOurIdentity = true;
      if (beforeReleaseUnlinkTombHook) {
        beforeReleaseUnlinkTombHook(ourTomb);
      }
      // Re-locate after hook — reconcile must NOT restore; path may still move.
      const tombAgain = findTombPathWithRecoveryLeaseId(
        leaseDir,
        recoveryLeaseId,
      );
      if (!tombAgain) {
        // Our tomb disappeared — either released by another path or moved.
        if (existsSync(ownerFile)) {
          const cur = readRecoveryLeasePayload(leaseDir);
          if (cur.ok && cur.payload.recoveryLeaseId === recoveryLeaseId) {
            continue; // now in owner.json (should not happen under R6, but retry)
          }
        }
        if (pathKind(leaseDir) === "absent") return true;
        continue;
      }
      // Re-verify identity at exact path before unlink (unique path → no overwrite).
      const parsed = readRecoveryLeasePayload(tombAgain);
      if (
        !parsed.ok ||
        parsed.payload.recoveryLeaseId !== recoveryLeaseId
      ) {
        continue;
      }
      try {
        unlinkSync(tombAgain);
      } catch (e) {
        const err = e as NodeJS.ErrnoException;
        if (err.code === "ENOENT") {
          continue;
        }
        return false;
      }
      removeTombsWithRecoveryLeaseId(leaseDir, recoveryLeaseId);
      tryRmdirIfSafe(leaseDir, staleMs);
      return true;
    }

    if (sawOurIdentity) {
      continue;
    }
    // No evidence of our id — already released or never ours.
    return false;
  }
  return false;
}

/** Tomb classification labels. */
export const TOMB_CLASS = Object.freeze({
  LIVE_SAME_NAMESPACE_OWNER: "LIVE_SAME_NAMESPACE_OWNER",
  DEAD_SAME_NAMESPACE_OWNER: "DEAD_SAME_NAMESPACE_OWNER",
  FOREIGN_NAMESPACE_OWNER: "FOREIGN_NAMESPACE_OWNER",
  MALFORMED_RECENT: "MALFORMED_RECENT",
  MALFORMED_STALE: "MALFORMED_STALE",
});

export type TombClass = (typeof TOMB_CLASS)[keyof typeof TOMB_CLASS];

export function classifyRecoveryTomb(
  tombPath: string,
  staleMs: number = OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS,
): { class: TombClass; payload: RecoveryLeasePayload | null } {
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

export function listTombPaths(leaseDir: string): string[] {
  try {
    return readdirSync(leaseDir)
      .filter((name) => name.startsWith("owner.dead."))
      .map((name) => path.join(leaseDir, name));
  } catch {
    return [];
  }
}

export function findTombPathWithRecoveryLeaseId(
  leaseDir: string,
  recoveryLeaseId: string,
): string | null {
  for (const tomb of listTombPaths(leaseDir)) {
    const parsed = readRecoveryLeasePayload(tomb);
    if (parsed.ok && parsed.payload.recoveryLeaseId === recoveryLeaseId) {
      return tomb;
    }
  }
  return null;
}

/**
 * Remove tombs whose payload recoveryLeaseId matches.
 * Unique tomb paths are never reused; re-verify before each unlink.
 * Returns true if any removed. ENOENT → re-scan (do not assume success).
 */
export function removeTombsWithRecoveryLeaseId(
  leaseDir: string,
  recoveryLeaseId: string,
): boolean {
  let removed = false;
  for (const tomb of listTombPaths(leaseDir)) {
    const parsed = readRecoveryLeasePayload(tomb);
    if (parsed.ok && parsed.payload.recoveryLeaseId === recoveryLeaseId) {
      try {
        unlinkSync(tomb);
        removed = true;
      } catch (e) {
        const err = e as NodeJS.ErrnoException;
        if (err.code !== "ENOENT") {
          /* leave; caller may retry */
        }
      }
    }
  }
  return removed;
}

/**
 * Identity-aware tomb reconciliation (Repair 6).
 * NEVER blindly deletes owner.dead.*.
 * LIVE_SAME_NAMESPACE_OWNER: PRESERVE in place; blocked=true; NEVER restore.
 * FOREIGN / MALFORMED_RECENT: preserve; blocked=true.
 * DEAD / MALFORMED_STALE: reclaim only when reclaimDead=true.
 * restoredLiveId is deprecated/always null — correctness does not restore.
 */
export function reconcileRecoveryTombs(
  leaseDir: string,
  opts: { staleMs?: number; reclaimDead?: boolean } = {},
): { restoredLiveId: string | null; blocked: boolean } {
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS;
  const reclaimDead = opts.reclaimDead === true;
  let blocked = false;

  for (const tomb of listTombPaths(leaseDir)) {
    const { class: cls } = classifyRecoveryTomb(tomb, staleMs);

    if (cls === TOMB_CLASS.LIVE_SAME_NAMESPACE_OWNER) {
      // LIVE_TOMB is authoritative — preserve; directory blocks acquire.
      blocked = true;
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
      } catch (e) {
        const err = e as NodeJS.ErrnoException;
        if (err.code !== "ENOENT") {
          blocked = true;
        }
        // ENOENT: disappeared — re-read next iteration / next call; not success-assumed alone
      }
      continue;
    }

    if (
      cls === TOMB_CLASS.DEAD_SAME_NAMESPACE_OWNER ||
      cls === TOMB_CLASS.MALFORMED_STALE
    ) {
      blocked = true;
    }
  }

  return { restoredLiveId: null, blocked };
}

/**
 * rmdir only when no owner.json and no blocking tombs remain after
 * identity-aware reconciliation (live tombs preserved → abort; dead cleared).
 */
export function tryRmdirIfSafe(leaseDir: string, staleMs: number): boolean {
  if (pathKind(leaseDir) !== "dir") return false;
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (existsSync(ownerFile)) return false;

  const { blocked } = reconcileRecoveryTombs(leaseDir, {
    staleMs,
    reclaimDead: true,
  });
  if (existsSync(ownerFile)) return false;
  if (blocked) return false;

  let remaining: string[];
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

function isStaleIdentityHolder(
  parsed: ReadResult<{ hostId: string; platform: string; pid: number } & Record<string, unknown>>,
  filePath: string,
  staleMs: number,
  idKey: "lockId" | "recoveryLeaseId",
): { stale: boolean; observedId: string | null } {
  if (parsed.ok) {
    const payload = parsed.payload;
    if (!samePidNamespace(payload)) {
      return {
        stale: false,
        observedId:
          typeof payload[idKey] === "string" ? (payload[idKey] as string) : null,
      };
    }
    if (isProcessAlive(payload.pid)) {
      return {
        stale: false,
        observedId:
          typeof payload[idKey] === "string" ? (payload[idKey] as string) : null,
      };
    }
    return {
      stale: true,
      observedId: typeof payload[idKey] === "string" ? (payload[idKey] as string) : null,
    };
  }
  if (lockMtimeAgeMs(filePath) >= staleMs) {
    return { stale: true, observedId: null };
  }
  return { stale: false, observedId: null };
}

function isStaleCandidate(
  lockFile: string,
  parsed: ReturnType<typeof readLockPayload>,
  staleMs: number,
): { stale: boolean; observedLockId: string | null } {
  const r = isStaleIdentityHolder(parsed, lockFile, staleMs, "lockId");
  return { stale: r.stale, observedLockId: r.observedId };
}

function isStaleRecoveryOwner(
  ownerFile: string,
  parsed: ReturnType<typeof readRecoveryLeasePayload>,
  staleMs: number,
): { stale: boolean; observedLeaseId: string | null } {
  const r = isStaleIdentityHolder(parsed, ownerFile, staleMs, "recoveryLeaseId");
  return { stale: r.stale, observedLeaseId: r.observedId };
}

/**
 * Reclaim directory with no owner.json: identity-aware tomb handling.
 * LIVE tombs are PRESERVED in place (authoritative; never restored).
 * Only empty dirs (after dead/stale tomb cleanup) may be removed.
 */
function reclaimEmptyOrTombOnlyDir(
  leaseDir: string,
  emptyDirStaleMs: number,
): boolean {
  const ownerFile = recoveryLeaseOwnerPath(leaseDir);
  if (existsSync(ownerFile)) return false;

  const { blocked } = reconcileRecoveryTombs(leaseDir, {
    staleMs: OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS,
    reclaimDead: true,
  });
  // Live/foreign/recent tombs remain — directory must stay; acquisition blocked.
  if (blocked || existsSync(ownerFile)) return false;

  let remaining: string[];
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
function reclaimLegacyFileLease(leaseFile: string, staleMs: number): boolean {
  // Read as if owner payload were the file body (legacy shape).
  let first: ReadResult<RecoveryLeasePayload>;
  try {
    const raw = readFileSync(leaseFile, "utf8").trim();
    if (!raw) {
      first = { ok: false, reason: "empty" };
    } else {
      const parsed = JSON.parse(raw) as RecoveryLeasePayload;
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
  let again: ReadResult<RecoveryLeasePayload>;
  try {
    const raw = readFileSync(leaseFile, "utf8").trim();
    again = raw
      ? { ok: true, payload: JSON.parse(raw) as RecoveryLeasePayload }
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
export function tryReclaimStaleRecoveryLease(
  storeFilePath: string,
  opts: { staleMs?: number } = {},
): boolean {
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

  // Re-check owner still present after post-revalidation pause.
  if (pathKind(leaseDir) !== "dir" || !existsSync(ownerFile)) {
    if (pathKind(leaseDir) === "dir") {
      return reclaimEmptyOrTombOnlyDir(leaseDir, 0);
    }
    return false;
  }

  const observedId =
    firstDecision.observedLeaseId || `empty_${randomBytes(4).toString("hex")}`;
  let tomb: string;
  try {
    tomb = allocateUniqueTombPath(leaseDir, observedId);
  } catch {
    return false;
  }

  // Atomic content claim into UNIQUE tomb; directory remains → mkdir still fails.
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
    // Renamed unexpected content (often live replacement L).
    // Repair 6: DO NOT restore to owner.json — LIVE_TOMB is authoritative.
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
    // LIVE / FOREIGN / MALFORMED_RECENT: preserve unique tomb in place.
    return false;
  }

  // Successful claim of observed stale id — remove THIS dead tomb only.
  try {
    unlinkSync(tomb);
  } catch {
    /* ignore */
  }
  // Identity-aware: clear only dead tombs; preserve live ones (no restore).
  const { blocked } = reconcileRecoveryTombs(leaseDir, {
    staleMs,
    reclaimDead: true,
  });
  if (blocked || existsSync(ownerFile)) {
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

function tryMkdirRecoveryLease(leaseDir: string): boolean {
  try {
    mkdirSync(leaseDir);
    return true;
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "EEXIST") return false;
    throw e;
  }
}

function acquireRecoveryLease(
  storeFilePath: string,
  owner: "hermes" | "cc" = "hermes",
): AcquiredRecoveryLease | null {
  const leaseDir = opportunityJsonRecoveryLeasePath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });

  const tryOnce = (): AcquiredRecoveryLease | null => {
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

export function tryRecoverStaleOpportunityJsonLock(
  lockFile: string,
  opts: {
    staleMs?: number;
    storeFilePath?: string;
    owner?: "hermes" | "cc";
  } = {},
): boolean {
  if (!existsSync(lockFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_LOCK_STALE_MS;
  const storeFilePath =
    opts.storeFilePath ||
    (lockFile.endsWith(".lock") ? lockFile.slice(0, -".lock".length) : lockFile);
  const owner = opts.owner ?? "hermes";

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
    if (err.code === "EEXIST") return null;
    cleanupFailedAcquisition(lockFile, lockId, fd);
    throw e;
  }
}

function sleepSyncMs(ms: number): void {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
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
      owner,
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
  const owner = opts.owner ?? "hermes";
  const started = Date.now();
  let acquired: AcquiredLock | null = null;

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

export function __acquireRecoveryLeaseForTests(
  storeFilePath: string,
  owner: "hermes" | "cc" = "hermes",
): AcquiredRecoveryLease | null {
  return acquireRecoveryLease(storeFilePath, owner);
}

/** Plant a recovery lease directory + owner.json (tests / crash simulation). */
export function __plantRecoveryLeaseForTests(
  storeFilePath: string,
  payload: RecoveryLeasePayload,
): string {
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

/** Plant owner into a UNIQUE tomb path owner.dead.<suffix>.<claimId> (tests). */
export function __plantRecoveryTombForTests(
  storeFilePath: string,
  tombSuffix: string,
  payload: RecoveryLeasePayload,
  { removeOwnerJson = true }: { removeOwnerJson?: boolean } = {},
): string {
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
  const tomb = allocateUniqueTombPath(leaseDir, tombSuffix);
  writeFileSync(tomb, `${JSON.stringify(payload)}\n`, "utf8");
  return tomb;
}

export function __listRecoveryTombPathsForTests(storeFilePath: string): string[] {
  return listTombPaths(opportunityJsonRecoveryLeasePath(storeFilePath));
}

export function __reconcileRecoveryTombsForTests(
  storeFilePath: string,
  opts: { staleMs?: number; reclaimDead?: boolean } = {},
): { restoredLiveId: string | null; blocked: boolean } {
  return reconcileRecoveryTombs(
    opportunityJsonRecoveryLeasePath(storeFilePath),
    opts,
  );
}

export function __reclaimEmptyOrTombOnlyDirForTests(
  storeFilePath: string,
  emptyDirStaleMs = 0,
): boolean {
  return reclaimEmptyOrTombOnlyDir(
    opportunityJsonRecoveryLeasePath(storeFilePath),
    emptyDirStaleMs,
  );
}

export function __allocateUniqueTombPathForTests(
  storeFilePath: string,
  observedId: string,
): string {
  return allocateUniqueTombPath(
    opportunityJsonRecoveryLeasePath(storeFilePath),
    observedId,
  );
}
