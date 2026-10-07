import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import type { SchedulerEvent, SchedulerEventKind } from "./types";

function eventsDir(): string {
  if (process.env.RICK_SCHEDULER_EVENTS_DIR) {
    return path.resolve(process.env.RICK_SCHEDULER_EVENTS_DIR);
  }
  return path.join(process.cwd(), ".hermes", "development", "scheduler-events");
}

export function mintEventId(kind: SchedulerEventKind, bind: string): string {
  const h = createHash("sha256")
    .update(`${kind}|${bind}|${Date.now()}|${randomBytes(4).toString("hex")}`)
    .digest("hex")
    .slice(0, 16);
  return `sev_${h}`;
}

export async function appendSchedulerEvent(opts: {
  event_kind: SchedulerEventKind;
  task_id?: string | null;
  worker_job_id?: string | null;
  gate_id?: string | null;
  detail: string;
  payload?: Record<string, unknown>;
}): Promise<SchedulerEvent> {
  const dir = eventsDir();
  await fs.mkdir(dir, { recursive: true });
  const event: SchedulerEvent = {
    schemaVersion: 1,
    kind: "scheduler_event_v1",
    event_id: mintEventId(
      opts.event_kind,
      `${opts.task_id || ""}|${opts.worker_job_id || ""}|${opts.gate_id || ""}`,
    ),
    event_kind: opts.event_kind,
    task_id: opts.task_id ?? null,
    worker_job_id: opts.worker_job_id ?? null,
    gate_id: opts.gate_id ?? null,
    detail: opts.detail,
    created_at: new Date().toISOString(),
    payload: opts.payload || {},
  };
  const file = path.join(dir, `${event.event_id}.json`);
  await writeAtomicJson(file, event);
  return event;
}

export async function listSchedulerEvents(limit = 100): Promise<SchedulerEvent[]> {
  const dir = eventsDir();
  let names: string[] = [];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const out: SchedulerEvent[] = [];
  for (const n of names) {
    try {
      const raw = await fs.readFile(path.join(dir, n), "utf8");
      out.push(JSON.parse(raw) as SchedulerEvent);
    } catch {
      /* skip corrupt */
    }
  }
  out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return out.slice(0, limit);
}
