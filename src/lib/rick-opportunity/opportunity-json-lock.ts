/**
 * Ownership-safe exclusive lock for `.hermes/memory/rick-opportunity.json`.
 *
 * Protocol (CC + Hermes MUST match):
 * - Primary payload: { lockId, pid, hostId, platform, acquiredAt, owner }
 * - Holder releases ONLY if pathname still contains its lockId
 * - Stale recovery uses `.lock.recovering` lease with identity payload
 *   { recoveryLeaseId, pid, hostId, platform, acquiredAt, owner }
 * - Recovery lease reclaim is bounded (rename-aside + identity verify) —
 *   no `.recovering.recovering` hierarchy
 * - PID-dead recovery only when hostId AND platform match (same PID namespace).
 *   Foreign host/platform: fail closed — never process.kill foreign PID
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
  renameSync,
} from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import os from "node:os";

export const OPPORTUNITY_JSON_LOCK_STALE_MS = 30_000;
export const OPPORTUNITY_JSON_LOCK_WAIT_MS = 20;
export const OPPORTUNITY_JSON_LOCK_TIMEOUT_MS = 8_000;
export const OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS = 30_000;

/** Same host + platform required for PID-liveness (WSL vs Windows ≠ same namespace). */
export const LOCK_PID_NAMESPACE_STATUS = "SAME_HOST_AND_PLATFORM_REQUIRED";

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
  fd: number;
  recoveryLeaseId: string;
  leaseFile: string;
};

type ReadResult<T> = { ok: true; payload: T } | { ok: false; reason: string };

let afterStaleObserveBeforeLeaseHook: null | (() => void) = null;
let afterLeaseBeforeUnlinkHook: null | (() => void) = null;
let aliveProbeCount = 0;

export function opportunityJsonLockPath(storeFilePath: string): string {
  return `${storeFilePath}.lock`;
}

export function opportunityJsonRecoveryLeasePath(storeFilePath: string): string {
  return `${storeFilePath}.lock.recovering`;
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
}

export function __clearRecoveryTestHooksForTests(): void {
  afterStaleObserveBeforeLeaseHook = null;
  afterLeaseBeforeUnlinkHook = null;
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
  leaseFile: string,
): ReadResult<RecoveryLeasePayload> {
  try {
    const raw = readFileSync(leaseFile, "utf8").trim();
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
    platform: currentLockPlatform(),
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

function writeRecoveryLeasePayloadToFd(
  fd: number,
  owner: "hermes" | "cc",
  recoveryLeaseId: string,
): RecoveryLeasePayload {
  const payload: RecoveryLeasePayload = {
    recoveryLeaseId,
    pid: process.pid,
    hostId: currentLockHostId(),
    platform: currentLockPlatform(),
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

export function releaseOwnedRecoveryLease(
  leaseFile: string,
  recoveryLeaseId: string,
  fd?: number | null,
): boolean {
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

function isStaleIdentityHolder(
  parsed: ReadResult<{ hostId: string; platform: string; pid: number } & Record<string, unknown>>,
  filePath: string,
  staleMs: number,
  idKey: "lockId" | "recoveryLeaseId",
): { stale: boolean; observedId: string | null } {
  if (parsed.ok) {
    const { payload } = parsed;
    if (!samePidNamespace(payload)) {
      return {
        stale: false,
        observedId: typeof payload[idKey] === "string" ? (payload[idKey] as string) : null,
      };
    }
    if (isProcessAlive(payload.pid)) {
      return {
        stale: false,
        observedId: typeof payload[idKey] === "string" ? (payload[idKey] as string) : null,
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

function isStaleRecoveryLease(
  leaseFile: string,
  parsed: ReturnType<typeof readRecoveryLeasePayload>,
  staleMs: number,
): { stale: boolean; observedLeaseId: string | null } {
  const r = isStaleIdentityHolder(parsed, leaseFile, staleMs, "recoveryLeaseId");
  return { stale: r.stale, observedLeaseId: r.observedId };
}

/**
 * Bounded reclaim of an orphan recovery lease via rename-aside + identity verify.
 */
export function tryReclaimStaleRecoveryLease(
  storeFilePath: string,
  opts: { staleMs?: number } = {},
): boolean {
  const leaseFile = opportunityJsonRecoveryLeasePath(storeFilePath);
  if (!existsSync(leaseFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS;

  const first = readRecoveryLeasePayload(leaseFile);
  const firstDecision = isStaleRecoveryLease(leaseFile, first, staleMs);
  if (!firstDecision.stale) return false;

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

function acquireRecoveryLease(
  storeFilePath: string,
  owner: "hermes" | "cc" = "hermes",
): AcquiredRecoveryLease | null {
  const leaseFile = opportunityJsonRecoveryLeasePath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });

  const tryOnce = (): AcquiredRecoveryLease | null => {
    let fd: number | undefined;
    let recoveryLeaseId: string | undefined;
    try {
      fd = openSync(leaseFile, "wx");
      recoveryLeaseId = mintRecoveryLeaseId();
      writeRecoveryLeasePayloadToFd(fd, owner, recoveryLeaseId);
      return { fd, recoveryLeaseId, leaseFile };
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code === "EEXIST") return null;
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
  if (tryReclaimStaleRecoveryLease(storeFilePath)) {
    acquired = tryOnce();
    if (acquired) return acquired;
  }
  return null;
}

export function tryRecoverStaleOpportunityJsonLock(
  lockFile: string,
  opts: { staleMs?: number; storeFilePath?: string; owner?: "hermes" | "cc" } = {},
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
  const owner = opts.owner ?? "cc";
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
    const sab = new SharedArrayBuffer(4);
    Atomics.wait(new Int32Array(sab), 0, 0, OPPORTUNITY_JSON_LOCK_WAIT_MS);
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
