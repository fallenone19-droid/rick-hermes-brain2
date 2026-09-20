#!/usr/bin/env npx tsx
/**
 * Execute Michael token ACCEPT_TENANT_ISOLATION_VERIFIED on canonical repo cwd.
 * Persists durable GAP-04 state; does NOT open BOG / Decision D / Multi-Agent.
 */
import fs from "node:fs";
import path from "node:path";
import {
  ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
  GAP_04_IMPLEMENTATION_AUTHORIZATION,
  authorizeGap04AcceptYesImplementation,
  executeAcceptTenantIsolationVerified,
  gap04AcceptIssued,
  gap04AcceptanceStatePath,
  gap04LetterLockStamp,
  hydrateGap04AcceptanceDurableState,
  isTenantIsolationVerified,
} from "../src/lib/rick-tenant-isolation-verification/gap04-acceptance";
import {
  ACCEPT_TENANT_ISOLATION_VERIFIED,
  fLetterLockStamp,
  refreshAcceptTenantIsolationVerifiedExport,
} from "../src/lib/rick-tenant-isolation-production/letter-lock";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/gap04-accept-execution-result.json";
const HRS_PATH =
  "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json";
const RECEIPT_PATH =
  "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_RECEIPT.md";

function main(): void {
  const authOk = authorizeGap04AcceptYesImplementation(
    GAP_04_IMPLEMENTATION_AUTHORIZATION,
  );
  if (!authOk) {
    console.error("GAP_04 implementation authorize failed");
    process.exit(1);
  }

  const result = executeAcceptTenantIsolationVerified(
    ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
    {
      persist: true,
      cwd: process.cwd(),
      reason: "Michael ACCEPT_TENANT_ISOLATION_VERIFIED",
    },
  );
  refreshAcceptTenantIsolationVerifiedExport();
  hydrateGap04AcceptanceDurableState();

  if (!result.ok) {
    console.error(JSON.stringify(result, null, 2));
    process.exit(2);
  }

  const letter = fLetterLockStamp();
  const stamp = gap04LetterLockStamp();
  const durablePath = gap04AcceptanceStatePath();
  const durable = JSON.parse(fs.readFileSync(durablePath, "utf8"));

  // Update HRS stamps (ACCEPT execution bookkeeping)
  const hrs = JSON.parse(fs.readFileSync(HRS_PATH, "utf8")) as Record<
    string,
    unknown
  >;
  const now = new Date().toISOString();
  hrs.updatedAt = now;
  hrs.CONTROLLER_STATUS = "PARKED_HUMAN";
  hrs.WAITING_REASON = "STAGE_605_TENANT_ISOLATION_VERIFIED_YES_BOG_REMAINS_CLOSED";
  hrs.TENANT_ISOLATION_VERIFIED = "YES";
  hrs.ACCEPT_TENANT_ISOLATION_VERIFIED = "APPROVED";
  hrs.FINAL_TENANT_ISOLATION_ACCEPTANCE = "ISSUED";
  hrs.FINAL_ACCEPTANCE_READY = "YES";
  hrs.ACCEPT_EXECUTED_THIS_RUN = "YES";
  hrs.GAP_04_STARTED = "YES";
  hrs.GAP_04_IMPLEMENTATION_STARTED = "YES";
  hrs.GAP_04_ACCEPT_EXECUTED = "YES";
  hrs.GAP_04_ACCEPT_ISSUED_AT = durable.issuedAt ?? now;
  hrs.GAP_04_ACCEPT_AUTHORIZATION = ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN;
  hrs.BUSINESS_OPERATIONS_GATE = "CLOSED";
  hrs.LIVE_AUTHORITY_DECISION_D = "NOT_AUTHORIZED";
  hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO";
  hrs.AUTHORITY_EXPANSION = "NO";
  hrs.LIVE_SECRET_ROTATION = "NO";
  hrs.NEXT_ACTION =
    "Stage 605 tenant isolation verified YES. BOG remains CLOSED. Do NOT open BOG / Decision D / Multi-Agent without separate named APPROVE.";
  fs.writeFileSync(HRS_PATH, JSON.stringify(hrs, null, 2) + "\n", "utf8");

  const receipt = `# GAP-04 TENANT ISOLATION ACCEPTANCE RECEIPT

**Status:** \`ISSUED\`  
**Stage:** \`rick-tenant-isolation-verification-stage1\` (605)  
**Date:** ${now.slice(0, 10)}  
**CANONICAL_REPO:** \`michael-hall/rick-hermes-brain2\`  
**Durable state:** \`GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json\`

## Human decision executed

\`\`\`
ACCEPT_TENANT_ISOLATION_VERIFIED
\`\`\`

## Results

\`\`\`
TENANT_ISOLATION_VERIFIED          = YES
ACCEPT_TENANT_ISOLATION_VERIFIED   = APPROVED
FINAL_TENANT_ISOLATION_ACCEPTANCE  = ISSUED
ACCEPT_EXECUTED                    = YES
IDEMPOTENT                         = ${result.idempotent ? "YES" : "NO"}
ISSUED_AT                          = ${durable.issuedAt}
\`\`\`

## Walls held (must remain)

\`\`\`
BUSINESS_OPERATIONS_GATE                 = CLOSED
LIVE_AUTHORITY_DECISION_D                = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED    = NO
AUTHORITY_EXPANSION                      = NO
LIVE_SECRET_ROTATION                     = NO
\`\`\`

## Letter-lock stamp (post-ACCEPT)

\`\`\`
TENANT_ISOLATION_VERIFIED          = ${letter.TENANT_ISOLATION_VERIFIED}
ACCEPT_TENANT_ISOLATION_VERIFIED   = ${letter.ACCEPT_TENANT_ISOLATION_VERIFIED}
FINAL_TENANT_ISOLATION_ACCEPTANCE  = ${letter.FINAL_TENANT_ISOLATION_ACCEPTANCE}
BUSINESS_OPERATIONS_GATE           = ${letter.BUSINESS_OPERATIONS_GATE}
LIVE_AUTHORITY_DECISION_D          = ${letter.LIVE_AUTHORITY_DECISION_D}
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = ${letter.MULTI_AGENT_SYSTEM_COMPLETION_STARTED}
AUTHORITY_EXPANSION                = ${letter.AUTHORITY_EXPANSION}
\`\`\`

## Explicitly NOT done

- Did **not** open BUSINESS_OPERATIONS_GATE
- Did **not** authorize LIVE_AUTHORITY_DECISION_D
- Did **not** start Multi-Agent
- Did **not** rotate live secrets
- Did **not** onboard customers / spend / publish / deploy

## Next

Stage 605 certification YES is issued. Separate named APPROVE still required for BOG open / Decision D / Multi-Agent.
`;
  fs.writeFileSync(RECEIPT_PATH, receipt, "utf8");

  const out = {
    ACCEPT_EXECUTED: "YES",
    IDEMPOTENT: result.idempotent,
    TENANT_ISOLATION_VERIFIED: isTenantIsolationVerified() ? "YES" : "NO",
    ACCEPT_TENANT_ISOLATION_VERIFIED: ACCEPT_TENANT_ISOLATION_VERIFIED,
    FINAL_TENANT_ISOLATION_ACCEPTANCE: stamp.FINAL_TENANT_ISOLATION_ACCEPTANCE,
    BOG: BUSINESS_OPERATIONS_GATE_STATE,
    BOG_MIRROR: TENANT_ISOLATION_VERIFIED === true,
    letter,
    stamp,
    durablePath,
    gap04AcceptIssued: gap04AcceptIssued(),
    walls: result.walls,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));

  if (
    !isTenantIsolationVerified() ||
    ACCEPT_TENANT_ISOLATION_VERIFIED !== "APPROVED" ||
    BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED" ||
    letter.LIVE_AUTHORITY_DECISION_D !== "NOT_AUTHORIZED" ||
    letter.MULTI_AGENT_SYSTEM_COMPLETION_STARTED !== "NO"
  ) {
    process.exit(3);
  }
}

main();
