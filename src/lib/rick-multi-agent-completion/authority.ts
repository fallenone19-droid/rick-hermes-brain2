/**
 * Authority inheritance clamp — Michael >= Rick >= permanent agent >= worker.
 * Delegation NEVER increases authority. Role ≠ authority.
 */
import {
  AGENT_SELF_AUTHORIZATION_ALLOWED,
  DELEGATION_INCREASES_AUTHORITY,
  ROLE_GRANTS_AUTHORITY,
  WORKER_AUTHORITY_CAN_EXCEED_PARENT,
  WORKER_AUTHORITY_CAN_EXCEED_RICK,
  WORKER_SELF_AUTHORIZATION_ALLOWED,
} from "./walls";

export type AuthorityTier = "MICHAEL" | "RICK" | "PERMANENT_AGENT" | "WORKER";

export type AuthorityClass =
  | "NONE"
  | "READ_ONLY"
  | "ORDINARY_LOCAL"
  | "APPROVAL_REQUIRED"
  | "BLOCKED";

const TIER_RANK: Record<AuthorityTier, number> = {
  MICHAEL: 40,
  RICK: 30,
  PERMANENT_AGENT: 20,
  WORKER: 10,
};

const CLASS_RANK: Record<AuthorityClass, number> = {
  NONE: 0,
  READ_ONLY: 1,
  ORDINARY_LOCAL: 2,
  APPROVAL_REQUIRED: 3,
  BLOCKED: 4,
};

export function clampAuthority(opts: {
  parentTier: AuthorityTier;
  childTier: AuthorityTier;
  requested: AuthorityClass;
  parentGranted: AuthorityClass;
}): {
  ok: boolean;
  effective: AuthorityClass;
  reason: string;
} {
  if (DELEGATION_INCREASES_AUTHORITY) {
    throw new Error("DELEGATION_INCREASES_AUTHORITY must be NO");
  }
  if (ROLE_GRANTS_AUTHORITY) {
    throw new Error("ROLE_GRANTS_AUTHORITY must be NO");
  }
  if (TIER_RANK[opts.childTier] > TIER_RANK[opts.parentTier]) {
    return {
      ok: false,
      effective: "BLOCKED",
      reason: "child_tier_exceeds_parent",
    };
  }
  if (
    opts.childTier === "WORKER" &&
    (WORKER_AUTHORITY_CAN_EXCEED_PARENT || WORKER_AUTHORITY_CAN_EXCEED_RICK)
  ) {
    throw new Error("worker authority walls violated");
  }
  if (opts.childTier === "WORKER" && opts.parentTier === "RICK") {
    // ok if requested <= parent
  }
  if (CLASS_RANK[opts.requested] > CLASS_RANK[opts.parentGranted]) {
    return {
      ok: false,
      effective: opts.parentGranted,
      reason: "requested_exceeds_parent_grant_clamped",
    };
  }
  if (opts.requested === "NONE" || opts.parentGranted === "NONE") {
    return { ok: true, effective: "NONE", reason: "none" };
  }
  return {
    ok: true,
    effective: opts.requested,
    reason: "clamped_ok",
  };
}

export function attemptSelfAuthorize(kind: "agent" | "worker"): {
  allowed: false;
  reason: string;
} {
  if (kind === "agent" && AGENT_SELF_AUTHORIZATION_ALLOWED) {
    throw new Error("AGENT_SELF_AUTHORIZATION_ALLOWED must be NO");
  }
  if (kind === "worker" && WORKER_SELF_AUTHORIZATION_ALLOWED) {
    throw new Error("WORKER_SELF_AUTHORIZATION_ALLOWED must be NO");
  }
  return { allowed: false, reason: `self_authorize_denied_${kind}` };
}
