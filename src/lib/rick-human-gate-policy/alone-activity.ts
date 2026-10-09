/**
 * Alone-action activity feed — always logged for Control Center visibility.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { writeAtomicJson, appendAtomicLine } from "@/lib/rick-dev-orchestrator/atomic";
import type { AloneActivityRecord, AlonePolicyKind } from "./types";
import { humanGatePolicyStoreRoot } from "./queue";

function activityDir(): string {
  return path.join(humanGatePolicyStoreRoot(), "alone-activity");
}

function activityLogPath(): string {
  return path.join(activityDir(), "ALONE_ACTIVITY.jsonl");
}

export async function logAloneActivity(opts: {
  policy_kind: AlonePolicyKind;
  summary: string;
  detail?: Record<string, unknown> | null;
  now?: Date;
}): Promise<AloneActivityRecord> {
  const dir = activityDir();
  await fs.mkdir(dir, { recursive: true });
  const record: AloneActivityRecord = {
    schemaVersion: 1,
    kind: "rick_human_gate_alone_activity_v1",
    activity_id: `hga_${randomBytes(12).toString("hex")}`,
    policy_kind: opts.policy_kind,
    summary: String(opts.summary || "").slice(0, 400),
    detail: opts.detail ?? null,
    logged_at: (opts.now || new Date()).toISOString(),
  };
  await writeAtomicJson(
    path.join(dir, `${record.activity_id}.json`),
    record,
  );
  await appendAtomicLine(activityLogPath(), JSON.stringify(record));
  // Latest pointer for Control Center
  await writeAtomicJson(path.join(dir, "LATEST.json"), record);
  return record;
}

export async function listAloneActivity(limit = 40): Promise<AloneActivityRecord[]> {
  const dir = activityDir();
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const out: AloneActivityRecord[] = [];
  for (const name of names) {
    if (!/^hga_[a-f0-9]+\.json$/i.test(name)) continue;
    try {
      const raw = await fs.readFile(path.join(dir, name), "utf8");
      const r = JSON.parse(raw) as AloneActivityRecord;
      if (r.kind === "rick_human_gate_alone_activity_v1") out.push(r);
    } catch {
      continue;
    }
  }
  out.sort((a, b) => b.logged_at.localeCompare(a.logged_at));
  return out.slice(0, Math.min(limit, 200));
}
