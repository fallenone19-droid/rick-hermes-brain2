/**
 * Verified #ricks-approvals channel binding for Slice B.
 * Channel ID must come from verified config/env — never invented at runtime.
 */
import { bindVerifiedApprovalsChannelId } from "./channel-binding";
import type { HumanGateChannelBinding } from "./types";
import { HUMAN_GATE_CHANNEL_NAME } from "./types";

/** Canonical verified snowflake for #ricks-approvals (Michael-confirmed). */
export const VERIFIED_RICKS_APPROVALS_CHANNEL_ID =
  "1555002829209600060" as const;

export const VERIFIED_RICKS_APPROVALS_CHANNEL_NAME =
  HUMAN_GATE_CHANNEL_NAME;

/**
 * Resolve live channel binding.
 * Prefer explicit env override only when it matches the verified ID format;
 * default to the Michael-verified snowflake when LIVE_GATE_DISPATCH is READY.
 */
export function resolveVerifiedApprovalsChannelBinding(opts?: {
  channelId?: string | null;
  requireReady?: boolean;
}): HumanGateChannelBinding {
  const fromEnv =
    opts?.channelId ??
    process.env.RICK_HUMAN_GATE_CHANNEL_ID ??
    VERIFIED_RICKS_APPROVALS_CHANNEL_ID;
  const binding = bindVerifiedApprovalsChannelId(fromEnv);
  if (opts?.requireReady && binding.live_gate_dispatch !== "READY") {
    return {
      ...binding,
      live_gate_dispatch: "FAIL_CLOSED",
      blocker: binding.blocker || "LIVE_GATE_DISPATCH_NOT_READY",
    };
  }
  return binding;
}

/**
 * Freeze/mint fail-closed. A production gate with a null or unverified channel
 * never reaches refs/rick-gates. The poll's CHANNEL_MISMATCH is not the check.
 */
export function assertMintedGateChannel(gate: {
  human_gate_channel_id?: string | null;
  human_gate_channel_verified?: boolean | null;
}): void {
  const id = gate.human_gate_channel_id ?? null;
  const verified = gate.human_gate_channel_verified === true;
  if (id !== VERIFIED_RICKS_APPROVALS_CHANNEL_ID || !verified) {
    throw new Error(
      `GATE_CHANNEL_UNBOUND:id=${id ?? "null"}:verified=${verified ? "true" : "false"}`,
    );
  }
}

export function isAuthorizedApproverIdentity(identity: string): boolean {
  const fromRick = (
    process.env.RICK_HUMAN_GATE_APPROVER_IDS ||
    "MICHAEL,michael,owner"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const fromDiscord = (process.env.DISCORD_ALLOWED_USERS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = [...fromRick, ...fromDiscord];
  const id = String(identity || "").trim();
  if (!id) return false;
  return allowed.some((a) => a.toLowerCase() === id.toLowerCase());
}
