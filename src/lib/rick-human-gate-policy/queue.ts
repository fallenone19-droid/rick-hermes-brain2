/**
 * Quiet-hours gate queue + batch ledger (durable JSON under Hermes / env override).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import type {
  GatedPolicyKind,
  HumanGateBatch,
  HumanGateQueueItem,
} from "./types";
import { buildHumanGateBatch, type BatchableGateLike } from "./batch";
import { isQuietHours } from "./quiet-hours";

function rootDir(): string {
  if (process.env.RICK_HUMAN_GATE_POLICY_DIR) {
    return path.resolve(process.env.RICK_HUMAN_GATE_POLICY_DIR);
  }
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes) return path.join(hermes, "rick-human-gate-policy");
  return path.join(
    process.cwd(),
    ".hermes",
    "development",
    "human-gate-policy",
  );
}

function queueDir(): string {
  return path.join(rootDir(), "quiet-queue");
}

function batchDir(): string {
  return path.join(rootDir(), "batches");
}

export function humanGatePolicyStoreRoot(): string {
  return rootDir();
}

export async function enqueueQuietHoursGate(opts: {
  gate_id: string;
  policy_kind: GatedPolicyKind;
  now?: Date;
}): Promise<HumanGateQueueItem> {
  const dir = queueDir();
  await fs.mkdir(dir, { recursive: true });
  const item: HumanGateQueueItem = {
    schemaVersion: 1,
    kind: "rick_human_gate_quiet_queue_item_v1",
    queue_id: `hgq_${randomBytes(12).toString("hex")}`,
    gate_id: opts.gate_id,
    policy_kind: opts.policy_kind,
    enqueued_at: (opts.now || new Date()).toISOString(),
    reason: "QUIET_HOURS",
    status: "QUEUED",
    flushed_at: null,
    batch_id: null,
  };
  await writeAtomicJson(path.join(dir, `${item.queue_id}.json`), item);
  // Also index by gate_id for lookup
  await writeAtomicJson(path.join(dir, `by_gate_${opts.gate_id}.json`), {
    queue_id: item.queue_id,
    gate_id: opts.gate_id,
  });
  return item;
}

export async function listQuietHoursQueue(opts?: {
  status?: HumanGateQueueItem["status"];
}): Promise<HumanGateQueueItem[]> {
  const dir = queueDir();
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const out: HumanGateQueueItem[] = [];
  for (const name of names) {
    if (!/^hgq_[a-f0-9]+\.json$/i.test(name)) continue;
    try {
      const raw = await fs.readFile(path.join(dir, name), "utf8");
      const item = JSON.parse(raw) as HumanGateQueueItem;
      if (item.kind !== "rick_human_gate_quiet_queue_item_v1") continue;
      if (opts?.status && item.status !== opts.status) continue;
      out.push(item);
    } catch {
      continue;
    }
  }
  out.sort((a, b) => a.enqueued_at.localeCompare(b.enqueued_at));
  return out;
}

export async function saveHumanGateBatch(
  batch: HumanGateBatch,
): Promise<string> {
  const dir = batchDir();
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${batch.batch_id}.json`);
  await writeAtomicJson(file, batch);
  return file;
}

export async function loadHumanGateBatch(
  batchId: string,
): Promise<HumanGateBatch | null> {
  try {
    const raw = await fs.readFile(
      path.join(batchDir(), `${batchId}.json`),
      "utf8",
    );
    const b = JSON.parse(raw) as HumanGateBatch;
    if (b.kind !== "rick_human_gate_batch_v1") return null;
    return b;
  } catch {
    return null;
  }
}

export async function listHumanGateBatches(): Promise<HumanGateBatch[]> {
  const dir = batchDir();
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const out: HumanGateBatch[] = [];
  for (const name of names) {
    if (!/^hgb_[a-f0-9]+\.json$/i.test(name)) continue;
    try {
      const raw = await fs.readFile(path.join(dir, name), "utf8");
      const b = JSON.parse(raw) as HumanGateBatch;
      if (b.kind === "rick_human_gate_batch_v1") out.push(b);
    } catch {
      continue;
    }
  }
  out.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return out;
}

async function markQueueFlushed(
  item: HumanGateQueueItem,
  batchId: string,
  now: Date,
): Promise<void> {
  const updated: HumanGateQueueItem = {
    ...item,
    status: "FLUSHED",
    flushed_at: now.toISOString(),
    batch_id: batchId,
  };
  await writeAtomicJson(
    path.join(queueDir(), `${item.queue_id}.json`),
    updated,
  );
}

/**
 * When outside quiet hours: group QUEUED items by policy kind into batches
 * ready to post. Does not post to Discord.
 */
export async function flushQuietHoursQueueToBatches(opts: {
  gatesById: Map<string, BatchableGateLike>;
  now?: Date;
}): Promise<{
  flushed: boolean;
  reason: string;
  batches: HumanGateBatch[];
}> {
  const now = opts.now || new Date();
  if (isQuietHours(now)) {
    return {
      flushed: false,
      reason: "STILL_IN_QUIET_HOURS",
      batches: [],
    };
  }
  const queued = await listQuietHoursQueue({ status: "QUEUED" });
  if (queued.length === 0) {
    return { flushed: false, reason: "QUEUE_EMPTY", batches: [] };
  }

  const byKind = new Map<GatedPolicyKind, BatchableGateLike[]>();
  const itemsByGate = new Map<string, HumanGateQueueItem>();
  for (const q of queued) {
    itemsByGate.set(q.gate_id, q);
    const g = opts.gatesById.get(q.gate_id);
    if (!g) continue;
    const list = byKind.get(q.policy_kind) || [];
    list.push(g);
    byKind.set(q.policy_kind, list);
  }

  const batches: HumanGateBatch[] = [];
  for (const [kind, gates] of byKind) {
    if (gates.length === 0) continue;
    const batch = buildHumanGateBatch({
      policyKind: kind,
      gates,
      status: "READY_TO_POST",
      now,
    });
    await saveHumanGateBatch(batch);
    for (const g of gates) {
      const qi = itemsByGate.get(g.gate_id);
      if (qi) await markQueueFlushed(qi, batch.batch_id, now);
    }
    batches.push(batch);
  }

  return {
    flushed: batches.length > 0,
    reason: batches.length > 0 ? "FLUSHED_TO_BATCHES" : "NO_RESOLVABLE_GATES",
    batches,
  };
}
