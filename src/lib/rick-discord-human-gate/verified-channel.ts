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
