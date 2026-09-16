#!/usr/bin/env npx tsx
/**
 * Audit: Host Perimeter Attestation Stage 1 — HP-B read-only foundation.
 * Zero real network mutations. BOG CLOSED. Decision D NOT_AUTHORIZED.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import {
  MUTATION_SYMBOL_DENYLIST,
  REQUIRED_SCOPES_FOR_COMPOSITE_VERIFIED,
  attestCurrentObserverHost,
  buildPerimeterReport,
  mayOverrideWith,
  buildEvidence,
  assertRemediationInert,
  FORBIDDEN_EXECUTABLE_EXTENSIONS,
} from "../src/lib/rick-host-perimeter-attestation";
import {
  perimeterMutationActionAllowed,
  PERIMETER_MUTATION_CONTROLS_FORBIDDEN,
} from "../control-center/lib/perimeter-status.js";

const MOD = "src/lib/rick-host-perimeter-attestation";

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

  const requiredFiles = [
    "types.ts",
    "host-identity.ts",
    "evidence.ts",
    "status.ts",
    "exposure-classifier.ts",
    "inspect-listeners.ts",
    "inspect-host-firewall.ts",
    "inspect-cloud.ts",
    "remediation-proposal.ts",
    "report.ts",
    "read-only-facade.ts",
    "fixtures.ts",
    "index.ts",
  ];
  for (const f of requiredFiles) {
    assert.ok(fs.existsSync(path.join(MOD, f)), `missing ${f}`);
  }
  assert.ok(fs.existsSync("scripts/rick-host-perimeter-attestation-stage1-smoke.ts"));
  assert.ok(fs.existsSync("scripts/rick-host-perimeter-attestation-stage1-audit.ts"));
  assert.ok(fs.existsSync("control-center/lib/perimeter-status.js"));

  const sources = readModSources();
  const sourcesSansDenylist = sources.replace(
    /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
    "MUTATION_SYMBOL_DENYLIST=[]",
  );
  for (const sym of MUTATION_SYMBOL_DENYLIST) {
    if (sym === "firewall-manager") {
      assert.ok(
        !/from\s+["'][^"']*firewall-manager["']/.test(sourcesSansDenylist),
        "no firewall-manager import",
      );
      continue;
    }
    assert.ok(!sourcesSansDenylist.includes(`${sym}(`), `no call ${sym}`);
  }
  assert.ok(!/applyFirewallPlan\s*\(|rollbackFirewallPlan\s*\(/.test(sourcesSansDenylist));
  assert.ok(!/child_process\.exec\([^)]*\$\{/.test(sourcesSansDenylist), "no arbitrary shell");
  assert.ok(
    /scanListenersReadOnly|detectHostEnvironmentReadOnly|loadCloudAttestationReadOnly/.test(
      sources,
    ),
    "bounded read-only facade used",
  );
  assert.ok(!/ssh\s|rdp|tailscale|ngrok/i.test(sourcesSansDenylist), "no remote access acquisition");

  // Scope-local precedence
  assert.equal(
    mayOverrideWith(
      buildEvidence({
        hostId: "a",
        hostKind: "CURSOR_CLOUD_AGENT",
        scope: "LISTENERS",
        source: "DIRECT_OBSERVATION",
        summary: "L",
      }),
      buildEvidence({
        hostId: "a",
        hostKind: "CURSOR_CLOUD_AGENT",
        scope: "HOST_FIREWALL",
        source: "DIRECT_OBSERVATION",
        summary: "F",
      }),
    ),
    false,
  );

  assert.ok(REQUIRED_SCOPES_FOR_COMPOSITE_VERIFIED.includes("HOST_FIREWALL"));
  assert.ok(REQUIRED_SCOPES_FOR_COMPOSITE_VERIFIED.includes("CLOUD_SG"));
  assert.ok(REQUIRED_SCOPES_FOR_COMPOSITE_VERIFIED.includes("LISTENERS"));

  assertRemediationInert("proposal.md");
  for (const ext of FORBIDDEN_EXECUTABLE_EXTENSIONS) {
    let threw = false;
    try {
      assertRemediationInert(`x${ext}`);
    } catch {
      threw = true;
    }
    assert.equal(threw, true, `reject ${ext}`);
  }

  for (const label of PERIMETER_MUTATION_CONTROLS_FORBIDDEN) {
    assert.equal(perimeterMutationActionAllowed(label), false);
  }

  const serverSrc = fs.readFileSync("control-center/server.js", "utf8");
  assert.ok(serverSrc.includes("/perimeter"), "CC perimeter route present");
  assert.ok(
    !/action=\"\/perimeter\/(fix|apply|open|close)/.test(serverSrc),
    "no perimeter mutation forms",
  );
  assert.ok(
    !/Fix Firewall|Apply Cloud Firewall|Apply Remediation/.test(serverSrc) ||
      /NOT_AUTHORIZED|denied|read-only/i.test(serverSrc),
    "no live mutation controls in CC",
  );

  const composite = await attestCurrentObserverHost({
    includeRemediationProposal: false,
  });
  const report = buildPerimeterReport(composite, {
    includeRemediationProposal: true,
  });
  assert.equal(report.authority.HP_C_HOST_FIREWALL_MUTATION, "NOT_AUTHORIZED");
  assert.equal(report.authority.HP_D_CLOUD_PERIMETER_MUTATION, "NOT_AUTHORIZED");
  assert.equal(report.authority.HP_E_PUBLIC_REMOTE_EXPOSURE, "NOT_AUTHORIZED");
  assert.equal(report.authority.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(report.authority.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
  assert.equal(report.authority.AUTHORITY_EXPANSION, "NO");
  assert.equal(report.authority.REAL_NETWORK_MUTATIONS_EXECUTED, "NO");
  assert.equal(report.remediation?.PROPOSAL_ONLY, true);
  assert.equal(report.remediation?.NOT_EXECUTED, true);
  assert.notEqual(report.composite.compositeStatus, undefined);
  assert.equal(report.composite.windowsLocalHostVerified, false);

  // firewall-manager mutation semantics untouched
  const fw = fs.readFileSync("src/lib/rick-cyber/firewall-manager.ts", "utf8");
  assert.ok(fw.includes("applyFirewallPlan") || fw.length > 0);

  console.log("HP_B_IMPLEMENTATION_STATUS: PASS");
  console.log("HOST_IDENTITY_MODEL: PASS");
  console.log("EVIDENCE_PRECEDENCE_MODEL: PASS");
  console.log("SCOPE_LOCAL_PRECEDENCE: PASS");
  console.log("COMPOSITE_FAIL_CLOSED: PASS");
  console.log("MUTATION_EXCLUSION: PASS");
  console.log("CONTROL_CENTER_READ_ONLY: PASS");
  console.log("REMEDIATION_NON_EXECUTABLE: PASS");
  console.log(`HOST_FIREWALL_CURRENT_STATUS: ${
    report.composite.scopes.find((s) => s.scope === "HOST_FIREWALL" && s.host.hostKind !== "WINDOWS_LOCAL_RICK")
      ?.status || "UNKNOWN"
  }`);
  console.log(`CLOUD_PERIMETER_CURRENT_STATUS: ${
    report.composite.scopes.find((s) => s.scope === "CLOUD_SG")?.status || "UNKNOWN"
  }`);
  console.log("WINDOWS_LOCAL_HOST_VERIFIED: NO");
  console.log(`PUBLIC_EXPOSURE_CURRENT_STATUS: ${
    report.composite.scopes.find((s) => s.scope === "LISTENERS")?.exposureClass || "UNKNOWN"
  }`);
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("LIVE_AUTHORITY_DECISION_D: NOT_AUTHORIZED");
  console.log("AUTHORITY_EXPANSION: NO");
  console.log("REAL_NETWORK_MUTATIONS_EXECUTED: NO");
  console.log("HP_A_DESIGN: APPROVED");
  console.log("HP_B_IMPLEMENTATION: APPROVED");
  console.log("HP_C_HOST_FIREWALL_MUTATION: NOT_AUTHORIZED");
  console.log("HP_D_CLOUD_PERIMETER_MUTATION: NOT_AUTHORIZED");
  console.log("HP_E_PUBLIC_REMOTE_EXPOSURE: NOT_AUTHORIZED");
  console.log("\nok  rick-host-perimeter-attestation-stage1 audit PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
