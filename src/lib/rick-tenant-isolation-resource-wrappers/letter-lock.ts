/**
 * TI-C4 letter locks — C4 APPROVED; C5 / E / F / BOG / TI-verified locked.
 */
import {
  C2A_AUTHORITY_WALL,
  C2B_AUTHORITY_WALL,
} from "@/lib/rick-tenant-isolation-propagation/letter-lock";
import { C3_AUTHORITY_WALL } from "@/lib/rick-tenant-isolation-worker-authz/letter-lock";

export function c4LetterLockStamp() {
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
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    GATE_OPEN_DECISION_C: "KEEP_CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO" as const,
    IMPLEMENTATION_STARTED: "YES" as const,
    IMPLEMENTATION_AUTHORIZED_SCOPE:
      "C2A_AND_C2B_AND_C3_AND_C4_AND_C5_AND_E_AND_F" as const,
  });
}

export const C4_AUTHORITY_WALL = Object.freeze({
  ...C3_AUTHORITY_WALL,
  authorizationImpliesResourceAccess: false,
  resourceIdImpliesTenant: false,
  pathImpliesTenant: false,
  c4CanBypassC3: false,
  c4OpensBOG: false,
  c4SetsTenantIsolationVerified: false,
  c4AuthorizesC5: false, // C5 requires separate APPROVE_TI_C5_IMPLEMENTATION
  legacyUnboundIsTenant: false,
  silentLegacyPromotion: false,
});

export {
  C2A_AUTHORITY_WALL,
  C2B_AUTHORITY_WALL,
  C3_AUTHORITY_WALL,
};
