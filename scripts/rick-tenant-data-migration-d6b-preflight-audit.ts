#!/usr/bin/env npx tsx
/**
 * TI-D6B PREFLIGHT audit — walls after D6B authorization (preflight module still valid).
 */
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  CHECK_ENFORCEMENT_MECHANISM,
  d6aAuthorizesD6B,
  d6aAuthorizesD6C,
  d6aAuthorizesD6D,
  d6aAuthorizesD6E,
  d6bLetterLockStamp,
  d6aReopensC2B,
  explainCheckEnforcementMechanism,
} from "@/lib/rick-tenant-data-migration";

const locks = d6bLetterLockStamp();
const issues: string[] = [];

function req(cond: boolean, msg: string) {
  if (!cond) issues.push(msg);
}

req(locks.TI_D6A_BACKUP_MARKERS === "APPROVED", "D6A must remain APPROVED");
req(locks.TI_D6B_CC_SCHEMA === "APPROVED", "D6B must be APPROVED");
req(
  locks.TI_D6C_HERMES_REPARTITION === "NOT_AUTHORIZED" ||
    locks.TI_D6C_HERMES_REPARTITION === "APPROVED",
  "D6C locked or APPROVED",
);
req(
  locks.TI_D6D_LEDGER_RECOVERY === "NOT_AUTHORIZED" ||
    locks.TI_D6D_LEDGER_RECOVERY === "APPROVED",
  "D6D locked or APPROVED",
);
req(
  locks.TI_D6E_HISTORICAL_RECONCILE === "NOT_AUTHORIZED" ||
    locks.TI_D6E_HISTORICAL_RECONCILE === "APPROVED",
  "D6E locked or APPROVED",
);
req(
  locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
  "C2B deferred",
);
req(locks.TENANT_ISOLATION_VERIFIED === "NO", "TI verified NO");
req(locks.BUSINESS_OPERATIONS_GATE === "CLOSED", "BOG CLOSED");
req(BUSINESS_OPERATIONS_GATE_STATE === "CLOSED", "BOG state CLOSED");
req(TENANT_ISOLATION_VERIFIED === false, "TI verified bool false");
req(d6aAuthorizesD6B() === false, "d6aAuthorizesD6B false");
req(d6aAuthorizesD6C() === false, "d6aAuthorizesD6C false");
req(d6aAuthorizesD6D() === false, "d6aAuthorizesD6D false");
req(d6aAuthorizesD6E() === false, "d6aAuthorizesD6E false");
req(d6aReopensC2B() === false, "d6aReopensC2B false");
req(
  CHECK_ENFORCEMENT_MECHANISM === "APPLICATION_VALIDATION_PLUS_SCHEMA_GATE",
  "check mechanism selected",
);
req(
  explainCheckEnforcementMechanism().includes("Fail-closed"),
  "mechanism explanation present",
);

const report = {
  audit: "TI-D6B-PREFLIGHT",
  ok: issues.length === 0,
  issues,
  CHECK_ENFORCEMENT_MECHANISM,
  locks,
};

console.log(JSON.stringify(report, null, 2));
if (issues.length) {
  console.error("AUDIT_FAIL");
  process.exit(1);
}
console.log("D6B_PREFLIGHT_AUDIT=PASS");
