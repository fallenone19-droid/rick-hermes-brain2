/**
 * Night Shift worker lease / ownership.
 * Single canonical mutation owner per task. No authority expansion.
 */
import { createHash, randomBytes } from "node:crypto";
import type {
  LeaseState,
  NightShiftPhase,
  NightShiftWorkerLease,
} from "./task-types";

export const DEFAULT_LEASE_MS = 30 * 60 * 1000;

export function makeWorkerId(seed?: string): string {
  const s = seed || randomBytes(8).toString("hex");
  return `nsw_${createHash("sha256").update(s).digest("hex").slice(0, 12)}`;
}

export function acquireTaskLease(opts: {
  taskId: string;
  ownerWorkerId: string;
  phase: NightShiftPhase;
  branch?: string | null;
  pr?: number | null;
  nowMs?: number;
  leaseMs?: number;
  existing?: NightShiftWorkerLease | null;
}): {
  ok: boolean;
  lease: NightShiftWorkerLease | null;
  reason: string;
} {
  const now = opts.nowMs ?? Date.now();
  const leaseMs = opts.leaseMs ?? DEFAULT_LEASE_MS;
  const existing = opts.existing;

  if (existing && existing.leaseState === "ACTIVE") {
    const exp = Date.parse(existing.expiresAt);
    if (exp > now && existing.ownerWorkerId !== opts.ownerWorkerId) {
      return {
        ok: false,
        lease: existing,
        reason: "lease_held_by_other_worker",
      };
    }
    if (exp > now && existing.ownerWorkerId === opts.ownerWorkerId) {
      const renewed: NightShiftWorkerLease = {
        ...existing,
        lastProgressEvent: new Date(now).toISOString(),
        heartbeatAt: new Date(now).toISOString(),
        expiresAt: new Date(now + leaseMs).toISOString(),
        currentPhase: opts.phase,
        currentBranch: opts.branch ?? existing.currentBranch,
        currentPr: opts.pr ?? existing.currentPr,
      };
      return { ok: true, lease: renewed, reason: "same_owner_reentrant" };
    }
  }

  const lease: NightShiftWorkerLease = {
    taskId: opts.taskId,
    ownerWorkerId: opts.ownerWorkerId,
    leaseState: "ACTIVE",
    startedAt: new Date(now).toISOString(),
    lastProgressEvent: new Date(now).toISOString(),
    heartbeatAt: new Date(now).toISOString(),
    expiresAt: new Date(now + leaseMs).toISOString(),
    currentBranch: opts.branch ?? null,
    currentPr: opts.pr ?? null,
    currentPhase: opts.phase,
  };
  return { ok: true, lease, reason: "lease_acquired" };
}

export function heartbeatLease(opts: {
  lease: NightShiftWorkerLease;
  ownerWorkerId: string;
  phase?: NightShiftPhase;
  nowMs?: number;
  leaseMs?: number;
  event?: string;
}): { ok: boolean; lease: NightShiftWorkerLease; reason: string } {
  const now = opts.nowMs ?? Date.now();
  if (opts.lease.ownerWorkerId !== opts.ownerWorkerId) {
    return {
      ok: false,
      lease: opts.lease,
      reason: "not_lease_owner",
    };
  }
  if (opts.lease.leaseState !== "ACTIVE") {
    return { ok: false, lease: opts.lease, reason: "lease_not_active" };
  }
  const leaseMs = opts.leaseMs ?? DEFAULT_LEASE_MS;
  return {
    ok: true,
    lease: {
      ...opts.lease,
      heartbeatAt: new Date(now).toISOString(),
      lastProgressEvent: opts.event || new Date(now).toISOString(),
      expiresAt: new Date(now + leaseMs).toISOString(),
      currentPhase: opts.phase ?? opts.lease.currentPhase,
    },
    reason: "heartbeat_ok",
  };
}

export function releaseLease(opts: {
  lease: NightShiftWorkerLease;
  ownerWorkerId: string;
  nowMs?: number;
}): { ok: boolean; lease: NightShiftWorkerLease; reason: string } {
  if (opts.lease.ownerWorkerId !== opts.ownerWorkerId) {
    return { ok: false, lease: opts.lease, reason: "not_lease_owner" };
  }
  return {
    ok: true,
    lease: { ...opts.lease, leaseState: "RELEASED" },
    reason: "released",
  };
}

/**
 * Crash recovery: expired ACTIVE leases become EXPIRED then RECLAIMED
 * (single call ends RECLAIMED). Already-EXPIRED leases reclaim to RECLAIMED.
 */
export function markLeaseExpired(opts: {
  lease: NightShiftWorkerLease;
  nowMs?: number;
}): {
  changed: boolean;
  lease: NightShiftWorkerLease;
  reason: string;
} {
  const now = opts.nowMs ?? Date.now();
  if (opts.lease.leaseState === "EXPIRED") {
    return { changed: false, lease: opts.lease, reason: "already_expired" };
  }
  if (opts.lease.leaseState !== "ACTIVE") {
    return { changed: false, lease: opts.lease, reason: "not_active" };
  }
  if (Date.parse(opts.lease.expiresAt) > now) {
    return { changed: false, lease: opts.lease, reason: "lease_still_valid" };
  }
  return {
    changed: true,
    lease: {
      ...opts.lease,
      leaseState: "EXPIRED",
      lastProgressEvent: `expired_at_${new Date(now).toISOString()}`,
    },
    reason: "marked_expired",
  };
}

export function reclaimStaleLease(opts: {
  lease: NightShiftWorkerLease;
  nowMs?: number;
}): {
  reclaimed: boolean;
  lease: NightShiftWorkerLease;
  reason: string;
} {
  const now = opts.nowMs ?? Date.now();
  let lease = opts.lease;
  if (lease.leaseState === "ACTIVE") {
    const marked = markLeaseExpired({ lease, nowMs: now });
    if (!marked.changed) {
      return {
        reclaimed: false,
        lease: marked.lease,
        reason: marked.reason,
      };
    }
    lease = marked.lease;
  }
  if (lease.leaseState !== "EXPIRED") {
    return {
      reclaimed: false,
      lease,
      reason: "not_expired",
    };
  }
  const reclaimed: NightShiftWorkerLease = {
    ...lease,
    leaseState: "RECLAIMED",
    lastProgressEvent: `reclaimed_at_${new Date(now).toISOString()}`,
  };
  return { reclaimed: true, lease: reclaimed, reason: "stale_lease_reclaimed" };
}

export function findActiveLeaseForTask(
  leases: NightShiftWorkerLease[],
  taskId: string,
  nowMs?: number,
): NightShiftWorkerLease | null {
  const now = nowMs ?? Date.now();
  const hit = leases.find(
    (l) =>
      l.taskId === taskId &&
      l.leaseState === "ACTIVE" &&
      Date.parse(l.expiresAt) > now,
  );
  return hit || null;
}

export function transitionLeaseState(
  lease: NightShiftWorkerLease,
  next: LeaseState,
): NightShiftWorkerLease {
  return { ...lease, leaseState: next };
}
