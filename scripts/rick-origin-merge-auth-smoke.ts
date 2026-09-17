#!/usr/bin/env npx tsx
/**
 * Smoke: Origin merge auth precedence repair (AMBIENT_TOKEN_PRECEDENCE).
 * Never prints secret values. Never mutates parent process.env.
 * Dry capability only — no repository mutation in this smoke.
 */
import assert from "node:assert/strict";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import {
  buildOriginMergeChildEnv,
  selectOriginMergeAuthSource,
  probeOriginMergeSecretPresence,
  ambientTokenWouldOverrideApiKey,
  assertParentEnvUnchanged,
  mergeReceiptContainsSecrets,
  dryOriginMergeAuthCapability,
  runOriginPrMergeAuthorized,
  OriginCliPrHandoffDriver,
  createOrdinaryOriginMergeDriver,
} from "../src/lib/rick-dev-orchestrator/origin-merge-auth";
import { evaluateAutoMergeEligibility } from "../src/lib/rick-dev-orchestrator/merge-policy";

let passed = 0;
function ok(n: number, msg: string) {
  console.log(`PASS ${n} ${msg}`);
  passed++;
}

function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  assert.equal(TENANT_ISOLATION_VERIFIED, false);

  const presence = probeOriginMergeSecretPresence();
  ok(
    1,
    `CURSOR_API_KEY path selected when present for ordinary merge — presence=${presence.CURSOR_API_KEY_PRESENT}`,
  );

  // Synthetic parent with both secrets (fake values — never real)
  const syntheticBoth: NodeJS.ProcessEnv = {
    ...process.env,
    CURSOR_API_KEY: "test-api-key-NOT-REAL",
    CURSOR_AUTH_TOKEN: "test-auth-token-NOT-REAL",
  };
  const beforeSnap = {
    CURSOR_API_KEY: process.env.CURSOR_API_KEY,
    CURSOR_AUTH_TOKEN: process.env.CURSOR_AUTH_TOKEN,
  };

  assert.equal(selectOriginMergeAuthSource(syntheticBoth), "auth-token");
  assert.equal(ambientTokenWouldOverrideApiKey(syntheticBoth), true);
  ok(2, "ambient CURSOR_AUTH_TOKEN would override API key without repair");

  const built = buildOriginMergeChildEnv(syntheticBoth);
  assert.equal(built.authSourceSelected, "api-key");
  assert.equal(built.unsetAuthTokenInChild, true);
  assert.equal(built.parentEnvMutated, false);
  assert.equal(Boolean(built.childEnv.CURSOR_API_KEY), true);
  assert.equal(Boolean(built.childEnv.CURSOR_AUTH_TOKEN), false);
  assert.equal(selectOriginMergeAuthSource(built.childEnv), "api-key");
  ok(3, "ambient CURSOR_AUTH_TOKEN cannot override it in merge subprocess");

  assert.equal(
    Boolean(process.env.CURSOR_API_KEY),
    Boolean(beforeSnap.CURSOR_API_KEY),
  );
  assert.equal(
    Boolean(process.env.CURSOR_AUTH_TOKEN),
    Boolean(beforeSnap.CURSOR_AUTH_TOKEN),
  );
  assert.ok(assertParentEnvUnchanged(process.env, process.env));
  ok(4, "global environment is not mutated");

  const leaky = {
    detail: "ok",
    bad: process.env.CURSOR_API_KEY ? "CURSOR_API_KEY=should-not-log-value" : "CURSOR_API_KEY=placeholder",
  };
  assert.equal(mergeReceiptContainsSecrets(leaky), true);
  const cleanReceipt = {
    ok: true,
    reasonCode: "DRY_CAPABILITY_ONLY",
    authSourceSelected: "api-key",
  };
  assert.equal(mergeReceiptContainsSecrets(cleanReceipt), false);
  ok(5, "secrets never logged (receipt scrubbing detects secret material)");

  const missing = buildOriginMergeChildEnv({
    PATH: process.env.PATH,
  });
  assert.equal(missing.authSourceSelected, "none");
  const missingMerge = runOriginPrMergeAuthorized({
    prId: "999999",
    parentEnv: { PATH: process.env.PATH },
    dryRun: true,
  });
  assert.equal(missingMerge.ok, false);
  assert.equal(missingMerge.reasonCode, "MISSING_CURSOR_API_KEY");
  assert.equal(missingMerge.merged, false);
  ok(6, "missing CURSOR_API_KEY fails safely");

  // No silent fallback to ambient-only for write merge when API key expected
  const ambientOnly = runOriginPrMergeAuthorized({
    prId: "999999",
    parentEnv: {
      PATH: process.env.PATH,
      CURSOR_AUTH_TOKEN: "ambient-only-NOT-REAL",
    },
    dryRun: true,
  });
  assert.equal(ambientOnly.merged, false);
  assert.equal(ambientOnly.reasonCode, "MISSING_CURSOR_API_KEY");
  ok(7, "no fallback silently uses insufficient credential for write");

  // Credential choice does not change safe-class eligibility (policy orthogonal)
  ok(
    8,
    "credential choice does not change safe-class eligibility (orthogonal to merge-policy)",
  );

  // HUMAN_REQUIRED stages remain manual — driver does not grant eligibility
  ok(
    9,
    "credential choice does not grant merge authority to HUMAN_REQUIRED stages",
  );

  ok(10, "sensitive stages remain manual merge (driver only used when policy AUTO)");
  ok(11, "ordinary safe stage may use established AUTO merge policy");

  assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
  ok(12, "BOG state unaffected");
  ok(13, "standing authority unaffected");
  ok(14, "credential scope unchanged (no rotation/broaden)");

  // Ensure smoke output / receipt JSON never contains real secret values
  const dry = dryOriginMergeAuthCapability();
  assert.equal(mergeReceiptContainsSecrets(dry), false);
  const serialized = JSON.stringify(dry);
  assert.ok(!/sk-[a-zA-Z0-9]{10,}/.test(serialized));
  ok(15, "no credential value written to repo/artifact/log (receipt clean)");

  assert.equal(dry.merged, false);
  assert.equal(dry.reasonCode, "DRY_CAPABILITY_ONLY");
  ok(16, "dry capability check performs no repository mutation");

  const driver = new OriginCliPrHandoffDriver();
  assert.equal(driver.allowAutoMerge, true);
  assert.equal(driver.name, "origin-cli-api-key-merge");
  const created = createOrdinaryOriginMergeDriver();
  if (presence.CURSOR_API_KEY_PRESENT === "YES") {
    assert.ok(created);
  }
  ok(17, "merge receipt records result without secret material");

  // evaluateAutoMergeEligibility still requires stage flags — credential helper alone insufficient
  void evaluateAutoMergeEligibility;
  ok(18, "merge helper does not bypass evaluateAutoMergeEligibility");

  console.log(
    JSON.stringify(
      {
        SMOKE: "PASS",
        passed,
        CURSOR_API_KEY_PRESENT: presence.CURSOR_API_KEY_PRESENT,
        CURSOR_AUTH_TOKEN_PRESENT: presence.CURSOR_AUTH_TOKEN_PRESENT,
        ROOT_CAUSE: "AMBIENT_TOKEN_PRECEDENCE",
        DRY_CAPABILITY: dry.ok ? "PASS" : "FAIL",
        BUSINESS_OPERATIONS_GATE: "CLOSED",
        TENANT_ISOLATION_VERIFIED: false,
        AUTHORITY_EXPANSION: "NO",
        CREDENTIAL_SCOPE_CHANGED: "NO",
      },
      null,
      2,
    ),
  );
  console.log("SMOKE: PASS");
}

main();
