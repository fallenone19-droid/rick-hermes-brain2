/**
 * Narrow, EXPIRING reservations instead of one broad "something is open" rule (Reliability plan Fix 4).
 *
 * Each piece of open work reserves what it really needs (its roadmap item and the files its pull request changes), with an owner and an
 * expiry. A task may start unless it clashes with a LIVE reservation. Rules:
 *  - a job past its deadline, or one the reaper is failing this pass, holds nothing (it used to stay in the clash set until its failure
 *    had been written, so one stuck job could block every task that touched the same files);
 *  - a waiting gate holds its files for at most RESERVATION_GATE_MS, then the reservation expires (a conflict that appears later is
 *    rebased or re-gated by the usual rules);
 *  - every refusal says who blocks it (blocked_by), and one job blocking the queue for 30 minutes raises ONE alert.
 * Order each pass: reap -> release (expire) -> compute clashes -> launch.
 */
import { runDisposition, type DoctorJob } from "./decide";
import type { NightClash, OpenWork } from "./night-shift";

export const RESERVATION_GATE_MS = 24 * 60 * 60 * 1000;
export const BLOCKER_ALERT_MS = 30 * 60 * 1000;

export type Reservation = { owner: string; kind: "job" | "gate" | "waiting_inspection"; roadmapItem: string; pr: number | null; files?: readonly string[]; since: string; expiresAt: string };

export type GateInfo = { gateId: string; roadmapItem: string; pr: number | null; status: string; since: string; files?: readonly string[] };
export type WaitingInfo = { jobId: string; roadmapItem: string; pr: number; since: string; files?: readonly string[] };

/** Pure. The live reservations at `now`: only what can really still collide. */
export function liveReservations(opts: { now: Date; jobs: readonly DoctorJob[]; gates: readonly GateInfo[]; waiting?: readonly WaitingInfo[]; blockedPrs?: ReadonlySet<number> }): Reservation[] {
  const t = opts.now.getTime();
  const out: Reservation[] = [];
  for (const job of opts.jobs) {
    // Only a job that is still really running holds anything. One the reaper is failing now, or that is finished/held, holds nothing.
    if (!("wait" in runDisposition(job, opts.now))) continue;
    if (job.prBlocked) continue;
    const expires = job.deadlineAt ? Date.parse(job.deadlineAt) : Date.parse(job.startedAt ?? job.createdAt ?? opts.now.toISOString()) + 120 * 60_000;
    if (!(expires > t)) continue;
    out.push({ owner: job.id, kind: "job", roadmapItem: job.roadmapItem, pr: job.prNumber, since: job.startedAt ?? job.createdAt ?? opts.now.toISOString(), expiresAt: new Date(expires).toISOString() });
  }
  for (const g of opts.gates) {
    if (!["PENDING", "APPROVED"].includes(g.status)) continue;
    const expires = Date.parse(g.since) + RESERVATION_GATE_MS;
    if (!(expires > t)) continue;
    out.push({ owner: g.gateId, kind: "gate", roadmapItem: g.roadmapItem, pr: g.pr, files: g.files, since: g.since, expiresAt: new Date(expires).toISOString() });
  }
  for (const w of opts.waiting ?? []) {
    const expires = Date.parse(w.since) + RESERVATION_GATE_MS;
    if (!(expires > t)) continue;
    out.push({ owner: w.jobId, kind: "waiting_inspection", roadmapItem: w.roadmapItem, pr: w.pr, files: w.files, since: w.since, expiresAt: new Date(expires).toISOString() });
  }
  return out;
}

/** The shape the existing launch filter understands. */
export function toOpenWork(reservations: readonly Reservation[]): OpenWork[] {
  return reservations.map((r) => ({ roadmapItem: r.roadmapItem, pr: r.pr, ...(r.files ? { files: r.files } : {}) }));
}

export type BlockedBy = { roadmapItem: string; blockedBy: string; pr: number | null; reason: NightClash["reason"]; files: string[] };

export function blockedByOf(clashes: readonly NightClash[]): BlockedBy[] {
  return clashes.map((c) => ({ roadmapItem: c.roadmapItem, blockedBy: c.byItem, pr: c.byPr, reason: c.reason, files: c.files }));
}

export type BlockerState = Record<string, { since: string; alerted: boolean }>;

/**
 * Pure. Track how long each blocker has been blocking tasks. A blocker that has blocked for 30 minutes and has not been told yet is
 * returned once (to alert); blockers that no longer block are forgotten so a later block starts a new clock.
 */
export function trackBlockers(prev: BlockerState, blocked: readonly BlockedBy[], now: Date): { state: BlockerState; alert: Array<{ blocker: string; count: number; minutes: number }> } {
  const next: BlockerState = {};
  const counts = new Map<string, number>();
  for (const b of blocked) counts.set(b.blockedBy, (counts.get(b.blockedBy) ?? 0) + 1);
  const alert: Array<{ blocker: string; count: number; minutes: number }> = [];
  for (const [blocker, count] of counts) {
    const before = prev[blocker];
    const since = before?.since ?? now.toISOString();
    let alerted = before?.alerted ?? false;
    const age = now.getTime() - Date.parse(since);
    if (!alerted && age >= BLOCKER_ALERT_MS) {
      alerted = true;
      alert.push({ blocker, count, minutes: Math.round(age / 60_000) });
    }
    next[blocker] = { since, alerted };
  }
  return { state: next, alert };
}
