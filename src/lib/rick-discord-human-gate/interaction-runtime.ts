/**
 * ACK-first Discord human-gate interaction runtime.
 * Acknowledgement grants NO authority. Durable mutation happens only after
 * exact channel/message/gate/approver/bind revalidation.
 */
import {
  decodeGateCustomId,
  decodeHumanGateCustomId,
  mapLiveDiscordInteraction,
} from "./interaction-mapping";
import type { LiveGateInteractionResult } from "./interaction-mapping";
import { applyDiscordDecision, loadHumanGate } from "./gate-store";
import {
  approveHumanGateBatch,
  loadHumanGateBatch,
} from "@/lib/rick-human-gate-policy";

export type InteractionAckMethod =
  | "deferUpdate"
  | "deferReply"
  | "reply"
  | "NONE";

export type AckResult = {
  attempted: boolean;
  method: InteractionAckMethod;
  succeeded: boolean;
  error?: string;
  elapsed_ms: number;
  /** Explicit: ACK never authorizes. */
  grants_authority: false;
};

export type RawComponentInteraction = {
  interaction_id: string;
  custom_id: string;
  channel_id: string;
  message_id: string;
  user_id: string;
  user_username?: string;
};

export type ProcessComponentInteractionOpts = {
  raw: RawComponentInteraction;
  /** Must ACK/defer within Discord's window. Injected for tests/runtime. */
  acknowledge: () => Promise<{
    method: InteractionAckMethod;
    ok: boolean;
    error?: string;
  }>;
  claimed?: Parameters<typeof mapLiveDiscordInteraction>[0]["claimed"];
  /** Optional follow-up after durable mapping (no authority). */
  finalize?: (result: {
    ack: AckResult;
    mapping?: LiveGateInteractionResult;
    rejected_reason?: string;
  }) => Promise<void>;
};

export type ProcessComponentInteractionResult = {
  namespace_recognized: boolean;
  ack: AckResult;
  custom_id_parse: "PASS" | "FAIL" | "SKIPPED";
  gate_id_from_custom_id?: string;
  batch_id_from_custom_id?: string;
  action_from_custom_id?: string;
  durable_mutation_attempted: boolean;
  mapping?: LiveGateInteractionResult;
  batch_approved_gate_ids?: string[];
  batch_dropped_gate_ids?: string[];
  rejected_reason?: string;
  /** Always false — ACK and mapping never open live authority / merge. */
  live_authority_executed: false;
  merge_authorized: false;
};

const NAMESPACE = /^rick_hg(b)?:/i;

/**
 * Prove ACK precedes durable mutation: acknowledge() is awaited before
 * loadHumanGate / mapLiveDiscordInteraction.
 */
export async function processRickHumanGateComponentInteraction(
  opts: ProcessComponentInteractionOpts,
): Promise<ProcessComponentInteractionResult> {
  const base = {
    live_authority_executed: false as const,
    merge_authorized: false as const,
  };

  if (!NAMESPACE.test(String(opts.raw.custom_id || ""))) {
    return {
      namespace_recognized: false,
      ack: {
        attempted: false,
        method: "NONE",
        succeeded: false,
        elapsed_ms: 0,
        grants_authority: false,
      },
      custom_id_parse: "SKIPPED",
      durable_mutation_attempted: false,
      rejected_reason: "UNRECOGNIZED_CUSTOM_ID",
      ...base,
    };
  }

  const t0 = Date.now();
  let ack: AckResult;
  try {
    const a = await opts.acknowledge();
    ack = {
      attempted: true,
      method: a.method,
      succeeded: a.ok,
      error: a.error,
      elapsed_ms: Date.now() - t0,
      grants_authority: false,
    };
  } catch (e) {
    ack = {
      attempted: true,
      method: "NONE",
      succeeded: false,
      error: e instanceof Error ? e.message : "ACK_THREW",
      elapsed_ms: Date.now() - t0,
      grants_authority: false,
    };
  }

  if (!ack.succeeded) {
    const out = {
      namespace_recognized: true,
      ack,
      custom_id_parse: "SKIPPED" as const,
      durable_mutation_attempted: false,
      rejected_reason: "INTERACTION_ACK_FAILED",
      ...base,
    };
    if (opts.finalize) await opts.finalize(out);
    return out;
  }

  // ACK succeeded — still NO authority. Parse + durable work only after ACK.
  const decoded = decodeHumanGateCustomId(opts.raw.custom_id);
  if (!decoded) {
    // Keep single-gate decode as fallback for older tests that stub only decodeGateCustomId path
    const legacy = decodeGateCustomId(opts.raw.custom_id);
    if (!legacy) {
      const out = {
        namespace_recognized: true,
        ack,
        custom_id_parse: "FAIL" as const,
        durable_mutation_attempted: false,
        rejected_reason: "CUSTOM_ID_PARSE_FAIL",
        ...base,
      };
      if (opts.finalize) await opts.finalize(out);
      return out;
    }
    await loadHumanGate(legacy.gate_id);
    const mapping = await mapLiveDiscordInteraction({
      gate_id: legacy.gate_id,
      interaction: legacy.interaction,
      channel_id: opts.raw.channel_id,
      message_id: opts.raw.message_id,
      approver_identity: opts.raw.user_id,
      claimed: opts.claimed,
    });
    const out: ProcessComponentInteractionResult = {
      namespace_recognized: true,
      ack,
      custom_id_parse: "PASS",
      gate_id_from_custom_id: legacy.gate_id,
      action_from_custom_id: legacy.interaction,
      durable_mutation_attempted: true,
      mapping,
      rejected_reason: mapping.ok ? undefined : mapping.reason,
      ...base,
    };
    if (opts.finalize) await opts.finalize(out);
    return out;
  }

  if (decoded.kind === "batch") {
    const batch = await loadHumanGateBatch(decoded.batch_id);
    if (!batch) {
      const out = {
        namespace_recognized: true,
        ack,
        custom_id_parse: "PASS" as const,
        batch_id_from_custom_id: decoded.batch_id,
        action_from_custom_id: decoded.interaction,
        durable_mutation_attempted: false,
        rejected_reason: "BATCH_NOT_FOUND",
        ...base,
      };
      if (opts.finalize) await opts.finalize(out);
      return out;
    }

    if (decoded.interaction === "DETAILS") {
      const out: ProcessComponentInteractionResult = {
        namespace_recognized: true,
        ack,
        custom_id_parse: "PASS",
        batch_id_from_custom_id: decoded.batch_id,
        action_from_custom_id: "DETAILS",
        durable_mutation_attempted: false,
        rejected_reason: "DETAILS_NO_AUTHORITY",
        ...base,
      };
      if (opts.finalize) await opts.finalize(out);
      return out;
    }

    if (decoded.interaction === "DENY") {
      for (const id of batch.member_gate_ids) {
        try {
          await applyDiscordDecision(id, "DENY", opts.raw.user_id);
        } catch {
          /* member may already be terminal */
        }
      }
      const out: ProcessComponentInteractionResult = {
        namespace_recognized: true,
        ack,
        custom_id_parse: "PASS",
        batch_id_from_custom_id: decoded.batch_id,
        action_from_custom_id: "DENY",
        durable_mutation_attempted: true,
        batch_dropped_gate_ids: batch.member_gate_ids,
        rejected_reason: "BATCH_DENIED",
        ...base,
      };
      if (opts.finalize) await opts.finalize(out);
      return out;
    }

    // APPROVE / ALLOW — revalidate each listed member; drop failures only
    const result = await approveHumanGateBatch({
      batch_id: decoded.batch_id,
      actor: opts.raw.user_id,
      revalidate: async (member) => {
        const g = await loadHumanGate(member.gate_id);
        if (!g) return { ok: false, reason: "GATE_NOT_FOUND" };
        if (g.status !== "PENDING" && g.status !== "APPROVED") {
          return { ok: false, reason: `GATE_STATUS_${g.status}` };
        }
        if (g.bound_head !== member.bound_head) {
          return { ok: false, reason: "BOUND_HEAD_MISMATCH" };
        }
        if (g.bound_diff_sha256 !== member.bound_diff_sha256) {
          return { ok: false, reason: "COMPLETE_MISMATCH" };
        }
        if (g.bound_base_sha !== member.bound_base_sha) {
          return { ok: false, reason: "BASE_SHA_MISMATCH" };
        }
        if (
          (g.supervisor_verdict || "").toUpperCase() !== "APPROVE"
        ) {
          return { ok: false, reason: "SUPERVISOR_NOT_APPROVE" };
        }
        return { ok: true };
      },
    });

    for (const id of result.approvedGateIds) {
      try {
        await applyDiscordDecision(id, "APPROVE", opts.raw.user_id);
      } catch {
        /* idempotent / already approved */
      }
    }

    const out: ProcessComponentInteractionResult = {
      namespace_recognized: true,
      ack,
      custom_id_parse: "PASS",
      batch_id_from_custom_id: decoded.batch_id,
      action_from_custom_id: decoded.interaction,
      durable_mutation_attempted: true,
      batch_approved_gate_ids: result.approvedGateIds,
      batch_dropped_gate_ids: result.droppedGateIds,
      rejected_reason: result.ok ? undefined : result.reason,
      ...base,
    };
    if (opts.finalize) await opts.finalize(out);
    return out;
  }

  // Prove gate load happens after ACK (ordering invariant for tests).
  await loadHumanGate(decoded.gate_id);

  const mapping = await mapLiveDiscordInteraction({
    gate_id: decoded.gate_id,
    interaction: decoded.interaction,
    channel_id: opts.raw.channel_id,
    message_id: opts.raw.message_id,
    approver_identity: opts.raw.user_id,
    claimed: opts.claimed,
  });

  const out: ProcessComponentInteractionResult = {
    namespace_recognized: true,
    ack,
    custom_id_parse: "PASS",
    gate_id_from_custom_id: decoded.gate_id,
    action_from_custom_id: decoded.interaction,
    durable_mutation_attempted: true,
    mapping,
    rejected_reason: mapping.ok ? undefined : mapping.reason,
    ...base,
  };
  if (opts.finalize) await opts.finalize(out);
  return out;
}

/** Test helper: simulate Discord ACK without network. */
export function fixtureAcknowledge(
  method: InteractionAckMethod = "deferUpdate",
): ProcessComponentInteractionOpts["acknowledge"] {
  return async () => ({ method, ok: true });
}
