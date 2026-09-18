/**
 * TI-D4 — deterministic tenant-scoped claim / idempotency key derivation (design + fixtures).
 */
import crypto from "node:crypto";
import {
  FORBIDDEN_DEFAULT_TENANT_ID,
  KEY_NAMESPACE_DESIGN,
  DEFAULT_LEGACY_BINDING_STATUS,
  type LedgerBindingStatus,
} from "./ledger-design";
import { normalizeTenantId, rejectSilentRickBind } from "./partition-paths";

export type DurableKeyIdentity = {
  durableKey: string;
  rawKey: string;
  tenant_id: string | null;
  tenant_binding_status: LedgerBindingStatus;
  namespaceClass: "BOUND" | "LEGACY_UNBOUND" | "UNKNOWN" | "QUARANTINED";
};

const SEP = KEY_NAMESPACE_DESIGN.separator;

export function deriveBoundDurableKey(
  tenantId: string,
  rawKey: string,
): DurableKeyIdentity {
  const n = normalizeTenantId(tenantId);
  if (!n.ok) {
    throw new Error(`deriveBoundDurableKey:${n.reason}`);
  }
  const silent = rejectSilentRickBind({
    tenantId: n.tenantId,
    inferredFromDefaultNamespace: false,
    provenBinding: true,
  });
  if (!silent.ok) {
    throw new Error(`deriveBoundDurableKey:${silent.reason}`);
  }
  return {
    durableKey: `tenant/${n.tenantId}${SEP}${rawKey}`,
    rawKey,
    tenant_id: n.tenantId,
    tenant_binding_status: "BOUND",
    namespaceClass: "BOUND",
  };
}

export function deriveLegacyUnboundDurableKey(rawKey: string): DurableKeyIdentity {
  return {
    durableKey: `legacy-unbound${SEP}${rawKey}`,
    rawKey,
    tenant_id: null,
    tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
    namespaceClass: "LEGACY_UNBOUND",
  };
}

/**
 * Classify a raw ledger entry for partition planning.
 * Unproven "rick" claims stay LEGACY_UNBOUND.
 */
export function classifyLedgerRawKey(input: {
  rawKey: string;
  claimedTenantId?: string | null;
  provenBinding?: boolean;
  ambiguous?: boolean;
}): DurableKeyIdentity {
  if (input.ambiguous) {
    return {
      durableKey: `tenant-binding-unknown${SEP}${input.rawKey}`,
      rawKey: input.rawKey,
      tenant_id: null,
      tenant_binding_status: "TENANT_BINDING_UNKNOWN",
      namespaceClass: "UNKNOWN",
    };
  }

  const claimed = input.claimedTenantId;
  if (claimed == null || claimed === "") {
    return deriveLegacyUnboundDurableKey(input.rawKey);
  }

  const n = normalizeTenantId(claimed);
  if (!n.ok) {
    return {
      durableKey: `quarantined-legacy${SEP}${input.rawKey}`,
      rawKey: input.rawKey,
      tenant_id: null,
      tenant_binding_status: "RECONCILE_REQUIRED",
      namespaceClass: "QUARANTINED",
    };
  }

  const silent = rejectSilentRickBind({
    tenantId: n.tenantId,
    inferredFromDefaultNamespace:
      n.tenantId === FORBIDDEN_DEFAULT_TENANT_ID && input.provenBinding !== true,
    provenBinding: input.provenBinding === true,
  });
  if (!silent.ok) {
    return deriveLegacyUnboundDurableKey(input.rawKey);
  }

  if (input.provenBinding !== true) {
    return {
      durableKey: `tenant-binding-unknown${SEP}${input.rawKey}`,
      rawKey: input.rawKey,
      tenant_id: null,
      tenant_binding_status: "TENANT_BINDING_UNKNOWN",
      namespaceClass: "UNKNOWN",
    };
  }

  return deriveBoundDurableKey(n.tenantId, input.rawKey);
}

export function tenantKeysCollide(
  tenantA: string,
  tenantB: string,
  rawKey: string,
): boolean {
  const a = deriveBoundDurableKey(tenantA, rawKey);
  const b = deriveBoundDurableKey(tenantB, rawKey);
  return a.durableKey === b.durableKey;
}

export function assertTenantsDoNotCollideOnRawKey(
  tenantA: string,
  tenantB: string,
  rawKey: string,
): { ok: true } | { ok: false; reason: string } {
  if (normalizeTenantId(tenantA).ok === false) {
    return { ok: false, reason: "tenantA_invalid" };
  }
  if (normalizeTenantId(tenantB).ok === false) {
    return { ok: false, reason: "tenantB_invalid" };
  }
  const a = normalizeTenantId(tenantA) as { ok: true; tenantId: string };
  const b = normalizeTenantId(tenantB) as { ok: true; tenantId: string };
  if (a.tenantId === b.tenantId) {
    return { ok: false, reason: "same_tenant" };
  }
  if (tenantKeysCollide(a.tenantId, b.tenantId, rawKey)) {
    return { ok: false, reason: "durable_key_alias" };
  }
  return { ok: true };
}

export function hashDurableKey(durableKey: string): string {
  return crypto.createHash("sha256").update(durableKey).digest("hex");
}

export type ClaimRecord = {
  durableKey: string;
  rawKey: string;
  tenant_id: string | null;
  tenant_binding_status: LedgerBindingStatus;
  claim_state:
    | "AVAILABLE"
    | "CLAIMED"
    | "COMPLETED"
    | "STALE"
    | "CRASH_AFTER_CLAIM"
    | "RECONCILE_REQUIRED";
  claimedAt?: string | null;
  completedAt?: string | null;
  lastEffectUnknown?: boolean;
};

export function designClaimRecord(input: {
  identity: DurableKeyIdentity;
  claim_state?: ClaimRecord["claim_state"];
  lastEffectUnknown?: boolean;
}): ClaimRecord {
  let state = input.claim_state ?? "AVAILABLE";
  if (input.lastEffectUnknown) {
    state = "RECONCILE_REQUIRED";
  }
  return {
    durableKey: input.identity.durableKey,
    rawKey: input.identity.rawKey,
    tenant_id: input.identity.tenant_id,
    tenant_binding_status: input.identity.tenant_binding_status,
    claim_state: state,
    claimedAt: null,
    completedAt: null,
    lastEffectUnknown: input.lastEffectUnknown ?? false,
  };
}

export function handleStaleClaim(claim: ClaimRecord): ClaimRecord {
  if (claim.claim_state === "CLAIMED") {
    return { ...claim, claim_state: "STALE" };
  }
  return claim;
}

export function handleCrashAfterClaim(claim: ClaimRecord): ClaimRecord {
  return {
    ...claim,
    claim_state: "CRASH_AFTER_CLAIM",
    lastEffectUnknown: true,
  };
}

export function mayBlindReplayAfterCrash(claim: ClaimRecord): false {
  void claim;
  return false;
}

export function crashAfterClaimDisposition(): "RECONCILE_REQUIRED" {
  return "RECONCILE_REQUIRED";
}
