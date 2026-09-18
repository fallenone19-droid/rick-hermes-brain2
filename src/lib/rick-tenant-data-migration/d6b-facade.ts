/**
 * TI-D6B public facade — APPROVED_SCHEMA_MIGRATION_ONLY.
 * Does not authorize D6C–E, C2B, BOG, or TENANT_ISOLATION_VERIFIED=YES.
 */
import { d6bLetterLockStamp } from "./letter-lock";
import {
  D6B_AUTHORIZATION,
  D6B_VERSION,
  CHECK_ENFORCEMENT_MECHANISM,
  applyControlCenterSchemaMigration,
  executeD6BSchemaMigration,
  executeD6BLiveSchemaMigrationAfterMerge,
  precheckLiveD6BSafety,
  runD6BFixtureMigrationSuite,
  assertWritableBindingPair,
  liveDdlExplicitlyEnabled,
} from "./d6b-ops";

export function getD6BSchemaMigrationStatusReadonly() {
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase: "TI-D6B",
    authorization: D6B_AUTHORIZATION,
    version: D6B_VERSION,
    locks: d6bLetterLockStamp(),
    checkEnforcement: CHECK_ENFORCEMENT_MECHANISM,
    liveDdlArmed: liveDdlExplicitlyEnabled(),
    realAppDbSchemaMutationThisPr: "NO" as const,
    realHermesRepartition: "NO" as const,
    realLedgerMigration: "NO" as const,
    realHistoricalBackfill: "NO" as const,
    tenantIsolationVerified: "NO" as const,
    claimsOverallTiD6Pass: false as const,
  });
}

export {
  applyControlCenterSchemaMigration,
  executeD6BSchemaMigration,
  executeD6BLiveSchemaMigrationAfterMerge,
  precheckLiveD6BSafety,
  runD6BFixtureMigrationSuite,
  assertWritableBindingPair,
};

export function d6bPublicApiCanCallD6C(): false {
  return false;
}
export function d6bPublicApiCanCallD6D(): false {
  return false;
}
export function d6bPublicApiCanCallD6E(): false {
  return false;
}
export function d6bAuthorizesD6C(): false {
  return false;
}
export function d6bAuthorizesD6D(): false {
  return false;
}
export function d6bAuthorizesD6E(): false {
  return false;
}
export function d6bReopensC2B(): false {
  return false;
}
export function d6bSetsTenantIsolationVerified(): false {
  return false;
}
export function d6bOpensBusinessOperationsGate(): false {
  return false;
}
export function d6bAuthorizesLiveAppDbMutationByDefault(): false {
  return false;
}
