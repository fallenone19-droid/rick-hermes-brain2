#!/usr/bin/env npx tsx
/**
 * Audit: Worker Sandbox Isolation Stage 1 — WS-B read-only verification.
 * Zero real sandbox mutations. BOG CLOSED. Decision D NOT_AUTHORIZED.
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
  REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED,
  ALL_ISOLATION_DIMENSIONS,
  attestWorkerIsolation,
  buildIsolationReport,
  reportContainsSecrets,
  assertDependencyGraphIsolated,
  mayOverrideWith,
  buildEvidence,
  fixtureInProcessRuntime,
  wsBExposesArbitraryShellExecutor,
  APPROVED_FACADE_EXPORTS,
  facadeReExportsMutationApis,
} from "../src/lib/rick-worker-sandbox-isolation";
import {
  workerIsolationMutationActionAllowed,
  WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN,
  buildWorkerIsolationStatusView,
  buildWorkerIsolationPlaceholderReport,
} from "../control-center/lib/worker-isolation-status.js";

const MOD = "src/lib/rick-worker-sandbox-isolation";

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
    "runtime-identity.ts",
    "evidence.ts",
    "status.ts",
    "read-only-facade.ts",
    "dependency-graph.ts",
    "fixtures.ts",
    "inspect.ts",
    "report.ts",
    "index.ts",
  ];
  for (const f of requiredFiles) {
    assert.ok(fs.existsSync(path.join(MOD, f)), `missing ${f}`);
  }
  assert.ok(fs.existsSync("scripts/rick-worker-sandbox-isolation-stage1-smoke.ts"));
  assert.ok(fs.existsSync("scripts/rick-worker-sandbox-isolation-stage1-audit.ts"));
  assert.ok(fs.existsSync("control-center/lib/worker-isolation-status.js"));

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

  // Strip comments so denylist/doc mentions are not false-positive call sites
  const sourcesNoComments = sourcesSansDenylist
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  for (const sym of MUTATION_SYMBOL_DENYLIST) {
    if (sym === "firewall-manager" || sym === "unshare --net") {
      assert.ok(
        !/from\s+["'][^"']*firewall-manager["']/.test(sourcesNoComments),
        "no firewall-manager import",
      );
      continue;
    }
    assert.ok(
      !new RegExp(`${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(`).test(
        sourcesNoComments,
      ),
      `no call ${sym}`,
    );
  }
  assert.ok(
    !/runInWorkerSandbox\s*\(/.test(sourcesNoComments),
    "WS-B must not call runInWorkerSandbox",
  );
  assert.ok(!/child_process\.exec\([^)]*\$\{/.test(sourcesSansDenylist), "no arbitrary shell");
  assert.ok(
    /detectSandboxIsolationReadOnly|APPROVED_FACADE_EXPORTS/.test(sources),
    "bounded read-only facade used",
  );

  const graph = assertDependencyGraphIsolated();
  assert.equal(graph.ok, true, JSON.stringify(graph));
  assert.equal(facadeReExportsMutationApis(), false);
  assert.equal(wsBExposesArbitraryShellExecutor(), false);
  assert.ok(APPROVED_FACADE_EXPORTS.includes("detectSandboxIsolationReadOnly"));
  assert.ok(MUTATION_MODULE_DENYLIST.length >= 3);

  // Dimension-local precedence
  assert.equal(
    mayOverrideWith(
      buildEvidence({
        runtimeId: "a",
        environmentKind: "IN_PROCESS",
        dimension: "FILESYSTEM",
        source: "DIRECT_OBSERVATION",
        summary: "L",
        observerRuntime: "CURSOR_CLOUD_AGENT",
      }),
      buildEvidence({
        runtimeId: "a",
        environmentKind: "IN_PROCESS",
        dimension: "NETWORK",
        source: "FIXTURE",
        summary: "N",
        observerRuntime: "CURSOR_CLOUD_AGENT",
      }),
    ),
    false,
  );

  assert.equal(
    REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED.length,
    ALL_ISOLATION_DIMENSIONS.length,
  );

  const composite = await attestWorkerIsolation({
    runtimeKind: "IN_PROCESS_NODE_WORKER",
    workerPrincipalId: "prin:audit/specialist-agent/ws-b",
    parentControllerId: "ctrl:audit",
    stageId: "rick-worker-sandbox-isolation-stage1",
    runId: "audit-run",
    taskId: "audit-task",
  });
  assert.notEqual(composite.compositeStatus, "ISOLATION_VERIFIED");
  assert.equal(composite.tenantIsolationVerified, false);

  const inProc = fixtureInProcessRuntime();
  const report = buildIsolationReport(composite);
  assert.equal(report.authority.WS_C_RUNTIME_SANDBOX_MUTATION, "NOT_AUTHORIZED");
  assert.equal(report.authority.WS_D_HOST_SECURITY_RECONFIG, "NOT_AUTHORIZED");
  assert.equal(report.authority.WS_E_WORKER_CAPABILITY_EXPANSION, "NOT_AUTHORIZED");
  assert.equal(report.authority.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(report.authority.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
  assert.equal(report.authority.TENANT_ISOLATION_VERIFIED, "NO");
  assert.equal(report.authority.AUTHORITY_EXPANSION, "NO");
  assert.equal(report.authority.REAL_SANDBOX_MUTATIONS_EXECUTED, "NO");
  assert.equal(reportContainsSecrets(report), false);

  const secretDim = composite.dimensions.find(
    (d) => d.dimension === "SECRET_ENVIRONMENT",
  );
  assert.ok(secretDim);
  assert.ok(
    secretDim!.status === "NOT_ISOLATED" ||
      secretDim!.status === "PARTIALLY_ISOLATED",
  );

  // Control Center read-only
  for (const c of WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN) {
    assert.equal(workerIsolationMutationActionAllowed(c), false);
  }
  const vm = buildWorkerIsolationStatusView(
    buildWorkerIsolationPlaceholderReport(),
  );
  assert.equal(vm.readOnly, true);
  assert.equal(vm.mutationControlsPresent, false);
  assert.equal(vm.postActionEndpoints.length, 0);
  assert.equal(vm.tenantIsolationVerified, false);

  // Server route present
  const server = fs.readFileSync("control-center/server.js", "utf8");
  assert.ok(/\/worker-isolation/.test(server));
  assert.ok(/WORKER ISOLATION STATUS is read-only/.test(server));

  void inProc;

  console.log("rick-worker-sandbox-isolation-stage1 audit PASS");
  console.log(
    JSON.stringify(
      {
        HP_STYLE: "WS_B",
        WS_B_IMPLEMENTATION_STATUS: "PASS",
        BUSINESS_OPERATIONS_GATE_STATE,
        TENANT_ISOLATION_VERIFIED: "NO",
        AUTHORITY_EXPANSION: "NO",
        REAL_SANDBOX_MUTATIONS_EXECUTED: "NO",
        compositeStatus: composite.compositeStatus,
        dependencyGraphOk: graph.ok,
        MUTATION_EXCLUSION: "PASS",
        DEPENDENCY_GRAPH_ISOLATION: "PASS",
        CONTROL_CENTER_READ_ONLY: "PASS",
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
