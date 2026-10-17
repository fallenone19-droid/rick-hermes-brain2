/**
 * Michael-only approval identity — Discord / CC / CLI channels.
 */
import { isAuthorizedApproverIdentity } from "@/lib/rick-discord-human-gate/verified-channel";

/** Merge and consequential gates require Michael's verified identity. */
export function isVerifiedMichaelApprover(identity: string | null | undefined): boolean {
  const id = String(identity || "").trim();
  if (!id) return false;
  // No hard-coded shortcut: the allowed list is the only authority (same as control-center/lib/approval-security-integrity.js).
  return isAuthorizedApproverIdentity(id);
}
