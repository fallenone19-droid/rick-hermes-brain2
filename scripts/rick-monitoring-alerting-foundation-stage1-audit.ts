#!/usr/bin/env npx tsx
/**
 * Audit: rick-monitoring-alerting-foundation-stage1 (Stage 595).
 * File presence, denylist, BOG CLOSED, TENANT_ISOLATION_VERIFIED false,
 * CC read-only, no secrets in reports.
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
  ALL_MONITORING_EVENT_TYPES,
  auditMonitoringFoundation,
  buildFixtureMonitoringSnapshot,
  buildMonitoringReport,
  reportContainsSecrets,
  monitoringExposesLiveTransport,
  monitoringExposesFirewallMutation,
  monitoringOpensBog,
  monitoringConnectsToLocalRick,
  proveAuthorityBoundary,
  APPROVED_FACADE_EXPORTS,
  STAGE_ID,
} from "../src/lib/rick-monitoring-alerting-foundation";
import {
  monitoringMutationActionAllowed,
  MONITORING_MUTATION_CONTROLS_FORBIDDEN,
  buildMonitoringStatusView,
  buildMonitoringPlaceholderReport,
} from "../control-center/lib/monitoring-status.js";

const MOD = "src/lib/rick-monitoring-alerting-foundation";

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
    "events.ts",
    "severity.ts",
    "evidence.ts",
    "dedupe.ts",
    "alerts.ts",
    "history.ts",
    "fixtures.ts",
    "health.ts",
    "notify-boundary.ts",
    "authority-boundary.ts",
    "report.ts",
    "read-only-facade.ts",
    "index.ts",
  ];
  for (const f of requiredFiles) {
    assert.ok(fs.existsSync(path.join(MOD, f)), `missing ${f}`);
  }
  assert.ok(
    fs.existsSync(
      "scripts/rick-monitoring-alerting-foundation-stage1-smoke.ts",
    ),
  );
  assert.ok(
    fs.existsSync(
      "scripts/rick-monitoring-alerting-foundation-stage1-audit.ts",
    ),
  );
  assert.ok(
    fs.existsSync(
      "scripts/rick-monitoring-alerting-foundation-stage1-live-openai-review.ts",
    ),
  );
  assert.ok(fs.existsSync("control-center/lib/monitoring-status.js"));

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
    !/applyFirewallPlan\s*\(/.test(sourcesNoComments),
    "no applyFirewallPlan",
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
    !/net\.connect\s*\(|createServer\s*\(/.test(sourcesNoComments),
    "no live TCP listener/connect",
  );

  assert.ok(ALL_MONITORING_EVENT_TYPES.length >= 19);
  assert.ok(MUTATION_MODULE_DENYLIST.length >= 3);
  assert.ok(APPROVED_FACADE_EXPORTS.includes("auditMonitoringFoundation"));

  const audit = auditMonitoringFoundation();
  assert.equal(audit.ok, true);
  assert.equal(audit.businessOperationsGate, "CLOSED");
  assert.equal(audit.tenantIsolationVerified, false);
  assert.equal(audit.liveHealthCertifiedFromFixture, false);
  assert.equal(audit.liveTransport, false);
  assert.equal(audit.authorityExpansion, false);

  const proof = proveAuthorityBoundary("CRITICAL");
  assert.ok(Object.values(proof).every((v) => v === false));

  assert.equal(monitoringExposesLiveTransport(), false);
  assert.equal(monitoringExposesFirewallMutation(), false);
  assert.equal(monitoringOpensBog(), false);
  assert.equal(monitoringConnectsToLocalRick(), false);

  const snapshot = buildFixtureMonitoringSnapshot({ runId: "audit-595" });
  assert.equal(snapshot.health.liveHealthyCertified, false);
  assert.equal(snapshot.health.fixtureHealthyCertifiesLive, false);
  assert.equal(
    snapshot.report.authority.LIVE_HEALTH_CERTIFIED_FROM_FIXTURE,
    "NO",
  );
  assert.equal(snapshot.report.authority.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(snapshot.report.authority.TENANT_ISOLATION_VERIFIED, "NO");
  assert.equal(reportContainsSecrets(snapshot.report), false);

  const report = buildMonitoringReport({
    stageId: STAGE_ID,
    runId: "audit-595",
    health: snapshot.health,
    openAlertCount: 0,
    eventCount: 0,
  });
  assert.equal(reportContainsSecrets(report), false);
  assert.ok(
    !/"LIVE_HEALTH_CERTIFIED_FROM_FIXTURE"\s*:\s*"YES"/.test(
      JSON.stringify(report),
    ),
  );

  assert.equal(monitoringMutationActionAllowed("Open BOG From Alert"), false);
  assert.ok(MONITORING_MUTATION_CONTROLS_FORBIDDEN.length >= 6);
  const vm = buildMonitoringStatusView(buildMonitoringPlaceholderReport());
  assert.equal(vm.readOnly, true);
  assert.equal(vm.mutationControlsPresent, false);
  assert.equal(vm.postActionEndpoints.length, 0);
  assert.equal(vm.liveHealthyCertified, false);
  assert.equal(vm.authority.TENANT_ISOLATION_VERIFIED, "NO");

  const serverSrc = fs.readFileSync("control-center/server.js", "utf8");
  assert.ok(serverSrc.includes("/monitoring"));
  assert.ok(
    /MONITORING STATUS is read-only/.test(serverSrc) ||
      /monitoring[\s\S]{0,200}405/.test(serverSrc),
  );
  const layoutSrc = fs.readFileSync("control-center/lib/layout.js", "utf8");
  assert.ok(layoutSrc.includes('"/monitoring"'));

  // Must not import forbidden authority modules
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
        STAGE_595_STATUS: "PASS",
        STAGE_ID,
        BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
        TENANT_ISOLATION_VERIFIED: "NO",
        LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO",
        AUTHORITY_EXPANSION: "NO",
        CONTROL_CENTER_READ_ONLY: "PASS",
        DENYLIST: "PASS",
      },
      null,
      2,
    ),
  );
  console.log("rick-monitoring-alerting-foundation-stage1 audit PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
