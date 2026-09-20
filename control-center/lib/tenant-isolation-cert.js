/**
 * Resolve live TENANT_ISOLATION_VERIFIED for Control Center display.
 * Fail-closed: missing/invalid durable or HRS → NO.
 * Does not mutate authority; mutation controls remain denied.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";

const GAP04_REL =
  "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json";
const HRS_REL =
  "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json";

function readJsonSafe(abs) {
  if (!existsSync(abs)) return null;
  try {
    return JSON.parse(readFileSync(abs, "utf8"));
  } catch {
    return null;
  }
}

/**
 * @param {string} [root]
 * @returns {{
 *   TENANT_ISOLATION_VERIFIED: "YES" | "NO",
 *   tenantIsolationVerified: boolean,
 *   ACCEPT_TENANT_ISOLATION_VERIFIED: string,
 *   FINAL_TENANT_ISOLATION_ACCEPTANCE: string,
 *   BUSINESS_OPERATIONS_GATE: string,
 *   LIVE_AUTHORITY_DECISION_D: string,
 *   MULTI_AGENT_SYSTEM_COMPLETION_STARTED: string,
 *   source: string,
 * }}
 */
export function resolveTenantIsolationCertification(root = rickRoot()) {
  const failClosed = {
    TENANT_ISOLATION_VERIFIED: "NO",
    tenantIsolationVerified: false,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
    FINAL_TENANT_ISOLATION_ACCEPTANCE: "NOT_ISSUED",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    source: "fail_closed",
  };

  const durable = readJsonSafe(path.join(root, GAP04_REL));
  if (
    durable &&
    durable.schemaVersion === 1 &&
    durable.tenantIsolationVerified === "YES" &&
    durable.acceptStatus === "APPROVED" &&
    durable.finalAcceptance === "ISSUED"
  ) {
    const walls = durable.walls || {};
    return {
      TENANT_ISOLATION_VERIFIED: "YES",
      tenantIsolationVerified: true,
      ACCEPT_TENANT_ISOLATION_VERIFIED: "APPROVED",
      FINAL_TENANT_ISOLATION_ACCEPTANCE: "ISSUED",
      BUSINESS_OPERATIONS_GATE:
        walls.BUSINESS_OPERATIONS_GATE || BUSINESS_OPERATIONS_GATE_STATE,
      LIVE_AUTHORITY_DECISION_D:
        walls.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED:
        walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED || "NO",
      source: "gap04_durable",
    };
  }

  const hrs = readJsonSafe(path.join(root, HRS_REL));
  if (
    hrs &&
    hrs.TENANT_ISOLATION_VERIFIED === "YES" &&
    hrs.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
    (hrs.FINAL_TENANT_ISOLATION_ACCEPTANCE === "ISSUED" ||
      hrs.GAP_04_ACCEPT_EXECUTED === "YES")
  ) {
    return {
      TENANT_ISOLATION_VERIFIED: "YES",
      tenantIsolationVerified: true,
      ACCEPT_TENANT_ISOLATION_VERIFIED: "APPROVED",
      FINAL_TENANT_ISOLATION_ACCEPTANCE: "ISSUED",
      BUSINESS_OPERATIONS_GATE:
        hrs.BUSINESS_OPERATIONS_GATE || BUSINESS_OPERATIONS_GATE_STATE,
      LIVE_AUTHORITY_DECISION_D:
        hrs.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED:
        hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED || "NO",
      source: "hrs",
    };
  }

  return failClosed;
}
