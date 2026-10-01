/**
 * ACK-first Discord human-gate interaction runtime.
 * Acknowledgement grants NO authority. Durable mutation happens only after
 * exact channel/message/gate/approver/bind revalidation.
 */
import { decodeGateCustomId, mapLiveDiscordInteraction } from "./interaction-mapping";
import type { LiveGateInteractionResult } from "./interaction-mapping";
import { loadHumanGate } from "./gate-store";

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
  action_from_custom_id?: string;
  durable_mutation_attempted: boolean;
  mapping?: LiveGateInteractionResult;
  rejected_reason?: string;
  /** Always false — ACK and mapping never open live authority / merge. */
  live_authority_executed: false;
  merge_authorized: false;
};

const NAMESPACE = /^rick_hg:/i;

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
  const decoded = decodeGateCustomId(opts.raw.custom_id);
  if (!decoded) {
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
