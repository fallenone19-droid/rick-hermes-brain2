#!/usr/bin/env npx tsx
/**
 * Audit: Cloud↔Local Secure Transport Stage 1 — CL-B verification foundation.
 * Zero live connectors. BOG CLOSED. Decision D NOT_AUTHORIZED. CL-C/D/E/F NOT_AUTHORIZED.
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
  ALL_TRANSPORT_DIMENSIONS,
  attestCloudLocalTransport,
  buildTransportReport,
  reportContainsSecrets,
  assertDependencyGraphIsolated,
  mayOverrideWith,
  buildEvidence,
  clBExposesLiveConnector,
  clBExposesArbitraryShellExecutor,
  clBMutatesNetworkOrCredentials,
  APPROVED_FACADE_EXPORTS,
  facadeReExportsMutationApis,
  liveReadOnlyPathCallsLoadOrCreate,
  publicApiExportsLoadOrCreateNodeIdentity,
  readExistingNodeIdentity,
  createIdentityAuthorizedOnLivePath,
  attemptSetLiveSecureTransportVerified,
} from "../src/lib/rick-cloud-local-secure-transport";
import {
  cloudLocalTransportMutationActionAllowed,
  CLOUD_LOCAL_TRANSPORT_MUTATION_CONTROLS_FORBIDDEN,
  buildCloudLocalTransportStatusView,
  buildCloudLocalTransportPlaceholderReport,
} from "../control-center/lib/cloud-local-transport-status.js";

const MOD = "src/lib/rick-cloud-local-secure-transport";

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
    "endpoint-identity.ts",
    "identity-readonly.ts",
    "evidence.ts",
    "status.ts",
    "envelope.ts",
    "protocol-version.ts",
    "command-classifier.ts",
    "authorization-boundary.ts",
    "replay-idempotency.ts",
    "session-fixture.ts",
    "fixture-transport.ts",
    "fixtures.ts",
    "inspect.ts",
    "report.ts",
    "read-only-facade.ts",
    "dependency-graph.ts",
    "index.ts",
  ];
  for (const f of requiredFiles) {
    assert.ok(fs.existsSync(path.join(MOD, f)), `missing ${f}`);
  }
  assert.ok(
    fs.existsSync("scripts/rick-cloud-local-secure-transport-stage1-smoke.ts"),
  );
  assert.ok(
    fs.existsSync("scripts/rick-cloud-local-secure-transport-stage1-audit.ts"),
  );
  assert.ok(
    fs.existsSync("control-center/lib/cloud-local-transport-status.js"),
  );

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
    !/loadOrCreateNodeIdentity\s*\(/.test(sourcesNoComments),
    "CL-B must not call loadOrCreateNodeIdentity",
  );
  assert.ok(
    !/net\.connect\s*\(|createServer\s*\(/.test(sourcesNoComments),
    "no live TCP listener/connect",
  );

  const graph = assertDependencyGraphIsolated();
  assert.equal(graph.ok, true, JSON.stringify(graph));
  assert.equal(facadeReExportsMutationApis(), false);
  assert.equal(liveReadOnlyPathCallsLoadOrCreate(), false);
  assert.equal(publicApiExportsLoadOrCreateNodeIdentity(), false);
  assert.equal(clBExposesLiveConnector(), false);
  assert.equal(clBExposesArbitraryShellExecutor(), false);
  assert.equal(clBMutatesNetworkOrCredentials(), false);
  assert.ok(APPROVED_FACADE_EXPORTS.includes("readExistingNodeIdentity"));
  assert.ok(MUTATION_MODULE_DENYLIST.length >= 3);
  assert.equal(ALL_TRANSPORT_DIMENSIONS.length, 18);

  assert.equal(createIdentityAuthorizedOnLivePath(), false);
  const id = await readExistingNodeIdentity();
  assert.equal(id.mode, "READ_EXISTING_IDENTITY");
  assert.equal(id.createdOrMutated, false);

  const wall = attemptSetLiveSecureTransportVerified("YES");
  assert.equal(wall.ok, false);
  assert.equal(wall.value, "NO");

  // Dimension-local precedence
  const a = buildEvidence({
    endpointId: "ep_a",
    endpointKind: "FIXTURE_ENDPOINT",
    dimension: "REPLAY_PROTECTION",
    source: "FIXTURE",
    summary: "old",
    observerEndpoint: "FIXTURE_ENDPOINT",
    observedAt: new Date(Date.now() - 1000).toISOString(),
  });
  const b = buildEvidence({
    endpointId: "ep_a",
    endpointKind: "FIXTURE_ENDPOINT",
    dimension: "REPLAY_PROTECTION",
    source: "DIRECT",
    summary: "new",
    observerEndpoint: "FIXTURE_ENDPOINT",
  });
  assert.equal(mayOverrideWith(b, a), true);

  const composite = await attestCloudLocalTransport({
    stageId: "rick-cloud-local-secure-transport-stage1",
    runId: "audit-run",
  });
  assert.equal(composite.dimensions.length, 18);
  assert.equal(composite.liveStatus.CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED, "NO");
  assert.equal(composite.liveStatus.SECURE_TRANSPORT_VERIFIED, "NO");
  assert.equal(
    composite.liveStatus.CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED,
    "NO",
  );
  assert.equal(composite.tenantIsolationVerified, false);
  assert.equal(
    composite.channelClassification,
    "EXTERNAL_SYNC_SECURITY_DEPENDENCY",
  );

  const report = await buildTransportReport({
    stageId: "rick-cloud-local-secure-transport-stage1",
  });
  assert.equal(report.authority.CL_A_DESIGN, "APPROVED");
  assert.equal(report.authority.CL_B_IMPLEMENTATION, "APPROVED");
  assert.equal(report.authority.CL_C_PERSISTENT_CONNECTION, "NOT_AUTHORIZED");
  assert.equal(report.authority.CL_D_NETWORK_TUNNEL_RELAY, "NOT_AUTHORIZED");
  assert.equal(report.authority.CL_E_REMOTE_EXECUTION, "NOT_AUTHORIZED");
  assert.equal(report.authority.CL_F_CREDENTIAL_MUTATION, "NOT_AUTHORIZED");
  assert.equal(report.authority.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(report.authority.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
  assert.equal(report.authority.TENANT_ISOLATION_VERIFIED, "NO");
  assert.equal(report.authority.AUTHORITY_EXPANSION, "NO");
  assert.equal(report.authority.CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED, "NO");
  assert.equal(report.authority.REAL_TRANSPORT_MUTATIONS_EXECUTED, "NO");
  assert.equal(reportContainsSecrets(report), false);

  const blob = JSON.stringify(report);
  // Match JSON field values only (notes may discuss the hard-wall without setting YES)
  assert.ok(
    !/"CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED"\s*:\s*"YES"/.test(blob),
  );
  assert.ok(!/"SECURE_TRANSPORT_VERIFIED"\s*:\s*"YES"/.test(blob));
  assert.ok(
    /"CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED"\s*:\s*"NO"/.test(blob),
  );

  assert.equal(cloudLocalTransportMutationActionAllowed("Connect Now"), false);
  assert.ok(CLOUD_LOCAL_TRANSPORT_MUTATION_CONTROLS_FORBIDDEN.length >= 8);
  const vm = buildCloudLocalTransportStatusView(
    buildCloudLocalTransportPlaceholderReport(),
  );
  assert.equal(vm.readOnly, true);
  assert.equal(vm.mutationControlsPresent, false);
  assert.equal(vm.postActionEndpoints.length, 0);
  assert.equal(vm.liveSecureTransportVerified, "NO");

  const serverSrc = fs.readFileSync("control-center/server.js", "utf8");
  assert.ok(serverSrc.includes("/cloud-local-transport"));
  assert.ok(
    /cloud-local-transport[\s\S]{0,200}405/.test(serverSrc) ||
      serverSrc.includes(
        "CLOUD ↔ LOCAL TRANSPORT STATUS is read-only — mutation methods not allowed",
      ),
  );

  console.log(
    JSON.stringify(
      {
        AUDIT: "PASS",
        CL_B_IMPLEMENTATION_STATUS: "PASS",
        CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
        CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO",
        BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
        LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
        TENANT_ISOLATION_VERIFIED: "NO",
        REAL_TRANSPORT_MUTATIONS_EXECUTED: "NO",
        DEPENDENCY_GRAPH_ISOLATION: graph.ok ? "PASS" : "FAIL",
        LIVE_IDENTITY_READ_ONLY: "PASS",
      },
      null,
      2,
    ),
  );
  console.log("rick-cloud-local-secure-transport-stage1 audit PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
