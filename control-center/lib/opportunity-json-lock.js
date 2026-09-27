/**
 * Exclusive lock for `.hermes/memory/rick-opportunity.json` (Control Center sync path).
 * Payload format matches Hermes `opportunity-json-lock.ts` so both agree on the same .lock file.
 *
 * Stale recovery is conservative: reclaim only when owner PID is proven dead, or when
 * the payload is empty/malformed AND mtime is older than STALE_LOCK_MS. Never steal a live lock.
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

export function opportunityJsonLockPath(storeFilePath) {
  return `${storeFilePath}.lock`;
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

function readLockPayload(lockFile) {
  try {
    const raw = readFileSync(lockFile, "utf8").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const parsed = JSON.parse(raw);
    if (!Number.isInteger(parsed?.pid) || typeof parsed?.acquiredAt !== "string") {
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

export function tryRecoverStaleOpportunityJsonLock(
  lockFile,
  opts = {},
) {
  if (!existsSync(lockFile)) return false;
  const staleMs = opts.staleMs ?? OPPORTUNITY_JSON_LOCK_STALE_MS;
  const age = lockMtimeAgeMs(lockFile);
  const parsed = readLockPayload(lockFile);

  if (parsed.ok) {
    if (isProcessAlive(parsed.payload.pid)) return false;
    try {
      unlinkSync(lockFile);
      return true;
    } catch {
      return false;
    }
  }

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

function writeLockPayload(fd, owner) {
  const payload = {
    pid: process.pid,
    acquiredAt: new Date().toISOString(),
    owner: owner || "cc",
  };
  writeFileSync(fd, `${JSON.stringify(payload)}\n`, "utf8");
  try {
    fsyncSync(fd);
  } catch {
    /* best-effort */
  }
}

function sleepSyncMs(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

/**
 * Sync exclusive lock. CC critical sections must not await while holding the lock.
 */
export function withOpportunityJsonLockSync(storeFilePath, fn, opts = {}) {
  const lockFile = opportunityJsonLockPath(storeFilePath);
  mkdirSync(path.dirname(storeFilePath), { recursive: true });
  const timeoutMs = opts.timeoutMs ?? OPPORTUNITY_JSON_LOCK_TIMEOUT_MS;
  const owner = opts.owner ?? "cc";
  const started = Date.now();
  let fd;

  for (;;) {
    try {
      fd = openSync(lockFile, "wx");
      writeLockPayload(fd, owner);
      break;
    } catch (e) {
      if (!e || e.code !== "EEXIST") throw e;
      tryRecoverStaleOpportunityJsonLock(lockFile);
      if (Date.now() - started > timeoutMs) {
        throw new Error("opportunity store lock timeout");
      }
      sleepSyncMs(OPPORTUNITY_JSON_LOCK_WAIT_MS);
    }
  }

  try {
    return fn();
  } finally {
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
