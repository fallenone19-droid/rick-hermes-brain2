/**
 * Live Discord interaction → exact durable gate mapping.
 * Never derive authority from message text alone.
 * DETAILS never authorizes. DENY prevents execution. APPROVE only transitions gate.
 */
import {
  applyDetailsInteraction,
  applyDiscordDecision,
  loadHumanGate,
  markGateStale,
} from "./gate-store";
import {
  isAuthorizedApproverIdentity,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
} from "./verified-channel";
import type {
  DiscordGateInteraction,
  DiscordHumanGate,
} from "./types";
import { HUMAN_GATE_CHANNEL_NAME } from "./types";

export type InteractionBindingClaim = {
  action?: string | null;
  scope?: string | null;
  stage_id?: string | null;
  task_id?: string | null;
  run_id?: string | null;
  pr_number?: number | null;
  branch?: string | null;
  remote_head?: string | null;
  complete_diff_sha256?: string | null;
  supervisor_review_id?: string | null;
  supervisor_verdict?: string | null;
};

export type LiveGateInteractionInput = {
  gate_id: string;
  interaction: DiscordGateInteraction;
  channel_id: string;
  message_id: string;
  approver_identity: string;
  /** Optional client-claimed bindings — must match durable gate exactly when provided. */
  claimed?: InteractionBindingClaim;
};

export type LiveGateInteractionResult =
  | {
      ok: true;
      authorized: false;
      gate: DiscordHumanGate;
      reason:
        | "DETAILS_NO_AUTHORITY"
        | "DENIED"
        | "APPROVED_NOT_EXECUTED"
        | "APPROVE_IDEMPOTENT";
      do_not_execute: true;
    }
  | {
      ok: false;
      authorized: false;
      gate?: DiscordHumanGate;
      reason: string;
      do_not_execute: true;
      mark_stale?: boolean;
      create_new_gate_if_still_required: boolean;
    };

function norm(s: string | null | undefined): string {
  return (s || "").trim().toLowerCase();
}

/**
 * Validate interaction bindings against durable gate before any status change.
 * On mismatch: DO_NOT_EXECUTE, optionally MARK_GATE_STALE, never silent retarget.
 */
export async function validateInteractionBindings(
  gate: DiscordHumanGate,
  input: LiveGateInteractionInput,
): Promise<
  | { ok: true }
  | { ok: false; reason: string; markStale: boolean }
> {
  if (input.gate_id !== gate.gate_id) {
    return { ok: false, reason: "WRONG_GATE_ID", markStale: false };
  }

  const expectedChannel =
    gate.human_gate_channel_id || VERIFIED_RICKS_APPROVALS_CHANNEL_ID;
  if (String(input.channel_id) !== String(expectedChannel)) {
    return { ok: false, reason: "WRONG_CHANNEL", markStale: true };
  }
  if (gate.human_gate_channel_name !== HUMAN_GATE_CHANNEL_NAME) {
    return { ok: false, reason: "CHANNEL_NAME_MISMATCH", markStale: true };
  }

  if (!gate.discord_message_id) {
    return { ok: false, reason: "GATE_MESSAGE_NOT_BOUND", markStale: false };
  }
  if (String(input.message_id) !== String(gate.discord_message_id)) {
    return { ok: false, reason: "WRONG_MESSAGE_ID", markStale: true };
  }

  if (!isAuthorizedApproverIdentity(input.approver_identity)) {
    return { ok: false, reason: "UNAUTHORIZED_APPROVER", markStale: false };
  }

  if (gate.expires_at && gate.expires_at < new Date().toISOString()) {
    return { ok: false, reason: "GATE_EXPIRED", markStale: true };
  }

  if (gate.status === "CONSUMED") {
    return { ok: false, reason: "APPROVAL_USED", markStale: false };
  }
  if (gate.status === "DENIED") {
    return { ok: false, reason: "GATE_DENIED", markStale: false };
  }
  if (gate.status === "STALE") {
    return { ok: false, reason: "GATE_STALE", markStale: false };
  }
  if (gate.status === "CANCELLED") {
    return { ok: false, reason: "GATE_CANCELLED", markStale: false };
  }

  const c = input.claimed;
  if (!c) return { ok: true };

  if (c.action != null && String(c.action) !== String(gate.requested_action)) {
    return { ok: false, reason: "ACTION_MISMATCH", markStale: true };
  }
  if (c.scope != null && String(c.scope) !== String(gate.scope)) {
    return { ok: false, reason: "SCOPE_CHANGED", markStale: true };
  }
  if (c.stage_id != null && String(c.stage_id) !== String(gate.stage_id ?? "")) {
    return { ok: false, reason: "STAGE_ID_MISMATCH", markStale: true };
  }
  if (c.task_id != null && String(c.task_id) !== String(gate.task_id ?? "")) {
    return { ok: false, reason: "TASK_ID_MISMATCH", markStale: true };
  }
  if (c.run_id != null && String(c.run_id) !== String(gate.run_id)) {
    return { ok: false, reason: "RUN_ID_MISMATCH", markStale: true };
  }
  if (
    c.pr_number != null &&
    gate.pr_number != null &&
    Number(c.pr_number) !== Number(gate.pr_number)
  ) {
    return { ok: false, reason: "WRONG_PR", markStale: true };
  }
  if (c.branch != null && String(c.branch) !== String(gate.branch ?? "")) {
    return { ok: false, reason: "BRANCH_CHANGED", markStale: true };
  }
  if (
    c.remote_head != null &&
    norm(c.remote_head) !== norm(gate.bound_head)
  ) {
    return { ok: false, reason: "WRONG_HEAD", markStale: true };
  }
  if (
    c.complete_diff_sha256 != null &&
    norm(c.complete_diff_sha256) !== norm(gate.bound_diff_sha256)
  ) {
    return { ok: false, reason: "WRONG_COMPLETE_SHA", markStale: true };
  }
  if (
    c.supervisor_review_id != null &&
    String(c.supervisor_review_id) !== String(gate.supervisor_review_id ?? "")
  ) {
    return { ok: false, reason: "SUPERVISOR_REVIEW_ID_MISMATCH", markStale: true };
  }
  if (
    c.supervisor_verdict != null &&
    String(c.supervisor_verdict).toUpperCase() !== "APPROVE"
  ) {
    return {
      ok: false,
      reason: "SUPERVISOR_APPROVAL_INVALIDATED",
      markStale: true,
    };
  }
  if (
    gate.supervisor_verdict &&
    String(gate.supervisor_verdict).toUpperCase() !== "APPROVE"
  ) {
    return {
      ok: false,
      reason: "SUPERVISOR_APPROVAL_INVALIDATED",
      markStale: true,
    };
  }

  return { ok: true };
}

/**
 * Map a live Discord interaction onto the exact durable gate.
 * Never authorizes execution — APPROVE only transitions PENDING→APPROVED.
 */
export async function mapLiveDiscordInteraction(
  input: LiveGateInteractionInput,
): Promise<LiveGateInteractionResult> {
  const gate = await loadHumanGate(input.gate_id);
  if (!gate) {
    return {
      ok: false,
      authorized: false,
      reason: "WRONG_GATE_ID",
      do_not_execute: true,
      create_new_gate_if_still_required: true,
    };
  }

  const check = await validateInteractionBindings(gate, input);
  if (!check.ok) {
    let updated = gate;
    if (check.markStale && gate.status !== "CONSUMED" && gate.status !== "STALE") {
      updated = await markGateStale(gate.gate_id, check.reason);
    }
    return {
      ok: false,
      authorized: false,
      gate: updated,
      reason: check.reason,
      do_not_execute: true,
      mark_stale: check.markStale,
      create_new_gate_if_still_required: check.markStale,
    };
  }

  if (input.interaction === "DETAILS") {
    const d = await applyDetailsInteraction(input.gate_id);
    return {
      ok: true,
      authorized: false,
      gate: d.gate,
      reason: "DETAILS_NO_AUTHORITY",
      do_not_execute: true,
    };
  }

  if (input.interaction === "DENY") {
    try {
      const g = await applyDiscordDecision(
        input.gate_id,
        "DENY",
        input.approver_identity,
      );
      return {
        ok: true,
        authorized: false,
        gate: g,
        reason: "DENIED",
        do_not_execute: true,
      };
    } catch (e) {
      return {
        ok: false,
        authorized: false,
        gate,
        reason: e instanceof Error ? e.message : "DENY_FAILED",
        do_not_execute: true,
        create_new_gate_if_still_required: false,
      };
    }
  }

  // ALLOW / APPROVE
  try {
    const before = gate.status;
    const g = await applyDiscordDecision(
      input.gate_id,
      "APPROVE",
      input.approver_identity,
    );
    return {
      ok: true,
      authorized: false,
      gate: g,
      reason:
        before === "APPROVED" ? "APPROVE_IDEMPOTENT" : "APPROVED_NOT_EXECUTED",
      do_not_execute: true,
    };
  } catch (e) {
    return {
      ok: false,
      authorized: false,
      gate,
      reason: e instanceof Error ? e.message : "APPROVE_FAILED",
      do_not_execute: true,
      create_new_gate_if_still_required: false,
    };
  }
}

/** Encode custom_id for Discord button: rick_hg:<gate_id>:<ACTION> */
export function encodeGateCustomId(
  gateId: string,
  action: "APPROVE" | "DENY" | "DETAILS",
): string {
  const id = `rick_hg:${gateId}:${action}`;
  if (id.length > 100) throw new Error("CUSTOM_ID_TOO_LONG");
  return id;
}

export function decodeGateCustomId(
  customId: string,
): { gate_id: string; interaction: DiscordGateInteraction } | null {
  const m = /^rick_hg:(dhg_[a-f0-9]+):(APPROVE|ALLOW|DENY|DETAILS)$/i.exec(
    String(customId || "").trim(),
  );
  if (!m) return null;
  const raw = m[2].toUpperCase();
  const interaction: DiscordGateInteraction =
    raw === "ALLOW" ? "ALLOW" : (raw as DiscordGateInteraction);
  return { gate_id: m[1], interaction };
}

/**
 * Decode single-gate or batch custom_id.
 * Batch Approve is handled by batch interaction runtime (policy module).
 */
export function decodeHumanGateCustomId(customId: string):
  | { kind: "gate"; gate_id: string; interaction: DiscordGateInteraction }
  | {
      kind: "batch";
      batch_id: string;
      interaction: DiscordGateInteraction;
    }
  | null {
  const gate = decodeGateCustomId(customId);
  if (gate) return { kind: "gate", ...gate };
  const m = /^rick_hgb:(hgb_[a-f0-9]+):(APPROVE|ALLOW|DENY|DETAILS)$/i.exec(
    String(customId || "").trim(),
  );
  if (!m) return null;
  const raw = m[2].toUpperCase();
  const interaction: DiscordGateInteraction =
    raw === "ALLOW" ? "ALLOW" : (raw as DiscordGateInteraction);
  return { kind: "batch", batch_id: m[1], interaction };
}
