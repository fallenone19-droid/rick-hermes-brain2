/**
 * Durable one-shot foreground-wait deadline arms.
 * Survive process/WSL/gateway restart. NOT hourly polling.
 * Authority remains the durable gate + waiting ledger; arm is a wake trigger only.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { enqueueControllerWake } from "./wake-inbox";
import { loadHumanGate } from "./gate-store";
import { loadWaitingLedger } from "./waiting-tasks";
import { rickRepoRoot } from "../rick-repo-root";

export const DEADLINE_ARM_SCHEMA = "controller_deadline_arm_v1" as const;
export const DEADLINE_ARMS_DIRNAME = "controller-deadline-arms" as const;
export const RUNTIME_DEADLINE_ARMS_DIRNAME = "rick-controller-deadline-arms" as const;

export type DeadlineArmStatus =
  | "ARMED"
  | "FIRED"
  | "ACKED"
  | "CANCELLED"
  | "SUPERSEDED";

export type ControllerDeadlineArm = {
  schemaVersion: 1;
  kind: typeof DEADLINE_ARM_SCHEMA;
  arm_id: string;
  gate_id: string;
  task_id: string | null;
  dispatched_at: string;
  foreground_wait_deadline_at: string;
  status: DeadlineArmStatus;
  created_at: string;
  fired_at: string | null;
  acked_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  wake_event_id: string | null;
  /** Explicit: timer is notification, not authority. */
  authority: "NOTIFICATION_ONLY_NOT_AUTHORITY";
  walls: {
    businessOperationsGate: "CLOSED";
    liveAuthorityDecisionD: "NOT_AUTHORIZED";
    authorityExpansion: "NO";
    hourlyUnattendedPolling: "OFF";
    sleep600Forbidden: "YES";
  };
};

function defaultDevArmsDir(): string {
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    DEADLINE_ARMS_DIRNAME,
  );
}

function hermesRuntimeArmsDir(): string | null {
  const home =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (!home) return null;
  return path.join(home, RUNTIME_DEADLINE_ARMS_DIRNAME);
}

export function listDeadlineArmDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.RICK_CONTROLLER_DEADLINE_ARMS) {
    dirs.push(path.resolve(process.env.RICK_CONTROLLER_DEADLINE_ARMS));
    if (process.env.RICK_CONTROLLER_DEADLINE_ARMS_EXCLUSIVE === "1") {
      return dirs;
    }
  }
  dirs.push(defaultDevArmsDir());
  const runtime = hermesRuntimeArmsDir();
  if (runtime) dirs.push(runtime);
  return [...new Set(dirs)];
}

function armIdForGate(gateId: string): string {
  const h = createHash("sha256").update(`deadline|${gateId}`).digest("hex").slice(0, 16);
  return `cda_${h}`;
}

function armFileName(armId: string): string {
  if (!/^cda_[a-f0-9]+$/.test(armId)) throw new Error("DEADLINE_ARM_ID_MALFORMED");
  return `${armId}.json`;
}

async function listJsonFiles(dir: string): Promise<string[]> {
  try {
    const names = await fs.readdir(dir);
    return names
      .filter((n) => n.endsWith(".json") && !n.includes(".tmp."))
      .map((n) => path.join(dir, n));
  } catch {
    return [];
  }
}

async function readArm(filePath: string): Promise<ControllerDeadlineArm | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as ControllerDeadlineArm;
    if (j.kind !== DEADLINE_ARM_SCHEMA) return null;
    if (j.authority !== "NOTIFICATION_ONLY_NOT_AUTHORITY") return null;
    if (!j.arm_id || !j.gate_id || !j.foreground_wait_deadline_at) return null;
    return j;
  } catch {
    return null;
  }
}

async function writeArmAllRoots(arm: ControllerDeadlineArm): Promise<string> {
  let primary = "";
  for (const dir of listDeadlineArmDirs()) {
    await fs.mkdir(dir, { recursive: true });
    const dest = path.join(dir, armFileName(arm.arm_id));
    await writeAtomicJson(dest, arm);
    if (!primary) primary = dest;
  }
  return primary;
}

/** Arm (or refresh) a durable one-shot deadline for a dispatched human gate. */
export async function armForegroundDeadlineWake(opts: {
  gate_id: string;
  task_id?: string | null;
  dispatched_at: string;
  foreground_wait_deadline_at: string;
}): Promise<{ ok: true; arm: ControllerDeadlineArm; path: string; duplicate: boolean }> {
  if (!/^dhg_[a-f0-9]+$/.test(opts.gate_id)) {
    throw new Error("GATE_ID_MALFORMED");
  }
  const arm_id = armIdForGate(opts.gate_id);
  // Idempotent refresh while still ARMED for same gate+deadline
  for (const dir of listDeadlineArmDirs()) {
    for (const fp of await listJsonFiles(dir)) {
      const existing = await readArm(fp);
      if (!existing) continue;
      if (existing.gate_id !== opts.gate_id) continue;
      if (
        existing.status === "ARMED" &&
        existing.foreground_wait_deadline_at === opts.foreground_wait_deadline_at
      ) {
        return { ok: true, arm: existing, path: fp, duplicate: true };
      }
      if (existing.status === "ARMED") {
        existing.status = "SUPERSEDED";
        existing.cancelled_at = new Date().toISOString();
        existing.cancel_reason = "SUPERSEDED_BY_NEW_DEADLINE";
        await writeArmAllRoots(existing);
      }
    }
  }

  const arm: ControllerDeadlineArm = {
    schemaVersion: 1,
    kind: DEADLINE_ARM_SCHEMA,
    arm_id,
    gate_id: opts.gate_id,
    task_id: opts.task_id || null,
    dispatched_at: opts.dispatched_at,
    foreground_wait_deadline_at: opts.foreground_wait_deadline_at,
    status: "ARMED",
    created_at: new Date().toISOString(),
    fired_at: null,
    acked_at: null,
    cancelled_at: null,
    cancel_reason: null,
    wake_event_id: null,
    authority: "NOTIFICATION_ONLY_NOT_AUTHORITY",
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      hourlyUnattendedPolling: "OFF",
      sleep600Forbidden: "YES",
    },
  };
  const p = await writeArmAllRoots(arm);
  return { ok: true, arm, path: p, duplicate: false };
}

/** Cancel deadline arm when approval/deny already resolved the gate. */
export async function cancelForegroundDeadlineArm(opts: {
  gate_id: string;
  reason: string;
}): Promise<{ cancelled: number }> {
  let cancelled = 0;
  const byId = new Map<string, ControllerDeadlineArm>();
  for (const dir of listDeadlineArmDirs()) {
    for (const fp of await listJsonFiles(dir)) {
      const arm = await readArm(fp);
      if (!arm || arm.gate_id !== opts.gate_id) continue;
      if (arm.status !== "ARMED") continue;
      byId.set(arm.arm_id, arm);
    }
  }
  for (const arm of byId.values()) {
    arm.status = "CANCELLED";
    arm.cancelled_at = new Date().toISOString();
    arm.cancel_reason = opts.reason;
    await writeArmAllRoots(arm);
    cancelled += 1;
  }
  return { cancelled };
}

export async function listDeadlineArms(): Promise<ControllerDeadlineArm[]> {
  const byId = new Map<string, ControllerDeadlineArm>();
  for (const dir of listDeadlineArmDirs()) {
    for (const fp of await listJsonFiles(dir)) {
      const arm = await readArm(fp);
      if (!arm) continue;
      if (!byId.has(arm.arm_id)) byId.set(arm.arm_id, arm);
    }
  }
  return [...byId.values()];
}

/**
 * Fire overdue ARMED deadlines: enqueue HUMAN_GATE_FOREGROUND_WAIT_EXPIRED
 * when gate still PENDING (or missing waiting approval). Idempotent.
 */
export async function fireOverdueDeadlineArms(opts?: {
  now?: Date;
}): Promise<{
  fired: ControllerDeadlineArm[];
  skipped: { arm_id: string; reason: string }[];
}> {
  const now = opts?.now || new Date();
  const nowMs = now.getTime();
  const fired: ControllerDeadlineArm[] = [];
  const skipped: { arm_id: string; reason: string }[] = [];
  const arms = await listDeadlineArms();

  for (const arm of arms) {
    if (arm.status !== "ARMED") {
      skipped.push({ arm_id: arm.arm_id, reason: `STATUS_${arm.status}` });
      continue;
    }
    if (Date.parse(arm.foreground_wait_deadline_at) > nowMs) {
      skipped.push({ arm_id: arm.arm_id, reason: "NOT_YET_DUE" });
      continue;
    }

    const gate = await loadHumanGate(arm.gate_id);
    if (gate?.status === "APPROVED" || gate?.status === "CONSUMED") {
      arm.status = "CANCELLED";
      arm.cancelled_at = now.toISOString();
      arm.cancel_reason =
        gate.status === "APPROVED"
          ? "CANCELLED_APPROVAL_PRESENT"
          : "CANCELLED_ALREADY_CONSUMED";
      await writeArmAllRoots(arm);
      skipped.push({ arm_id: arm.arm_id, reason: arm.cancel_reason });
      continue;
    }
    if (gate?.status === "DENIED" || gate?.status === "STALE") {
      arm.status = "CANCELLED";
      arm.cancelled_at = now.toISOString();
      arm.cancel_reason = `CANCELLED_GATE_${gate.status}`;
      await writeArmAllRoots(arm);
      skipped.push({ arm_id: arm.arm_id, reason: arm.cancel_reason });
      continue;
    }

    // Prefer ledger: if already parked/resume, still enqueue once then ACK arm
    const ledger = await loadWaitingLedger();
    const row = ledger.tasks.find((t) => t.gate_id === arm.gate_id);
    if (row?.kind === "APPROVED_PENDING_RESUME") {
      arm.status = "CANCELLED";
      arm.cancelled_at = now.toISOString();
      arm.cancel_reason = "CANCELLED_ALREADY_APPROVED_PENDING_RESUME";
      await writeArmAllRoots(arm);
      skipped.push({ arm_id: arm.arm_id, reason: arm.cancel_reason });
      continue;
    }

    const wake = await enqueueControllerWake({
      wake_reason: "HUMAN_GATE_FOREGROUND_WAIT_EXPIRED",
      gate_id: arm.gate_id,
      task_id: arm.task_id || row?.task_id || null,
      source: "park_continue_scheduler",
    });

    arm.status = "FIRED";
    arm.fired_at = now.toISOString();
    arm.wake_event_id = wake.ok ? wake.event.event_id : null;
    await writeArmAllRoots(arm);
    fired.push(arm);
  }

  return { fired, skipped };
}

/** Mark fired arms ACKED after scheduler tick consumed the wake. */
export async function acknowledgeFiredDeadlineArms(opts?: {
  gate_ids?: string[];
}): Promise<number> {
  let n = 0;
  const filter = opts?.gate_ids ? new Set(opts.gate_ids) : null;
  for (const arm of await listDeadlineArms()) {
    if (arm.status !== "FIRED") continue;
    if (filter && !filter.has(arm.gate_id)) continue;
    arm.status = "ACKED";
    arm.acked_at = new Date().toISOString();
    await writeArmAllRoots(arm);
    n += 1;
  }
  return n;
}
