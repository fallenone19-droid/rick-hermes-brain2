/**
 * Durable Discord human-gate store (file-backed).
 * Create gate first → optional Discord notify → map interaction → revalidate → consume once.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { unresolvedApprovalsChannelBinding } from "./channel-binding";
import type {
  DiscordHumanGate,
  ExactRevalidateInput,
  HumanGateChannelBinding,
  HumanGateType,
  RevalidateResult,
} from "./types";
import { DISCORD_HUMAN_GATE_SCHEMA, HUMAN_GATE_CHANNEL_NAME } from "./types";

const DEFAULT_DIR = path.join(
  process.cwd(),
  ".hermes",
  "development",
  "discord-human-gates",
);

function storeDir(): string {
  if (process.env.RICK_DISCORD_HUMAN_GATE_DIR) {
    return path.resolve(process.env.RICK_DISCORD_HUMAN_GATE_DIR);
  }
  return DEFAULT_DIR;
}

function gatePath(gateId: string): string {
  return path.join(storeDir(), `${gateId}.json`);
}

function newGateId(): string {
  return `dhg_${randomBytes(8).toString("hex")}`;
}

export type CreatePrMergeGateInput = {
  run_id: string;
  requested_action: string;
  scope: string;
  roadmap_item?: string | null;
  task_id?: string | null;
  pr_number: number;
  branch: string;
  bound_head: string;
  bound_diff_sha256: string;
  supervisor_review_id: string;
  supervisor_verdict: "APPROVE";
  channelBinding?: HumanGateChannelBinding;
  gate_type?: HumanGateType;
};

export async function createDurableHumanGate(
  input: CreatePrMergeGateInput,
): Promise<DiscordHumanGate> {
  const binding = input.channelBinding ?? unresolvedApprovalsChannelBinding();
  const head = input.bound_head.trim().toLowerCase();
  const diff = input.bound_diff_sha256.trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(head)) {
    throw new Error("GATE_BOUND_HEAD_INVALID");
  }
  if (!/^[0-9a-f]{64}$/.test(diff)) {
    throw new Error("GATE_BOUND_DIFF_SHA256_INVALID");
  }
  if (input.supervisor_verdict !== "APPROVE") {
    throw new Error("GATE_REQUIRES_SUPERVISOR_APPROVE");
  }

  const gate: DiscordHumanGate = {
    schemaVersion: 1,
    kind: DISCORD_HUMAN_GATE_SCHEMA,
    gate_id: newGateId(),
    gate_type: input.gate_type ?? "PR_MERGE",
    roadmap_item: input.roadmap_item ?? null,
    task_id: input.task_id ?? null,
    run_id: input.run_id,
    requested_action: input.requested_action,
    scope: input.scope,
    pr_number: input.pr_number,
    branch: input.branch,
    bound_head: head,
    bound_diff_sha256: diff,
    supervisor_review_id: input.supervisor_review_id,
    supervisor_verdict: input.supervisor_verdict,
    created_at: new Date().toISOString(),
    status: "PENDING",
    approved_by: null,
    approved_at: null,
    consumed_at: null,
    execution_receipt_id: null,
    discord_message_id: null,
    human_gate_channel_id: binding.human_gate_channel_id,
    human_gate_channel_name: HUMAN_GATE_CHANNEL_NAME,
    human_gate_channel_verified: binding.human_gate_channel_verified,
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      autoUpdate: "NO",
    },
  };

  await fs.mkdir(storeDir(), { recursive: true });
  await writeAtomicJson(gatePath(gate.gate_id), gate);
  return gate;
}

export async function loadHumanGate(
  gateId: string,
): Promise<DiscordHumanGate | null> {
  try {
    const raw = await fs.readFile(gatePath(gateId), "utf8");
    const g = JSON.parse(raw.replace(/^\uFEFF/, "")) as DiscordHumanGate;
    if (g.kind !== DISCORD_HUMAN_GATE_SCHEMA) return null;
    return g;
  } catch {
    return null;
  }
}

async function saveGate(gate: DiscordHumanGate): Promise<void> {
  await writeAtomicJson(gatePath(gate.gate_id), gate);
}

export async function attachDiscordMessageId(
  gateId: string,
  messageId: string,
): Promise<DiscordHumanGate> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  if (g.status !== "PENDING") throw new Error("GATE_NOT_PENDING");
  g.discord_message_id = messageId;
  await saveGate(g);
  return g;
}

export async function applyDiscordDecision(
  gateId: string,
  decision: "APPROVE" | "DENY",
  approvedBy: string,
): Promise<DiscordHumanGate> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  if (g.status === "CONSUMED") throw new Error("GATE_ALREADY_CONSUMED");
  if (g.status === "STALE" || g.status === "CANCELLED") {
    throw new Error(`GATE_STATUS_${g.status}`);
  }
  if (g.status !== "PENDING" && g.status !== "APPROVED") {
    throw new Error(`GATE_STATUS_${g.status}`);
  }
  if (decision === "DENY") {
    g.status = "DENIED";
    g.approved_by = approvedBy;
    g.approved_at = new Date().toISOString();
    await saveGate(g);
    return g;
  }
  // APPROVE
  if (g.status === "APPROVED") {
    // Idempotent approve stamp — still one-time consume later
    return g;
  }
  g.status = "APPROVED";
  g.approved_by = approvedBy;
  g.approved_at = new Date().toISOString();
  await saveGate(g);
  return g;
}

export function revalidateExactGate(
  gate: DiscordHumanGate,
  current: ExactRevalidateInput,
): RevalidateResult {
  if (gate.status === "DENIED") {
    return { ok: false, reason: "GATE_DENIED", markStale: false };
  }
  if (gate.status === "CONSUMED") {
    return { ok: false, reason: "APPROVAL_USED", markStale: false };
  }
  if (gate.status === "STALE" || gate.status === "CANCELLED") {
    return { ok: false, reason: `GATE_${gate.status}`, markStale: false };
  }
  if (gate.status !== "APPROVED") {
    return { ok: false, reason: "APPROVAL_STATUS_NOT_APPROVED", markStale: false };
  }
  if (current.branchChangedAfterApproval) {
    return { ok: false, reason: "BRANCH_CHANGED_AFTER_APPROVAL", markStale: true };
  }
  if (!current.requiredTestsPass) {
    return { ok: false, reason: "REQUIRED_TESTS_NOT_PASS", markStale: true };
  }
  if (String(current.supervisorVerdict || "").toUpperCase() !== "APPROVE") {
    return { ok: false, reason: "SUPERVISOR_VERDICT_NOT_APPROVE", markStale: true };
  }
  if (
    gate.pr_number != null &&
    current.currentPr != null &&
    gate.pr_number !== current.currentPr
  ) {
    return { ok: false, reason: "CURRENT_PR_MISMATCH", markStale: true };
  }
  const norm = (s: string | null | undefined) =>
    (s || "").trim().toLowerCase();
  if (norm(current.currentRemoteHead) !== norm(gate.bound_head)) {
    return { ok: false, reason: "CURRENT_REMOTE_HEAD_MISMATCH", markStale: true };
  }
  if (norm(current.currentDiffSha256) !== norm(gate.bound_diff_sha256)) {
    return { ok: false, reason: "CURRENT_DIFF_SHA256_MISMATCH", markStale: true };
  }
  if (norm(current.supervisorApprovedHead) !== norm(gate.bound_head)) {
    return {
      ok: false,
      reason: "SUPERVISOR_APPROVED_HEAD_MISMATCH",
      markStale: true,
    };
  }
  if (
    norm(current.supervisorApprovedDiffSha256) !== norm(gate.bound_diff_sha256)
  ) {
    return {
      ok: false,
      reason: "SUPERVISOR_APPROVED_DIFF_SHA256_MISMATCH",
      markStale: true,
    };
  }
  return { ok: true, gate };
}

export async function markGateStale(gateId: string): Promise<DiscordHumanGate> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  if (g.status === "CONSUMED") throw new Error("GATE_ALREADY_CONSUMED");
  g.status = "STALE";
  await saveGate(g);
  return g;
}

export type ConsumeResult =
  | { ok: true; gate: DiscordHumanGate; execution_receipt_id: string }
  | { ok: false; reason: string; gate?: DiscordHumanGate };

/**
 * Consume APPROVED gate exactly once after exact revalidation.
 * Discord message alone never authorizes.
 */
export async function consumeHumanGateOnce(
  gateId: string,
  current: ExactRevalidateInput,
): Promise<ConsumeResult> {
  const g = await loadHumanGate(gateId);
  if (!g) return { ok: false, reason: "GATE_NOT_FOUND" };
  const check = revalidateExactGate(g, current);
  if (!check.ok) {
    if (check.markStale) {
      const stale = await markGateStale(gateId);
      return { ok: false, reason: check.reason, gate: stale };
    }
    return { ok: false, reason: check.reason, gate: g };
  }
  // Re-load to reduce TOCTOU replay
  const fresh = await loadHumanGate(gateId);
  if (!fresh || fresh.status !== "APPROVED") {
    return { ok: false, reason: "APPROVAL_STATUS_NOT_APPROVED", gate: fresh ?? g };
  }
  if (fresh.consumed_at || fresh.execution_receipt_id) {
    return { ok: false, reason: "APPROVAL_USED", gate: fresh };
  }
  const receiptId = `exr_${createHash("sha256")
    .update(`${fresh.gate_id}|${fresh.bound_head}|${fresh.bound_diff_sha256}|${Date.now()}`)
    .digest("hex")
    .slice(0, 24)}`;
  fresh.status = "CONSUMED";
  fresh.consumed_at = new Date().toISOString();
  fresh.execution_receipt_id = receiptId;
  await saveGate(fresh);
  return { ok: true, gate: fresh, execution_receipt_id: receiptId };
}
