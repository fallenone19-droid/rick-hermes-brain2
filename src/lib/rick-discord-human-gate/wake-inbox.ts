/**
 * Durable controller wake inbox — NOTIFICATION ONLY, never authority.
 * Discord APPROVE writes a wake event; the continuous controller consumes it.
 * Payload must not become an arbitrary command channel.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { rickRepoRoot } from "../rick-repo-root";

export const CONTROLLER_WAKE_EVENT_SCHEMA = "controller_wake_event_v1" as const;
export const WAKE_INBOX_DIRNAME = "controller-wake-inbox" as const;
export const WAKE_PROCESSED_DIRNAME = "controller-wake-processed" as const;
export const RUNTIME_WAKE_INBOX_DIRNAME = "rick-controller-wake-inbox" as const;

export type WakeReason =
  | "HUMAN_GATE_APPROVED"
  | "HUMAN_GATE_DENIED"
  | "HUMAN_GATE_FOREGROUND_WAIT_EXPIRED"
  | "CONTROLLER_WAKE_REQUESTED"
  /** Notification only — worker terminal result may unblock READY chain. */
  | "WORKER_FINISHED";

export type ControllerWakeEvent = {
  schemaVersion: 1;
  kind: typeof CONTROLLER_WAKE_EVENT_SCHEMA;
  event_id: string;
  wake_reason: WakeReason;
  gate_id: string | null;
  task_id: string | null;
  created_at: string;
  source:
    | "discord_human_gate_handler"
    | "park_continue_scheduler"
    | "apply_discord_decision"
    | "offline_approved_startup_reconcile"
    | "worker_orchestrator"
    | "test";
  /** Explicit: wake is notification, not authority. */
  authority: "NOTIFICATION_ONLY_NOT_AUTHORITY";
  /** Forbidden fields must stay absent — documented for auditors. */
  forbidden_payload: {
    shell_command: null;
    merge_instruction: null;
    arbitrary_action: null;
  };
  walls: {
    businessOperationsGate: "CLOSED";
    liveAuthorityDecisionD: "NOT_AUTHORIZED";
    authorityExpansion: "NO";
    hourlyUnattendedPolling: "OFF";
  };
};

export type EnqueueWakeResult =
  | { ok: true; event: ControllerWakeEvent; path: string; duplicate: boolean }
  | { ok: false; reason: string };

export type ConsumeWakeResult =
  | {
      ok: true;
      event: ControllerWakeEvent;
      path: string;
      acknowledged: true;
    }
  | { ok: false; reason: string; path?: string };

function defaultDevInbox(): string {
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    WAKE_INBOX_DIRNAME,
  );
}

function defaultDevProcessed(): string {
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    WAKE_PROCESSED_DIRNAME,
  );
}

function hermesRuntimeInbox(): string | null {
  const home =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (!home) return null;
  return path.join(home, RUNTIME_WAKE_INBOX_DIRNAME);
}

export function listWakeInboxDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.RICK_CONTROLLER_WAKE_INBOX) {
    dirs.push(path.resolve(process.env.RICK_CONTROLLER_WAKE_INBOX));
    // Tests / one-shot runners may isolate to a single inbox root.
    if (process.env.RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE === "1") {
      return dirs;
    }
  }
  dirs.push(defaultDevInbox());
  const runtime = hermesRuntimeInbox();
  if (runtime) dirs.push(runtime);
  return [...new Set(dirs)];
}

function newEventId(gateId: string | null, reason: WakeReason): string {
  const stamp = randomBytes(4).toString("hex");
  const h = createHash("sha256")
    .update(`${gateId || "none"}|${reason}|${stamp}|${Date.now()}`)
    .digest("hex")
    .slice(0, 16);
  return `cwe_${h}`;
}

function eventFileName(eventId: string): string {
  if (!/^cwe_[a-f0-9]+$/.test(eventId)) {
    throw new Error("WAKE_EVENT_ID_MALFORMED");
  }
  return `${eventId}.json`;
}

function dedupeKey(opts: {
  wake_reason: WakeReason;
  gate_id: string | null;
  task_id?: string | null;
}): string {
  // WORKER_FINISHED must key on task_id — multiple jobs share gate_id=null.
  return createHash("sha256")
    .update(
      `${opts.wake_reason}|${opts.gate_id || ""}|${opts.task_id || ""}`,
    )
    .digest("hex")
    .slice(0, 24);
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

async function readEvent(filePath: string): Promise<ControllerWakeEvent | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as ControllerWakeEvent;
    if (j.kind !== CONTROLLER_WAKE_EVENT_SCHEMA) return null;
    if (j.authority !== "NOTIFICATION_ONLY_NOT_AUTHORITY") return null;
    if (!j.event_id || !j.wake_reason || !j.created_at) return null;
    // Reject command-channel smuggling
    const anyJ = j as Record<string, unknown>;
    if (
      anyJ.shell_command != null ||
      anyJ.merge_instruction != null ||
      anyJ.arbitrary_action != null ||
      anyJ.command != null ||
      anyJ.argv != null
    ) {
      return null;
    }
    return j;
  } catch {
    return null;
  }
}

/**
 * Authoritative producer: write wake notification atomically into inbox roots.
 * Idempotent for same gate_id + wake_reason while an unprocessed twin exists.
 */
export async function enqueueControllerWake(opts: {
  wake_reason: WakeReason;
  gate_id?: string | null;
  task_id?: string | null;
  source: ControllerWakeEvent["source"];
  event_id?: string;
}): Promise<EnqueueWakeResult> {
  if (opts.wake_reason === "HUMAN_GATE_APPROVED" && !opts.gate_id) {
    return { ok: false, reason: "GATE_ID_REQUIRED_FOR_APPROVAL_WAKE" };
  }
  if (opts.gate_id && !/^dhg_[a-f0-9]+$/.test(opts.gate_id)) {
    return { ok: false, reason: "GATE_ID_MALFORMED" };
  }

  const dirs = listWakeInboxDirs();
  // Dedupe: same reason+gate (+task for WORKER_FINISHED) while unprocessed.
  for (const dir of dirs) {
    for (const fp of await listJsonFiles(dir)) {
      const existing = await readEvent(fp);
      if (!existing) continue;
      const sameReason = existing.wake_reason === opts.wake_reason;
      const sameGate =
        (existing.gate_id || null) === (opts.gate_id || null);
      const sameTask =
        opts.wake_reason !== "WORKER_FINISHED" ||
        (existing.task_id || null) === (opts.task_id || null);
      if (sameReason && sameGate && sameTask) {
        return {
          ok: true,
          event: existing,
          path: fp,
          duplicate: true,
        };
      }
    }
  }

  const event: ControllerWakeEvent = {
    schemaVersion: 1,
    kind: CONTROLLER_WAKE_EVENT_SCHEMA,
    event_id: opts.event_id || newEventId(opts.gate_id || null, opts.wake_reason),
    wake_reason: opts.wake_reason,
    gate_id: opts.gate_id || null,
    task_id: opts.task_id || null,
    created_at: new Date().toISOString(),
    source: opts.source,
    authority: "NOTIFICATION_ONLY_NOT_AUTHORITY",
    forbidden_payload: {
      shell_command: null,
      merge_instruction: null,
      arbitrary_action: null,
    },
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      hourlyUnattendedPolling: "OFF",
    },
  };

  // Stamp dedupe metadata in filename content only — event_id is unique
  void dedupeKey({
    wake_reason: event.wake_reason,
    gate_id: event.gate_id,
    task_id: event.task_id,
  });

  let primaryPath = "";
  for (const dir of dirs) {
    await fs.mkdir(dir, { recursive: true });
    const dest = path.join(dir, eventFileName(event.event_id));
    await writeAtomicJson(dest, event);
    if (!primaryPath) primaryPath = dest;
  }

  return { ok: true, event, path: primaryPath, duplicate: false };
}

/** List pending wake events across inbox roots (deduped by event_id). */
export async function listPendingWakeEvents(): Promise<
  { event: ControllerWakeEvent; path: string }[]
> {
  const byId = new Map<string, { event: ControllerWakeEvent; path: string }>();
  for (const dir of listWakeInboxDirs()) {
    for (const fp of await listJsonFiles(dir)) {
      const ev = await readEvent(fp);
      if (!ev) continue;
      if (!byId.has(ev.event_id)) byId.set(ev.event_id, { event: ev, path: fp });
    }
  }
  return [...byId.values()].sort((a, b) =>
    a.event.created_at.localeCompare(b.event.created_at),
  );
}

/**
 * Acknowledge/consume one wake event: move to processed dir (atomic rename when same FS).
 * Malformed files are rejected (not executed).
 */
export async function acknowledgeWakeEvent(
  eventId: string,
): Promise<ConsumeWakeResult> {
  if (!/^cwe_[a-f0-9]+$/.test(eventId)) {
    return { ok: false, reason: "WAKE_EVENT_ID_MALFORMED" };
  }
  const name = eventFileName(eventId);
  let found: { event: ControllerWakeEvent; path: string } | null = null;
  for (const dir of listWakeInboxDirs()) {
    const fp = path.join(dir, name);
    try {
      await fs.access(fp);
      const ev = await readEvent(fp);
      if (!ev) {
        return { ok: false, reason: "WAKE_EVENT_MALFORMED", path: fp };
      }
      found = { event: ev, path: fp };
      break;
    } catch {
      /* continue */
    }
  }
  if (!found) {
    // Already processed?
    const processedDir =
      process.env.RICK_CONTROLLER_WAKE_PROCESSED || defaultDevProcessed();
    try {
      const p = path.join(processedDir, name);
      const ev = await readEvent(p);
      if (ev) {
        return {
          ok: true,
          event: ev,
          path: p,
          acknowledged: true,
        };
      }
    } catch {
      /* miss */
    }
    return { ok: false, reason: "WAKE_EVENT_NOT_FOUND" };
  }

  const processedDir =
    process.env.RICK_CONTROLLER_WAKE_PROCESSED || defaultDevProcessed();
  await fs.mkdir(processedDir, { recursive: true });
  const dest = path.join(processedDir, name);
  await writeAtomicJson(dest, {
    ...found.event,
    processed_at: new Date().toISOString(),
  });

  // Remove from all inbox roots (idempotent)
  for (const dir of listWakeInboxDirs()) {
    try {
      await fs.unlink(path.join(dir, name));
    } catch {
      /* ignore */
    }
  }

  return {
    ok: true,
    event: found.event,
    path: dest,
    acknowledged: true,
  };
}

/** Reject stale wake: APPROVED wake whose gate is missing/consumed/denied/stale. */
export function classifyWakeAgainstGate(opts: {
  event: ControllerWakeEvent;
  gateStatus: string | null;
}): "ACCEPT" | "STALE" | "REJECT_NO_GATE" | "REJECT_STATUS" {
  if (
    opts.event.wake_reason === "HUMAN_GATE_APPROVED" ||
    opts.event.wake_reason === "HUMAN_GATE_DENIED"
  ) {
    if (!opts.event.gate_id) return "REJECT_NO_GATE";
    if (!opts.gateStatus) return "REJECT_NO_GATE";
    if (opts.event.wake_reason === "HUMAN_GATE_APPROVED") {
      if (opts.gateStatus === "APPROVED") return "ACCEPT";
      if (opts.gateStatus === "CONSUMED") return "STALE";
      return "REJECT_STATUS";
    }
    if (opts.gateStatus === "DENIED") return "ACCEPT";
    return "REJECT_STATUS";
  }
  return "ACCEPT";
}
