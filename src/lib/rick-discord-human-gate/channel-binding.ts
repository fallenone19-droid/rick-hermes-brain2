/**
 * #ricks-approvals channel binding — fail closed; never invent IDs.
 */
import {
  HUMAN_GATE_CHANNEL_NAME,
  type HumanGateChannelBinding,
} from "./types";

const SNOWFLAKE = /^\d{17,20}$/;

/**
 * Verify an existing channel ID for #ricks-approvals.
 * Does not create channels. Does not invent IDs.
 * Call only with an ID obtained from Discord (Developer Mode / API listing).
 */
export function bindVerifiedApprovalsChannelId(
  channelId: string | null | undefined,
): HumanGateChannelBinding {
  const id = typeof channelId === "string" ? channelId.trim() : "";
  if (!id) {
    return {
      human_gate_channel_name: HUMAN_GATE_CHANNEL_NAME,
      human_gate_channel_id: null,
      human_gate_channel_verified: false,
      live_gate_dispatch: "WAITING_EXTERNAL_DEPENDENCY",
      blocker: "HUMAN_GATE_CHANNEL_ID_UNRESOLVED",
    };
  }
  if (!SNOWFLAKE.test(id)) {
    return {
      human_gate_channel_name: HUMAN_GATE_CHANNEL_NAME,
      human_gate_channel_id: null,
      human_gate_channel_verified: false,
      live_gate_dispatch: "WAITING_EXTERNAL_DEPENDENCY",
      blocker: "HUMAN_GATE_CHANNEL_ID_MALFORMED",
    };
  }
  return {
    human_gate_channel_name: HUMAN_GATE_CHANNEL_NAME,
    human_gate_channel_id: id,
    human_gate_channel_verified: true,
    live_gate_dispatch: "READY",
    blocker: null,
  };
}

/** Default unresolved binding (cloud / no Discord API evidence). */
export function unresolvedApprovalsChannelBinding(): HumanGateChannelBinding {
  return bindVerifiedApprovalsChannelId(null);
}

export function assertLiveDispatchAllowed(
  binding: HumanGateChannelBinding,
): { ok: true } | { ok: false; reason: string } {
  if (
    !binding.human_gate_channel_verified ||
    !binding.human_gate_channel_id ||
    binding.live_gate_dispatch !== "READY"
  ) {
    return {
      ok: false,
      reason: binding.blocker || "LIVE_GATE_DISPATCH_NOT_READY",
    };
  }
  if (binding.human_gate_channel_name !== HUMAN_GATE_CHANNEL_NAME) {
    return { ok: false, reason: "HUMAN_GATE_CHANNEL_NAME_MISMATCH" };
  }
  return { ok: true };
}
