/**
 * Michael-only approval identity — Discord / CC / CLI channels.
 */
import { isAuthorizedApproverIdentity } from "@/lib/rick-discord-human-gate/verified-channel";

/** Merge and consequential gates require Michael's verified identity. */
export function isVerifiedMichaelApprover(identity: string | null | undefined): boolean {
  const id = String(identity || "").trim();
  if (!id) return false;
  const lower = id.toLowerCase();
  if (lower === "michael" || lower === "owner") return true;
  return isAuthorizedApproverIdentity(id);
}
