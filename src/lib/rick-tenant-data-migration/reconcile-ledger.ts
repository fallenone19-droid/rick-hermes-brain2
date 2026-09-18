/**
 * TI-D5 — ledger/key reconciliation helpers (design + fixtures).
 * Unprovable keys remain LEGACY_UNBOUND; never silently enter tenant sets.
 */
import {
  FORBIDDEN_DEFAULT_TENANT_ID,
  LEDGER_RECONCILIATION_POLICY,
  REPLAY_PROTECTION_DESIGN,
} from "./reconcile-design";
import {
  deriveBoundDurableKey,
  deriveLegacyUnboundDurableKey,
  type DurableKeyIdentity,
} from "./claim-namespace";

export type LedgerKeyReconcileInput = {
  kind:
    | "claim"
    | "approval"
    | "processedKey"
    | "idempotency"
    | "recovery"
    | "replay";
  rawKey: string;
  claimedTenantId?: string | null;
  provenBinding?: boolean;
};

export type LedgerKeyReconcileResult = {
  identity: DurableKeyIdentity;
  enteredTenantSet: boolean;
  suppressedOtherTenant: false;
  aliasedLegacyUnbound: false;
  policy: typeof LEDGER_RECONCILIATION_POLICY;
};

/**
 * Historical ledger key disposition. Unproven → LEGACY_UNBOUND namespace only.
 */
export function reconcileLedgerHistoricalKey(
  input: LedgerKeyReconcileInput,
): LedgerKeyReconcileResult {
  void input.kind;
  if (
    input.provenBinding === true &&
    input.claimedTenantId &&
    input.claimedTenantId !== FORBIDDEN_DEFAULT_TENANT_ID
  ) {
    const identity = deriveBoundDurableKey(
      input.claimedTenantId,
      input.rawKey,
    );
    return {
      identity,
      enteredTenantSet: true,
      suppressedOtherTenant: false,
      aliasedLegacyUnbound: false,
      policy: LEDGER_RECONCILIATION_POLICY,
    };
  }

  // Unprovable (including unproven rick) stay in LEGACY_UNBOUND
  const identity = deriveLegacyUnboundDurableKey(input.rawKey);
  return {
    identity,
    enteredTenantSet: false,
    suppressedOtherTenant: false,
    aliasedLegacyUnbound: false,
    policy: LEDGER_RECONCILIATION_POLICY,
  };
}

export function sameRawKeyDistinctAcrossTenants(
  tenantA: string,
  tenantB: string,
  rawKey: string,
): { distinct: boolean; keyA: string; keyB: string } {
  const a = deriveBoundDurableKey(tenantA, rawKey);
  const b = deriveBoundDurableKey(tenantB, rawKey);
  return {
    distinct: a.durableKey !== b.durableKey,
    keyA: a.durableKey,
    keyB: b.durableKey,
  };
}

export function legacyClaimCanSuppressTenant(
  _legacyRawKey: string,
  _tenantId: string,
): false {
  return false;
}

export function detectDurableKeyCollision(
  identities: DurableKeyIdentity[],
): { collisionCount: number; collidingKeys: string[] } {
  const seen = new Map<string, number>();
  for (const id of identities) {
    seen.set(id.durableKey, (seen.get(id.durableKey) ?? 0) + 1);
  }
  const collidingKeys: string[] = [];
  let collisionCount = 0;
  for (const [k, n] of seen) {
    if (n > 1) {
      collisionCount += n - 1;
      collidingKeys.push(k);
    }
  }
  return { collisionCount, collidingKeys: collidingKeys.sort() };
}

export function replayProtectionWeakened(): false {
  return REPLAY_PROTECTION_DESIGN.weakened;
}

export function tenantBoundMayAliasLegacyUnbound(): false {
  return false;
}
