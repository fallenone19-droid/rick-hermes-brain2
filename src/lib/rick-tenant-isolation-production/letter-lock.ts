/**
 * TI-F letter locks — F APPROVED; TENANT_ISOLATION_VERIFIED remains NO
 * until GAP-04 durable ACCEPT_TENANT_ISOLATION_VERIFIED.
 * APPROVE_TI_F_IMPLEMENTATION only for F; ACCEPT is separate.
 * F/GAP-04 do not open BOG / Decision D / Multi-Agent / auto-set YES without ACCEPT.
 */
import {
  C2A_AUTHORITY_WALL,
  C2B_AUTHORITY_WALL,
} from "@/lib/rick-tenant-isolation-propagation/letter-lock";
import { C3_AUTHORITY_WALL } from "@/lib/rick-tenant-isolation-worker-authz/letter-lock";
import { C4_AUTHORITY_WALL } from "@/lib/rick-tenant-isolation-resource-wrappers/letter-lock";
import { C5_AUTHORITY_WALL } from "@/lib/rick-tenant-isolation-cc-views/letter-lock";
import { E_AUTHORITY_WALL } from "@/lib/rick-tenant-isolation-credential/letter-lock";
import {
  getAcceptTenantIsolationVerifiedStatus,
  getFinalTenantIsolationAcceptance,
  isTenantIsolationVerified,
} from "@/lib/rick-tenant-isolation-verification/gap04-acceptance";

/** Mutable mirrors synced from GAP-04 acceptance (default locked). */
let acceptMirror: "NOT_AUTHORIZED" | "APPROVED" = "NOT_AUTHORIZED";
let finalMirror: "NOT_ISSUED" | "ISSUED" = "NOT_ISSUED";
let verifiedMirror: "YES" | "NO" = "NO";

export function syncGap04LetterLockFromAcceptance(): void {
  // Read memory (ensureHydrate only if never hydrated). Do NOT force-hydrate
  // from process.cwd() — that would wipe an ACCEPT issued against a temp cwd.
  acceptMirror = getAcceptTenantIsolationVerifiedStatus();
  finalMirror = getFinalTenantIsolationAcceptance();
  verifiedMirror = isTenantIsolationVerified() ? "YES" : "NO";
}

export function fLetterLockStamp() {
  syncGap04LetterLockFromAcceptance();
  return Object.freeze({
    TI_C1_CONTEXT_FRAMEWORK: "APPROVED" as const,
    TI_C1_IMPLEMENTATION_RESULT: "PASS" as const,
    TI_C2A_EPHEMERAL_PROPAGATION: "APPROVED" as const,
    TI_C2B_DURABLE_PROPAGATION: "APPROVED" as const,
    TI_C3_WORKER_TOOL_AUTHORIZATION: "APPROVED" as const,
    TI_C4_RESOURCE_ACCESS_WRAPPERS: "APPROVED" as const,
    TI_C5_CONTROL_CENTER_TENANT_VIEWS: "APPROVED" as const,
    TI_D_DATA_MIGRATION: "PASS" as const,
    TI_E_CREDENTIAL_CHANGES: "APPROVED" as const,
    TI_F_PRODUCTION_TENANT_USE: "APPROVED" as const,
    TENANT_ISOLATION_VERIFIED: verifiedMirror,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    GATE_OPEN_DECISION_C: "KEEP_CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO" as const,
    CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY: "YES" as const,
    PROVIDER_ACCESS_IS_NOT_AUTHORITY: "YES" as const,
    FINAL_TENANT_ISOLATION_ACCEPTANCE: finalMirror,
    ACCEPT_TENANT_ISOLATION_VERIFIED: acceptMirror,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
    IMPLEMENTATION_STARTED: "YES" as const,
    IMPLEMENTATION_AUTHORIZED_SCOPE:
      "C2A_AND_C2B_AND_C3_AND_C4_AND_C5_AND_E_AND_F" as const,
    TI_C5_COMPLETION_FINGERPRINT: "fp-pr-256" as const,
    TI_E_COMPLETION_FINGERPRINT: "fp-pr-261" as const,
  });
}

export const F_AUTHORITY_WALL = Object.freeze({
  ...E_AUTHORITY_WALL,
  fCanBypassC3: false,
  fCanBypassC4: false,
  fCanBypassC5: false,
  fCanBypassE: false,
  fOpensBOG: false,
  fAuthorizesDecisionD: false,
  fAuthorizesMultiAgent: false,
  fAutoSetsTenantIsolationVerified: false,
  fixtureCannotBecomeProduction: true,
  envCannotEnableMulti: true,
  bodyQueryCannotEnableMulti: true,
  legacyUnboundSilentElevate: false,
  d6HistoryRewriteForbidden: true,
  liveSecretRotationSilent: false,
  spendPublishDeployImplied: false,
  authorityExpansion: false,
});

export const F_AUTHORIZATION = "APPROVE_TI_F_IMPLEMENTATION" as const;

/**
 * Live ACCEPT stamp — default NOT_AUTHORIZED until GAP-04 durable ACCEPT.
 * Kept as a let so existing `=== "NOT_AUTHORIZED"` checks keep working.
 */
export let ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED" | "APPROVED" =
  "NOT_AUTHORIZED";

export function refreshAcceptTenantIsolationVerifiedExport(): void {
  syncGap04LetterLockFromAcceptance();
  ACCEPT_TENANT_ISOLATION_VERIFIED = acceptMirror;
}

// Initial sync (no durable file → NOT_AUTHORIZED)
refreshAcceptTenantIsolationVerifiedExport();

export {
  C2A_AUTHORITY_WALL,
  C2B_AUTHORITY_WALL,
  C3_AUTHORITY_WALL,
  C4_AUTHORITY_WALL,
  C5_AUTHORITY_WALL,
  E_AUTHORITY_WALL,
};
