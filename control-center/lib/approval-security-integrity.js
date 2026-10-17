/**
 * Gate decision integrity (mirrors src/lib/rick-security/approvals-integrity.ts).
 */
const SHA40 = /^[0-9a-f]{40}$/;
const SHA64 = /^[0-9a-f]{64}$/;

export function isFortyHexSha(value) {
  return SHA40.test(String(value || "").trim().toLowerCase());
}

export function isSixtyFourHexSha(value) {
  return SHA64.test(String(value || "").trim().toLowerCase());
}

export function gateMergeBindComplete(gate) {
  if (!gate) return { ok: false, reason: "BIND_INCOMPLETE_NO_GATE" };
  if (!gate.pr_number || Number(gate.pr_number) <= 0) {
    return { ok: false, reason: "BIND_INCOMPLETE_PR" };
  }
  if (!isFortyHexSha(gate.bound_head)) return { ok: false, reason: "BIND_INCOMPLETE_HEAD" };
  if (!isFortyHexSha(gate.bound_base_sha)) return { ok: false, reason: "BIND_INCOMPLETE_BASE" };
  if (!isSixtyFourHexSha(gate.bound_diff_sha256)) {
    return { ok: false, reason: "BIND_INCOMPLETE_DIFF" };
  }
  return { ok: true };
}

/** Mirrors src/lib/rick-discord-human-gate/verified-channel isAuthorizedApproverIdentity. */
export function isAuthorizedApproverIdentity(identity, env = process.env) {
  const fromRick = (env.RICK_HUMAN_GATE_APPROVER_IDS || "MICHAEL,michael,owner")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const fromDiscord = (env.DISCORD_ALLOWED_USERS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = [...fromRick, ...fromDiscord];
  const id = String(identity || "").trim();
  if (!id) return false;
  return allowed.some((a) => a.toLowerCase() === id.toLowerCase());
}

export function isVerifiedMichaelApprover(identity, env = process.env) {
  const id = String(identity || "").trim();
  if (!id) return false;
  // No hard-coded shortcut: the allowed list (RICK_HUMAN_GATE_APPROVER_IDS, default MICHAEL,michael,owner) is the only authority, so
  // narrowing it narrows who can approve.
  return isAuthorizedApproverIdentity(id, env);
}

/** Authenticated CC browser or app session → approver actor for integrity checks. */
export function approverActorFromCcSession(session) {
  if (!session || session.sub !== "owner") return null;
  return session.sub;
}

/** Gate file label for merge (approved_by must be michael for land). */
export function canonicalGateApprovedBy(actor, env = process.env) {
  if (!isVerifiedMichaelApprover(actor, env)) return actor || null;
  const lower = String(actor || "").trim().toLowerCase();
  if (lower === "owner" || lower === "michael") return "michael";
  return String(actor).trim();
}

export function approvalReplayRejected(gate) {
  const status = String(gate?.status || "").toUpperCase();
  if (status === "CONSUMED" || gate?.consumed_at) {
    return { rejected: true, reason: "GATE_ALREADY_CONSUMED" };
  }
  return { rejected: false, reason: "ok" };
}

export function evaluateHumanGateDecision({ gate, actor, decision, env = process.env }) {
  if (!isVerifiedMichaelApprover(actor, env)) {
    return { allow: false, reason: "APPROVER_NOT_VERIFIED" };
  }
  const replay = approvalReplayRejected(gate);
  if (replay.rejected) return { allow: false, reason: replay.reason };
  const status = String(gate.status || "").toUpperCase();
  if (status === "STALE" || status === "CANCELLED") {
    return { allow: false, reason: `GATE_${status}` };
  }
  if (decision === "APPROVE" && status === "PENDING") {
    const bind = gateMergeBindComplete(gate);
    if (!bind.ok) return { allow: false, reason: bind.reason };
  }
  return { allow: true, reason: "integrity_ok" };
}
