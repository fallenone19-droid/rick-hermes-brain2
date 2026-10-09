/**
 * Cloud-land auto-sync wait:
 * After local HUMAN_GATE_APPROVED for a PR_MERGE gate, wait event-driven
 * (bounded ≤60 min, NOT hourly polling) until origin/main contains bound_head,
 * then queue rick-post-approve-auto-sync (Windows drain runs the .ps1).
 *
 * Sync only installs already-merged code. No merge authority expansion.
 */
import { execFileSync } from "node:child_process";
import { loadHumanGate, listApprovedUnconsumedGates } from "./gate-store";
import { isBoundHeadContainedInOriginMain } from "./stale-base-reconciliation";
import { enqueuePostApproveAutoSync } from "./post-approve-auto-sync";
import { clearWaitingTask, findWaitingTaskByGateId } from "./waiting-tasks";
import { BotApiDiscordTransport } from "./live-discord-adapter";
import { VERIFIED_RICKS_APPROVALS_CHANNEL_ID } from "./verified-channel";

/** Post PASS/FAIL to #ricks-approvals (used for timeout FAIL; PASS comes from ps1). */
export async function postAutoSyncResultToApprovals(opts: {
  gate_id: string;
  pr_number: number | null;
  bound_head: string;
  merge_commit: string | null;
  pass: boolean;
  detail: string;
}): Promise<{ ok: boolean; reason: string; message_id?: string }> {
  if (process.env.RICK_CLOUD_LAND_DISCORD_REPORT === "0") {
    return { ok: true, reason: "SKIPPED_BY_ENV" };
  }
  const token =
    process.env.DISCORD_BOT_TOKEN || process.env.RICK_DISCORD_BOT_TOKEN || "";
  if (!token) {
    return { ok: false, reason: "DISCORD_BOT_TOKEN_MISSING" };
  }
  const transport = new BotApiDiscordTransport(token);
  const status = opts.pass ? "PASS" : "FAIL";
  const content = [
    `**RICK POST-APPROVE AUTO-SYNC ${status}**`,
    "",
    `Gate: \`${opts.gate_id}\``,
    `PR: ${opts.pr_number ?? "n/a"}`,
    `HEAD: \`${opts.bound_head.slice(0, 12)}\``,
    `Merge/main: \`${(opts.merge_commit || "n/a").slice(0, 12)}\``,
    `Detail: ${opts.detail.slice(0, 400)}`,
    "",
    "Authority: sync-only (already-merged code). No merge. No BOG open.",
    "MICHAEL_POST_LAND_BLOCK_REQUIRED=NO",
  ].join("\n");
  const res = await transport.postGateMessage({
    channelId: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
    content,
    components: [],
  });
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, reason: "POSTED", message_id: res.messageId };
}

export const CLOUD_LAND_AUTO_SYNC_WAIT_MAX_MS_DEFAULT = 60 * 60 * 1000;
export const CLOUD_LAND_AUTO_SYNC_WAIT_SCHEMA =
  "cloud_land_auto_sync_wait_v1" as const;

export type CloudLandAutoSyncWaitResult = {
  schema: typeof CLOUD_LAND_AUTO_SYNC_WAIT_SCHEMA;
  gate_id: string;
  bound_head: string;
  outcome:
    | "ALREADY_ON_MAIN_QUEUED"
    | "WAITED_ON_MAIN_QUEUED"
    | "TIMEOUT_FAIL"
    | "SKIPPED_NOT_PR_MERGE"
    | "SKIPPED_NO_GATE"
    | "SKIPPED_DISABLED"
    | "QUEUE_FAIL";
  origin_main_sha: string | null;
  waited_ms: number;
  auto_sync_request_id: string | null;
  /** Discord PASS/FAIL is posted by rick-post-approve-auto-sync.ps1 after drain. */
  discord_report: "DEFERRED_TO_PS1" | "TIMEOUT_FAIL_MARKED" | "SKIPPED";
  detail: string;
  walls: {
    businessOperationsGate: "CLOSED";
    hourlyUnattendedPolling: "OFF";
    mergeAuthorized: "NO";
    michaelPostLandBlockRequired: "NO";
  };
};

function maxWaitMs(): number {
  const raw = process.env.RICK_CLOUD_LAND_WAIT_MAX_MS;
  if (raw && /^\d+$/.test(raw)) return Math.max(0, Number(raw));
  return CLOUD_LAND_AUTO_SYNC_WAIT_MAX_MS_DEFAULT;
}

/** Opt-in only. Default land path is PC `origin pr merge` (WAIT unset/0). */
function waitEnabled(): boolean {
  return process.env.RICK_CLOUD_LAND_AUTO_SYNC_WAIT === "1";
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function fetchOriginMain(repoDir: string): void {
  try {
    execFileSync("git", ["fetch", "origin", "main"], {
      cwd: repoDir,
      stdio: "ignore",
      timeout: 120_000,
    });
  } catch {
    /* non-fatal — next contain check may still use cached refs */
  }
}

/** Backoff schedule for event-driven land wait (not hourly polling). */
export function cloudLandWaitBackoffMs(attempt: number): number {
  // 5s, 10s, 20s, 40s, 60s… cap 120s
  const base = Math.min(120_000, 5_000 * 2 ** Math.min(attempt, 5));
  return base;
}

async function queueAutoSyncForGate(opts: {
  gate_id: string;
  bound_head: string;
  pr_number: number | null;
  merge_commit: string | null;
  execution_receipt_id: string | null;
}): Promise<{ ok: boolean; request_id: string | null; detail: string }> {
  try {
    const req = await enqueuePostApproveAutoSync({
      gate_id: opts.gate_id,
      pr_number: opts.pr_number,
      merge_commit: opts.merge_commit,
      bound_head: opts.bound_head,
      execution_receipt_id: opts.execution_receipt_id,
    });
    console.log(
      `POST_APPROVE_AUTO_SYNC_QUEUED=YES gate_id=${opts.gate_id} merge_commit=${opts.merge_commit || "null"} path=CLOUD_LAND_WAIT`,
    );
    return { ok: true, request_id: req.request_id, detail: "QUEUED" };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.log(`POST_APPROVE_AUTO_SYNC_QUEUED=NO reason=${detail}`);
    return { ok: false, request_id: null, detail };
  }
}

/**
 * Wait until origin/main contains bound_head (fetch between backoff sleeps),
 * then queue auto-sync. Max wait default 60 minutes.
 */
export async function waitBoundHeadThenQueueAutoSync(opts: {
  repoDir: string;
  gate_id: string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  fetchMain?: (repoDir: string) => void;
}): Promise<CloudLandAutoSyncWaitResult> {
  const walls = {
    businessOperationsGate: "CLOSED" as const,
    hourlyUnattendedPolling: "OFF" as const,
    mergeAuthorized: "NO" as const,
    michaelPostLandBlockRequired: "NO" as const,
  };
  const base = {
    schema: CLOUD_LAND_AUTO_SYNC_WAIT_SCHEMA,
    walls,
  };

  if (!waitEnabled()) {
    return {
      ...base,
      gate_id: opts.gate_id,
      bound_head: "",
      outcome: "SKIPPED_DISABLED",
      origin_main_sha: null,
      waited_ms: 0,
      auto_sync_request_id: null,
      discord_report: "SKIPPED",
      detail: "RICK_CLOUD_LAND_AUTO_SYNC_WAIT=0",
    };
  }

  const gate = await loadHumanGate(opts.gate_id);
  if (!gate) {
    return {
      ...base,
      gate_id: opts.gate_id,
      bound_head: "",
      outcome: "SKIPPED_NO_GATE",
      origin_main_sha: null,
      waited_ms: 0,
      auto_sync_request_id: null,
      discord_report: "SKIPPED",
      detail: "GATE_NOT_FOUND",
    };
  }
  if (gate.requested_action !== "MERGE_APPROVED_PR") {
    return {
      ...base,
      gate_id: opts.gate_id,
      bound_head: gate.bound_head || "",
      outcome: "SKIPPED_NOT_PR_MERGE",
      origin_main_sha: null,
      waited_ms: 0,
      auto_sync_request_id: null,
      discord_report: "SKIPPED",
      detail: "NOT_PR_MERGE",
    };
  }
  if (!gate.bound_head) {
    return {
      ...base,
      gate_id: opts.gate_id,
      bound_head: "",
      outcome: "SKIPPED_NO_GATE",
      origin_main_sha: null,
      waited_ms: 0,
      auto_sync_request_id: null,
      discord_report: "SKIPPED",
      detail: "NO_BOUND_HEAD",
    };
  }

  const nowFn = opts.now || Date.now;
  const sleepFn = opts.sleep || sleepMs;
  const fetchFn = opts.fetchMain || fetchOriginMain;
  const started = nowFn();
  const deadline = started + maxWaitMs();
  let attempt = 0;
  let lastOrigin: string | null = null;

  const check = () => {
    fetchFn(opts.repoDir);
    return isBoundHeadContainedInOriginMain({
      repoDir: opts.repoDir,
      boundHead: gate.bound_head,
    });
  };

  let contained = check();
  lastOrigin = contained.origin_main_sha;
  if (contained.contained) {
    const q = await queueAutoSyncForGate({
      gate_id: gate.gate_id,
      bound_head: gate.bound_head,
      pr_number: gate.pr_number,
      merge_commit: contained.origin_main_sha,
      execution_receipt_id: gate.execution_receipt_id,
    });
    const row = await findWaitingTaskByGateId(gate.gate_id);
    if (row?.task_id) await clearWaitingTask(row.task_id);
    return {
      ...base,
      gate_id: gate.gate_id,
      bound_head: gate.bound_head,
      outcome: q.ok ? "ALREADY_ON_MAIN_QUEUED" : "QUEUE_FAIL",
      origin_main_sha: contained.origin_main_sha,
      waited_ms: 0,
      auto_sync_request_id: q.request_id,
      discord_report: "DEFERRED_TO_PS1",
      detail: q.detail,
    };
  }

  while (nowFn() < deadline) {
    const remaining = deadline - nowFn();
    if (remaining <= 0) break;
    const delay = Math.min(cloudLandWaitBackoffMs(attempt), remaining);
    attempt += 1;
    await sleepFn(delay);
    contained = check();
    lastOrigin = contained.origin_main_sha;
    if (contained.contained) {
      const waited_ms = nowFn() - started;
      const q = await queueAutoSyncForGate({
        gate_id: gate.gate_id,
        bound_head: gate.bound_head,
        pr_number: gate.pr_number,
        merge_commit: contained.origin_main_sha,
        execution_receipt_id: gate.execution_receipt_id,
      });
      const row = await findWaitingTaskByGateId(gate.gate_id);
      if (row?.task_id) await clearWaitingTask(row.task_id);
      return {
        ...base,
        gate_id: gate.gate_id,
        bound_head: gate.bound_head,
        outcome: q.ok ? "WAITED_ON_MAIN_QUEUED" : "QUEUE_FAIL",
        origin_main_sha: contained.origin_main_sha,
        waited_ms,
        auto_sync_request_id: q.request_id,
        discord_report: "DEFERRED_TO_PS1",
        detail: q.detail,
      };
    }
  }

  const waited_ms = nowFn() - started;
  console.log(
    `CLOUD_LAND_AUTO_SYNC_WAIT=TIMEOUT gate_id=${gate.gate_id} waited_ms=${waited_ms}`,
  );
  console.log(
    `POST_APPROVE_AUTO_SYNC=FAIL reason=BOUND_HEAD_NOT_ON_MAIN_WITHIN_MAX_WAIT gate_id=${gate.gate_id}`,
  );
  const report = await postAutoSyncResultToApprovals({
    gate_id: gate.gate_id,
    pr_number: gate.pr_number,
    bound_head: gate.bound_head,
    merge_commit: lastOrigin,
    pass: false,
    detail: `TIMEOUT after ${waited_ms}ms — origin/main never contained bound_head`,
  });
  return {
    ...base,
    gate_id: gate.gate_id,
    bound_head: gate.bound_head,
    outcome: "TIMEOUT_FAIL",
    origin_main_sha: lastOrigin,
    waited_ms,
    auto_sync_request_id: null,
    discord_report: report.ok ? "TIMEOUT_FAIL_MARKED" : "SKIPPED",
    detail: "BOUND_HEAD_NOT_ON_MAIN_WITHIN_MAX_WAIT",
  };
}

/**
 * After park-continue merge attempts: for PR_MERGE gates still APPROVED
 * (or already superseded onto main), ensure auto-sync is queued via wait path.
 */
export async function processCloudLandAutoSyncAfterApprove(opts: {
  repoDir: string;
  wakeReason?: string | null;
  mergeAttempts?: Array<{
    gate_id?: string;
    reason?: string;
    superseded_without_execution?: boolean;
    cloud_land_deferred?: boolean;
    ok?: boolean;
  }>;
}): Promise<CloudLandAutoSyncWaitResult[]> {
  if (!waitEnabled()) return [];

  const results: CloudLandAutoSyncWaitResult[] = [];
  const alreadyQueued = new Set<string>();
  const needWait = new Set<string>();

  for (const a of opts.mergeAttempts || []) {
    if (!a.gate_id) continue;
    if (
      a.superseded_without_execution ||
      a.reason === "SUPERSEDED_WITHOUT_EXECUTION" ||
      a.reason === "MERGED_AND_CONSUMED" ||
      a.ok === true
    ) {
      // Merge path already enqueued auto-sync — do not double-wait.
      alreadyQueued.add(a.gate_id);
      continue;
    }
    // Local wake skipped merge (cloud land / no creds) — wait for cloud tip.
    if (
      a.cloud_land_deferred ||
      a.reason === "CLOUD_LAND_HOST_SKIP_LOCAL_MERGE" ||
      a.reason === "LOCAL_MERGE_CREDS_UNAVAILABLE"
    ) {
      needWait.add(a.gate_id);
    }
  }

  // APPROVED unconsumed PR_MERGE still waiting for cloud tip (or local miss).
  if (opts.wakeReason === "HUMAN_GATE_APPROVED") {
    const approved = await listApprovedUnconsumedGates();
    for (const row of approved) {
      if (row.gate.requested_action !== "MERGE_APPROVED_PR") continue;
      if (alreadyQueued.has(row.gate.gate_id)) continue;
      needWait.add(row.gate.gate_id);
    }
  }

  for (const gateId of needWait) {
    results.push(
      await waitBoundHeadThenQueueAutoSync({
        repoDir: opts.repoDir,
        gate_id: gateId,
      }),
    );
  }
  return results;
}
