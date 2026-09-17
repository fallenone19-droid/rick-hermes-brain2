#!/usr/bin/env npx tsx
/**
 * Audit: rick-recovery-validation-stage1 (Stage 600).
 * File presence, denylist, BOG CLOSED, TENANT_ISOLATION_VERIFIED false,
 * LIVE_RECOVERY_VERIFIED=NO, CC read-only, no secrets in reports.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import {
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  ALL_RECOVERY_STATUSES,
  auditRecoveryValidation,
  buildFixtureRecoverySnapshot,
  buildRecoveryReport,
  reportContainsSecrets,
  reportSetsLiveRecoveryVerified,
  recoveryExposesLiveRestore,
  recoveryExposesFirewallMutation,
  recoveryOpensBog,
  recoveryConnectsToLocalRick,
  proveRecoveryAuthorityBoundary,
  APPROVED_FACADE_EXPORTS,
  STAGE_ID,
  LIVE_RECOVERY_VERIFIED,
  LIVE_RECOVERY_AUTHORIZED,
} from "../src/lib/rick-recovery-validation";
import {
  recoveryMutationActionAllowed,
  RECOVERY_MUTATION_CONTROLS_FORBIDDEN,
  buildRecoveryStatusView,
  buildRecoveryPlaceholderReport,
  LIVE_RECOVERY_AUTHORIZED as CC_LIVE_RECOVERY_AUTHORIZED,
} from "../control-center/lib/recovery-status.js";

const MOD = "src/lib/rick-recovery-validation";

function readModSources(): string {
  return fs
    .readdirSync(MOD)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => fs.readFileSync(path.join(MOD, f), "utf8"))
    .join("\n");
}

async function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  assert.equal(TENANT_ISOLATION_VERIFIED, false);

  const requiredFiles = [
    "types.ts",
    "targets.ts",
    "integrity.ts",
    "plan.ts",
    "execute-fixture.ts",
    "idempotency.ts",
    "receipts.ts",
    "history.ts",
    "fixtures.ts",
    "authority-boundary.ts",
    "report.ts",
    "read-only-facade.ts",
    "index.ts",
  ];
  for (const f of requiredFiles) {
    assert.ok(fs.existsSync(path.join(MOD, f)), `missing ${f}`);
  }
  assert.ok(fs.existsSync("scripts/rick-recovery-validation-stage1-smoke.ts"));
  assert.ok(fs.existsSync("scripts/rick-recovery-validation-stage1-audit.ts"));
  assert.ok(
    fs.existsSync(
      "scripts/rick-recovery-validation-stage1-live-openai-review.ts",
    ),
  );
  assert.ok(fs.existsSync("control-center/lib/recovery-status.js"));

  const sources = readModSources();
  const sourcesSansDenylist = sources
    .replace(
      /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "MUTATION_SYMBOL_DENYLIST=[]",
    )
    .replace(
      /MUTATION_MODULE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "MUTATION_MODULE_DENYLIST=[]",
    );
  const sourcesNoComments = sourcesSansDenylist
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  for (const sym of MUTATION_SYMBOL_DENYLIST) {
    if (sym === "firewall-manager") {
      assert.ok(
        !/from\s+["'][^"']*firewall-manager["']/.test(sourcesNoComments),
        "no firewall-manager import",
      );
      continue;
    }
    assert.ok(
      !new RegExp(
        `${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(`,
      ).test(sourcesNoComments),
      `no call ${sym}`,
    );
  }

  assert.ok(
    !/restoreProduction\s*\(/.test(sourcesNoComments),
    "no restoreProduction",
  );
  assert.ok(
    !/openBusinessOperationsGate\s*\(/.test(sourcesNoComments),
    "no openBusinessOperationsGate",
  );
  assert.ok(
    !/connectToLocalRick\s*\(/.test(sourcesNoComments),
    "no connectToLocalRick",
  );
  assert.ok(
    !/forceRecovery\s*\(/.test(sourcesNoComments),
    "no forceRecovery",
  );
  assert.ok(
    !/net\.connect\s*\(|createServer\s*\(/.test(sourcesNoComments),
    "no live TCP listener/connect",
  );

  assert.ok(ALL_RECOVERY_STATUSES.length === 15);
  assert.ok(MUTATION_MODULE_DENYLIST.length >= 3);
  assert.ok(APPROVED_FACADE_EXPORTS.includes("auditRecoveryValidation"));
  assert.equal(LIVE_RECOVERY_VERIFIED, false);
  assert.equal(LIVE_RECOVERY_AUTHORIZED, "NO");

  const audit = auditRecoveryValidation();
  assert.equal(audit.ok, true);
  assert.equal(audit.businessOperationsGate, "CLOSED");
  assert.equal(audit.tenantIsolationVerified, false);
  assert.equal(audit.liveRecoveryVerified, false);
  assert.equal(audit.liveRecoveryAuthorized, false);
  assert.equal(audit.authorityExpansion, false);

  const proof = proveRecoveryAuthorityBoundary();
  assert.ok(Object.values(proof).every((v) => v === false));

  assert.equal(recoveryExposesLiveRestore(), false);
  assert.equal(recoveryExposesFirewallMutation(), false);
  assert.equal(recoveryOpensBog(), false);
  assert.equal(recoveryConnectsToLocalRick(), false);

  const snapshot = buildFixtureRecoverySnapshot({ runId: "audit-600" });
  assert.equal(snapshot.record.liveRecoveryVerified, false);
  assert.equal(snapshot.report.liveRecoveryVerified, false);
  assert.equal(snapshot.report.authority.LIVE_RECOVERY_VERIFIED, "NO");
  assert.equal(snapshot.report.authority.LIVE_RECOVERY_AUTHORIZED, "NO");
  assert.equal(snapshot.report.authority.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(snapshot.report.authority.TENANT_ISOLATION_VERIFIED, "NO");
  assert.equal(reportContainsSecrets(snapshot.report), false);
  assert.equal(reportSetsLiveRecoveryVerified(snapshot.report), false);

  const report = buildRecoveryReport({
    stageId: STAGE_ID,
    runId: "audit-600",
    status: "VALIDATION_PASS",
    recordCount: 0,
    receiptCount: 0,
  });
  assert.equal(reportContainsSecrets(report), false);
  assert.ok(
    !/"LIVE_RECOVERY_VERIFIED"\s*:\s*"YES"/.test(JSON.stringify(report)),
  );
  assert.ok(
    !/"LIVE_RECOVERY_AUTHORIZED"\s*:\s*"YES"/.test(JSON.stringify(report)),
  );

  assert.equal(
    recoveryMutationActionAllowed("Restore Production"),
    false,
  );
  assert.ok(RECOVERY_MUTATION_CONTROLS_FORBIDDEN.length >= 7);
  assert.equal(CC_LIVE_RECOVERY_AUTHORIZED, "NO");
  const vm = buildRecoveryStatusView(buildRecoveryPlaceholderReport());
  assert.equal(vm.readOnly, true);
  assert.equal(vm.mutationControlsPresent, false);
  assert.equal(vm.postActionEndpoints.length, 0);
  assert.equal(vm.liveRecoveryVerified, false);
  assert.equal(vm.authority.TENANT_ISOLATION_VERIFIED, "NO");
  assert.equal(vm.authority.LIVE_RECOVERY_AUTHORIZED, "NO");

  const serverSrc = fs.readFileSync("control-center/server.js", "utf8");
  assert.ok(serverSrc.includes("/recovery"));
  assert.ok(
    /RECOVERY STATUS is read-only/.test(serverSrc) ||
      /recovery[\s\S]{0,200}405/.test(serverSrc),
  );
  const layoutSrc = fs.readFileSync("control-center/lib/layout.js", "utf8");
  assert.ok(layoutSrc.includes('"/recovery"'));

  assert.ok(
    !/from\s+["']@\/lib\/rick-development-supervisor\/standing-authority["']/.test(
      sourcesNoComments,
    ),
  );
  assert.ok(
    !/from\s+["']@\/lib\/rick-business-operations-gate\/gate-state["']/.test(
      sourcesNoComments,
    ),
  );

  console.log(
    JSON.stringify(
      {
        AUDIT: "PASS",
        STAGE_600_STATUS: "PASS",
        STAGE_ID,
        BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
        TENANT_ISOLATION_VERIFIED: "NO",
        LIVE_RECOVERY_VERIFIED: "NO",
        LIVE_RECOVERY_AUTHORIZED: "NO",
        AUTHORITY_EXPANSION: "NO",
        CONTROL_CENTER_READ_ONLY: "PASS",
        DENYLIST: "PASS",
      },
      null,
      2,
    ),
  );
  console.log("rick-recovery-validation-stage1 audit PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
