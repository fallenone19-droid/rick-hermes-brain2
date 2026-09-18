/**
 * TI-D2 binding / relationship / session guards (design-time validation).
 * No durable mutation.
 */
import {
  FORBIDDEN_DEFAULT_TENANT_ID,
  type TenantBindingStatus,
  validateBindingPair,
} from "./schema-design";

export type BindingRow = {
  tenant_id: string | null;
  tenant_binding_status: TenantBindingStatus | string;
};

export type RelationshipSide = BindingRow & {
  id: string;
  project_id?: string | null;
};

export type RelationshipVerdict =
  | { ok: true; verdict: "SAME_TENANT_BOUND" }
  | {
      ok: false;
      verdict:
        | "CROSS_TENANT"
        | "UNBOUND_RELATIONSHIP"
        | "MIXED_BINDING"
        | "RECONCILE_REQUIRED"
        | "INVALID_BINDING"
        | "NULL_FK_NOT_TENANT_PROOF";
      reason: string;
    };

export function assertBindingInvariant(row: BindingRow): {
  ok: boolean;
  reason?: string;
} {
  return validateBindingPair(row.tenant_id, row.tenant_binding_status);
}

export function evaluateParentChildTenant(
  parent: RelationshipSide,
  child: RelationshipSide,
): RelationshipVerdict {
  const p = assertBindingInvariant(parent);
  const c = assertBindingInvariant(child);
  if (!p.ok) {
    return {
      ok: false,
      verdict: "INVALID_BINDING",
      reason: `parent:${p.reason}`,
    };
  }
  if (!c.ok) {
    return {
      ok: false,
      verdict: "INVALID_BINDING",
      reason: `child:${c.reason}`,
    };
  }

  const parentBound = parent.tenant_binding_status === "BOUND";
  const childBound = child.tenant_binding_status === "BOUND";

  if (parentBound && childBound) {
    if (parent.tenant_id !== child.tenant_id) {
      return {
        ok: false,
        verdict: "CROSS_TENANT",
        reason: "BOUND parent/child tenant_id mismatch => RECONCILE_REQUIRED",
      };
    }
    return { ok: true, verdict: "SAME_TENANT_BOUND" };
  }

  if (parentBound && !childBound) {
    return {
      ok: false,
      verdict: "MIXED_BINDING",
      reason: "bound parent / unbound child — fail-closed for MT",
    };
  }
  if (!parentBound && childBound) {
    return {
      ok: false,
      verdict: "RECONCILE_REQUIRED",
      reason: "unbound parent / bound child => RECONCILE_REQUIRED",
    };
  }

  // Either side LEGACY_UNBOUND / non-BOUND
  return {
    ok: false,
    verdict: "UNBOUND_RELATIONSHIP",
    reason:
      "LEGACY_UNBOUND relationship is not tenant-safe; fail-closed for MULTI_TENANT",
  };
}

/**
 * SQLite NULL disables FK comparison — that must NOT count as tenant verification.
 */
export function nullCompositeFkIsTenantProof(
  childTenantId: string | null,
  childProjectId: string | null,
): false {
  void childTenantId;
  void childProjectId;
  return false;
}

export function evaluateNullFkSemantics(args: {
  childTenantId: string | null;
  childProjectId: string | null;
  foreignKeysEnabled: boolean;
}): RelationshipVerdict {
  if (args.childTenantId == null || args.childProjectId == null) {
    return {
      ok: false,
      verdict: "NULL_FK_NOT_TENANT_PROOF",
      reason:
        "SQLite NULL FK bypass does not validate tenant relationship — fail-closed for MT",
    };
  }
  if (!args.foreignKeysEnabled) {
    return {
      ok: false,
      verdict: "NULL_FK_NOT_TENANT_PROOF",
      reason: "FK pragma off — cannot claim tenant proof from FK alone",
    };
  }
  // Non-null both sides still need binding status evaluation elsewhere
  return {
    ok: false,
    verdict: "UNBOUND_RELATIONSHIP",
    reason: "Non-null FK columns still require BOUND status pairing",
  };
}

export type SessionProofInput = {
  sid?: string | null;
  cookie?: string | null;
  ip?: string | null;
  user_agent?: string | null;
  sessionExists?: boolean;
};

export function sessionEvidenceIsTenantProof(_input: SessionProofInput): false {
  return false;
}

export function legacySessionBindingStatus(): "LEGACY_UNBOUND" {
  return "LEGACY_UNBOUND";
}

export function mayInvalidateLegacySessionsLater(): true {
  return true;
}

export function silentRickAssignmentForbidden(
  proposedTenantId: string | null | undefined,
): boolean {
  return (
    proposedTenantId === FORBIDDEN_DEFAULT_TENANT_ID ||
    proposedTenantId === "rick"
  );
}

export function mtReadPolicy(row: BindingRow): "ALLOW_BOUND" | "FAIL_CLOSED" {
  if (
    row.tenant_binding_status === "BOUND" &&
    row.tenant_id != null &&
    row.tenant_id !== ""
  ) {
    return "ALLOW_BOUND";
  }
  return "FAIL_CLOSED";
}

export function durableResumeAllowedUnderMt(row: BindingRow): boolean {
  return mtReadPolicy(row) === "ALLOW_BOUND";
}
