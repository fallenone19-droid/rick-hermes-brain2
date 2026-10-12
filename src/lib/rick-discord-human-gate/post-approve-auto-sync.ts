/**
 * Durable queue: after Discord APPROVE + authorized merge, Windows must
 * auto-run canonical sync + Discord live-activate + wake verify so Michael
 * never pastes a post-land PowerShell block.
 *
 * Authority: notification/queue only. Does not merge, remint, or widen BOG.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { rickRepoRoot } from "../rick-repo-root";

export const POST_APPROVE_AUTO_SYNC_SCHEMA = "post_approve_auto_sync_request_v1";

export type PostApproveAutoSyncRequest = {
  schemaVersion: 1;
  kind: typeof POST_APPROVE_AUTO_SYNC_SCHEMA;
  request_id: string;
  gate_id: string;
  pr_number: number | null;
  merge_commit: string | null;
  bound_head: string;
  execution_receipt_id: string | null;
  status: "QUEUED" | "RUNNING" | "PASS" | "FAIL";
  created_at: string;
  walls: {
    businessOperationsGate: "CLOSED";
    liveAuthorityDecisionD: "NOT_AUTHORIZED";
    authorityExpansion: "NO";
    hourlyUnattendedPolling: "OFF";
    michaelPostLandBlockRequired: "NO";
  };
};

function storeDir(): string {
  if (process.env.RICK_POST_APPROVE_AUTO_SYNC_DIR) {
    return path.resolve(process.env.RICK_POST_APPROVE_AUTO_SYNC_DIR);
  }
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes) {
    return path.join(hermes, "rick-post-approve-auto-sync");
  }
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "post-approve-auto-sync",
  );
}

export function enqueuePostApproveAutoSyncSync(input: {
  gate_id: string;
  pr_number: number | null;
  merge_commit: string | null;
  bound_head: string;
  execution_receipt_id: string | null;
}): PostApproveAutoSyncRequest {
  const dir = storeDir();
  mkdirSync(dir, { recursive: true });
  const request_id = `paas_${randomBytes(8).toString("hex")}`;
  const req: PostApproveAutoSyncRequest = {
    schemaVersion: 1,
    kind: POST_APPROVE_AUTO_SYNC_SCHEMA,
    request_id,
    gate_id: input.gate_id,
    pr_number: input.pr_number,
    merge_commit: input.merge_commit,
    bound_head: input.bound_head,
    execution_receipt_id: input.execution_receipt_id,
    status: "QUEUED",
    created_at: new Date().toISOString(),
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      hourlyUnattendedPolling: "OFF",
      michaelPostLandBlockRequired: "NO",
    },
  };
  writeFileSync(
    path.join(dir, `${request_id}.json`),
    `${JSON.stringify(req, null, 2)}\n`,
    "utf8",
  );
  writeFileSync(
    path.join(dir, "LATEST_QUEUED.json"),
    `${JSON.stringify(req, null, 2)}\n`,
    "utf8",
  );
  return req;
}

export async function enqueuePostApproveAutoSync(input: {
  gate_id: string;
  pr_number: number | null;
  merge_commit: string | null;
  bound_head: string;
  execution_receipt_id: string | null;
}): Promise<PostApproveAutoSyncRequest> {
  const dir = storeDir();
  await fs.mkdir(dir, { recursive: true });
  const request_id = `paas_${randomBytes(8).toString("hex")}`;
  const req: PostApproveAutoSyncRequest = {
    schemaVersion: 1,
    kind: POST_APPROVE_AUTO_SYNC_SCHEMA,
    request_id,
    gate_id: input.gate_id,
    pr_number: input.pr_number,
    merge_commit: input.merge_commit,
    bound_head: input.bound_head,
    execution_receipt_id: input.execution_receipt_id,
    status: "QUEUED",
    created_at: new Date().toISOString(),
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      hourlyUnattendedPolling: "OFF",
      michaelPostLandBlockRequired: "NO",
    },
  };
  const dest = path.join(dir, `${request_id}.json`);
  await writeAtomicJson(dest, req);
  // Deterministic latest pointer for wake-once drain
  const latest = path.join(dir, "LATEST_QUEUED.json");
  await writeAtomicJson(latest, {
    ...req,
    path: dest,
    content_sha256: createHash("sha256")
      .update(JSON.stringify(req))
      .digest("hex"),
  });
  return req;
}
