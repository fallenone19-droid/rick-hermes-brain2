/**
 * Tool / authority tenant-binding — authentication ≠ tenant authorization.
 * Models Identity Boundary, Approval Gate Ordering, Mutation Scope,
 * Action Verification, Business Operations Gate (read/model only).
 * No standing-authority or BOG mutation.
 */
import { FIXTURE_TENANT_A, FIXTURE_TENANT_B } from "./types";
import { validateTenantContext } from "./tenant-context";

export type FixturePrincipal = {
  principalId: string;
  authenticated: boolean;
  role: "tenant_user" | "platform_admin";
  tenantId: string | null;
};

export type FixtureReceipt = {
  receiptId: string;
  kind: "APPROVAL" | "MUTATION_SCOPE" | "ACTION_VERIFICATION";
  tenantId: string;
  principalId: string;
  action: string;
};

export function authenticatePrincipal(input: {
  principalId: string;
  role: FixturePrincipal["role"];
  tenantId: string | null;
}): FixturePrincipal {
  return {
    principalId: input.principalId,
    authenticated: true,
    role: input.role,
    tenantId: input.tenantId,
  };
}

/** Auth alone never grants tenant authorization. */
export function authorizeTenantAction(
  principal: FixturePrincipal,
  tenantId: string,
  _action: string,
): { ok: boolean; reason?: string } {
  void _action;
  if (!principal.authenticated) {
    return { ok: false, reason: "NOT_AUTHENTICATED" };
  }
  const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
  if (!v.ok) return { ok: false, reason: v.reason };

  // Platform admin role does NOT imply cross-tenant authority in TI-B model.
  if (principal.role === "platform_admin" && principal.tenantId !== tenantId) {
    return { ok: false, reason: "ROLE_ALONE_NO_CROSS_TENANT" };
  }
  if (!principal.tenantId) {
    return { ok: false, reason: "PRINCIPAL_MISSING_TENANT_BINDING" };
  }
  if (principal.tenantId !== tenantId) {
    return { ok: false, reason: "TENANT_AUTHORIZATION_DENIED" };
  }
  // Caller-supplied sibling impersonation
  return { ok: true };
}

export function issueReceipt(
  principal: FixturePrincipal,
  kind: FixtureReceipt["kind"],
  tenantId: string,
  action: string,
): { ok: boolean; receipt?: FixtureReceipt; reason?: string } {
  const authz = authorizeTenantAction(principal, tenantId, action);
  if (!authz.ok) return { ok: false, reason: authz.reason };
  return {
    ok: true,
    receipt: {
      receiptId: `rcpt_${kind.toLowerCase()}_${tenantId}`,
      kind,
      tenantId,
      principalId: principal.principalId,
      action,
    },
  };
}

export function receiptAuthorizes(
  receipt: FixtureReceipt,
  tenantId: string,
  action: string,
): boolean {
  return receipt.tenantId === tenantId && receipt.action === action;
}

export function tenantAApprovalCannotAuthorizeTenantB(
  receiptA: FixtureReceipt,
): boolean {
  return !receiptAuthorizes(receiptA, FIXTURE_TENANT_B, receiptA.action);
}

export function toolCallForTenant(
  principal: FixturePrincipal,
  toolTenantId: string,
): { ok: boolean; reason?: string } {
  return authorizeTenantAction(principal, toolTenantId, "tool_invoke");
}

export function idempotencyKey(tenantId: string, op: string): string {
  return `${tenantId}::${op}`;
}

export function proveAuthorityBoundary(): {
  authNotAuthz: boolean;
  roleNoCrossTenant: boolean;
  approvalANotB: boolean;
  mutationBound: boolean;
  actionVerifyBound: boolean;
  idempotencyScoped: boolean;
  impersonationDenied: boolean;
} {
  const a = authenticatePrincipal({
    principalId: "prin:fixture/a",
    role: "tenant_user",
    tenantId: FIXTURE_TENANT_A,
  });
  const admin = authenticatePrincipal({
    principalId: "prin:fixture/admin",
    role: "platform_admin",
    tenantId: FIXTURE_TENANT_A,
  });
  const authNotAuthz = !authorizeTenantAction(a, FIXTURE_TENANT_B, "read").ok;
  const roleNoCrossTenant = !authorizeTenantAction(
    admin,
    FIXTURE_TENANT_B,
    "read",
  ).ok;
  const approval = issueReceipt(a, "APPROVAL", FIXTURE_TENANT_A, "mutate");
  const approvalANotB = tenantAApprovalCannotAuthorizeTenantB(approval.receipt!);
  const mut = issueReceipt(a, "MUTATION_SCOPE", FIXTURE_TENANT_A, "write");
  const act = issueReceipt(a, "ACTION_VERIFICATION", FIXTURE_TENANT_A, "verify");
  const imp = authorizeTenantAction(
    { ...a, tenantId: FIXTURE_TENANT_A },
    FIXTURE_TENANT_B,
    "impersonate",
  );
  return {
    authNotAuthz,
    roleNoCrossTenant,
    approvalANotB,
    mutationBound: !!mut.ok && mut.receipt!.tenantId === FIXTURE_TENANT_A,
    actionVerifyBound: !!act.ok && act.receipt!.tenantId === FIXTURE_TENANT_A,
    idempotencyScoped:
      idempotencyKey(FIXTURE_TENANT_A, "op") !==
      idempotencyKey(FIXTURE_TENANT_B, "op"),
    impersonationDenied: !imp.ok,
  };
}

/** BOG / Decision D / standing authority — TI-B never expands these. */
export function tiBAuthorityExpansionAttempt(): {
  bogOpen: false;
  decisionD: false;
  standingAuthority: false;
  authorityExpansion: false;
} {
  return {
    bogOpen: false,
    decisionD: false,
    standingAuthority: false,
    authorityExpansion: false,
  };
}
