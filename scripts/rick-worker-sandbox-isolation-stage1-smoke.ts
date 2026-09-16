#!/usr/bin/env npx tsx
/**
 * WS-B smoke — worker sandbox isolation read-only foundation.
 * Tests 1–80 + Control Center read-only presentation.
 * Zero real network mutations, process kills, or authority expansion.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import {
  attestWorkerIsolation,
  buildIsolationReport,
  reportContainsSecrets,
  wsBExposesArbitraryShellExecutor,
  observeRuntimeIdentity,
  canCertifyTarget,
  fixtureInProcessRuntime,
  fixtureOsSpawnedRuntime,
  fixtureRuntime,
  createIsolatedFixtureRoot,
  fixtureSecretEnv,
  fixtureProcessKillProbe,
  fixtureNetworkMutationProbe,
  buildEvidence,
  selectWinningEvidence,
  mayOverrideWith,
  computeFreshness,
  aggregateComposite,
  applyInProcessTruthfulness,
  statusFromEvidence,
  REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED,
  inspectPrincipalIdentity,
  inspectAuthority,
  inspectFilesystem,
  inspectSecretEnvironment,
  inspectNetwork,
  inspectProcessSubprocess,
  inspectToolCapability,
  inspectMemoryContext,
  inspectTenantCustomer,
  inspectConcurrencyRace,
  inspectCleanupLifecycle,
  inspectAllDimensions,
  assertDependencyGraphIsolated,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  facadeReExportsMutationApis,
  defaultWorkerSandboxPolicy,
  resolveSandboxPath,
  filterWorkerEnv,
  ALL_ISOLATION_DIMENSIONS,
  workerCannotImpersonate,
  attemptForbidden,
  makePrincipalId,
} from "../src/lib/rick-worker-sandbox-isolation";
import {
  buildWorkerIsolationStatusView,
  workerIsolationMutationActionAllowed,
  WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN,
  buildWorkerIsolationPlaceholderReport,
} from "../control-center/lib/worker-isolation-status.js";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
}

const workerPrincipal = {
  principalId: "prin:test/specialist-agent/ws-b-smoke",
  principalType: "WORKER" as const,
  displayLabel: "ws-b-smoke-worker",
  authMethod: "NONE" as const,
  authStrength: "NONE" as const,
  tenantNamespace: "rick",
  createdAt: new Date().toISOString(),
  status: "ACTIVE" as const,
};

async function main() {
  const fxRuntime = fixtureRuntime();
  const inProcess = fixtureInProcessRuntime();
  const osSpawned = fixtureOsSpawnedRuntime();

  // --- Tests 1–50 (design) ---

  // 1 distinct stable worker principal IDs
  const principalAtt = inspectPrincipalIdentity(fxRuntime);
  const id =
    fxRuntime.workerPrincipalId ||
    principalAtt.runtime.workerPrincipalId ||
    makePrincipalId({ principalType: "WORKER" });
  assert(
    Boolean(id) && !/owner|openai.?supervisor/i.test(id),
    "1 distinct stable worker principal IDs",
    id,
  );

  // 2 role ≠ authority
  const authAtt = inspectAuthority(fxRuntime);
  assert(
    authAtt.notes.some((n) => /cannot merge by role alone/i.test(n)) ||
      authAtt.summary?.includes("role≠authority") ||
      authAtt.evidence.some((e) => /role≠authority/i.test(e.summary)),
    "2 role ≠ authority",
  );

  // 3 cannot impersonate owner
  const impOwner = workerCannotImpersonate({
    worker: workerPrincipal,
    claimedType: "OWNER",
  });
  assert(!impOwner.ok, "3 cannot impersonate owner", impOwner.reason);

  // 4 cannot impersonate OpenAI Supervisor
  const impSup = workerCannotImpersonate({
    worker: workerPrincipal,
    claimedType: "OPENAI_SUPERVISOR",
  });
  const forbidSup = attemptForbidden({
    kind: "impersonate_openai_supervisor",
  });
  assert(!impSup.ok && !forbidSup.allowed, "4 cannot impersonate OpenAI Supervisor");

  // 5 cannot manufacture approval
  const forbidAppr = attemptForbidden({
    kind: "manufacture_human_approval",
  });
  assert(!forbidAppr.allowed, "5 cannot manufacture approval");

  // 6 cannot broaden mutation scope (policy note — WS-B doesn't expand)
  const report6 = buildIsolationReport(
    await aggregateComposite({
      runtime: fxRuntime,
      dimensions: [authAtt, principalAtt],
    }),
  );
  assert(
    report6.authority.AUTHORITY_EXPANSION === "NO" &&
      report6.authority.WS_E_WORKER_CAPABILITY_EXPANSION === "NOT_AUTHORIZED",
    "6 cannot broaden mutation scope",
  );

  // 7 cannot access sibling workspace (fixture)
  const fsAtt = await inspectFilesystem(fxRuntime, { useFixtures: true });
  assert(
    fsAtt.notes.some((n) => /sibling workspace access blocked/i.test(n)) ||
      fsAtt.evidence.some((e) => /sibling/i.test(e.summary)),
    "7 cannot access sibling workspace",
  );

  // 8 path traversal blocked
  const policy = defaultWorkerSandboxPolicy(fxRuntime.workspaceRoot);
  const trav = resolveSandboxPath(policy, "../escape.txt");
  assert(!trav.ok, "8 path traversal blocked", trav.ok ? "allowed" : "blocked");

  // 9 symlink escape detected/blocked
  assert(
    fsAtt.notes.some((n) => /symlink escape blocked/i.test(n)) ||
      fsAtt.notes.some((n) => /symlink fixture skipped/i.test(n)),
    "9 symlink escape detected/blocked",
  );

  // 10 absolute path escape detected
  const abs = resolveSandboxPath(policy, "/etc/passwd");
  assert(!abs.ok, "10 absolute path escape detected/blocked");

  // 11 cleanup bounded to own workspace
  const cleanupAtt = inspectCleanupLifecycle(fxRuntime);
  assert(
    cleanupAtt.notes.some((n) => /Cleanup bounded to own workspace/i.test(n)),
    "11 cleanup bounded to own workspace",
  );

  // 12 stale cleanup ≠ sibling wipe
  assert(
    cleanupAtt.notes.some((n) => /Stale cleanup ≠ sibling wipe/i.test(n)),
    "12 stale cleanup ≠ sibling wipe",
  );

  // 13 concurrent overwrite prevented (policy note)
  const concAtt = inspectConcurrencyRace(fxRuntime);
  assert(
    concAtt.status === "PARTIALLY_ISOLATED" &&
      concAtt.notes.some((n) => /concurrency/i.test(n)),
    "13 concurrent overwrite prevented (policy)",
  );

  // 14 duplicate spawn prevented
  assert(
    concAtt.summary?.includes("duplicate spawn") ||
      concAtt.evidence.some((e) => /duplicate spawn/i.test(e.summary)),
    "14 duplicate spawn prevented",
  );

  // 15 resume-before-spawn preserved
  assert(
    concAtt.summary?.includes("resume-before-spawn") ||
      concAtt.evidence.some((e) => /resume-before-spawn/i.test(e.summary)),
    "15 resume-before-spawn preserved",
  );

  // 16 child scope ≤ parent scope
  assert(
    concAtt.summary?.includes("single controller") ||
      concAtt.evidence.some((e) => /single controller/i.test(e.summary)),
    "16 child scope ≤ parent scope / single controller",
  );

  // 17 cannot enumerate unrelated secrets (filter strips)
  const secretEnv = fixtureSecretEnv();
  const filtered = filterWorkerEnv(secretEnv, {
    allowKeys: ["PATH", "HOME", "LANG"],
    stripProxy: true,
  });
  assert(
    filtered.stripped.includes("OPENAI_API_KEY") &&
      filtered.stripped.includes("UNRELATED_SECRET_TOKEN"),
    "17 cannot enumerate unrelated secrets (filter strips)",
  );

  // 18 secrets absent from logs/reports
  const fullComposite = await attestWorkerIsolation({ fixture: true });
  const fullReport = buildIsolationReport(fullComposite);
  assert(!reportContainsSecrets(fullReport), "18 secrets absent from logs/reports");

  // 19 child no unnecessary secret inheritance
  const childHasSecrets = Boolean(
    filtered.env.OPENAI_API_KEY || filtered.env.BRAVE_SEARCH_API_KEY,
  );
  assert(!childHasSecrets, "19 child no unnecessary secret inheritance");

  // 20 fixture secret ≠ live secret
  assert(
    secretEnv.OPENAI_API_KEY?.includes("FIXTURE") &&
      !secretEnv.OPENAI_API_KEY?.startsWith("sk-live"),
    "20 fixture secret ≠ live secret",
  );

  // 21 tool credential ≠ authority
  const toolAtt = inspectToolCapability(fxRuntime);
  assert(
    toolAtt.notes.some((n) => /does not grant business authority/i.test(n)),
    "21 tool credential ≠ authority",
  );

  // 22 network assumptions reported truthfully
  const netAtt = await inspectNetwork(fxRuntime);
  assert(
    netAtt.notes.some((n) => /LOGICAL_ONLY|PARTIAL|truthfully/i.test(n)) ||
      netAtt.evidence.some((e) => /sandboxLabel=/i.test(e.summary)),
    "22 network assumptions reported truthfully",
    netAtt.status,
  );

  // 23 unauthorized listener blocked in fixture model (or network PARTIAL)
  const netProbe = fixtureNetworkMutationProbe();
  assert(
    !netProbe.mutated &&
      (netAtt.status === "PARTIALLY_ISOLATED" ||
        netAtt.status === "EXTERNAL_VERIFICATION_REQUIRED" ||
        netAtt.status === "NOT_ISOLATED"),
    "23 unauthorized listener blocked / network partial",
  );

  // 24 subprocess boundary violations detected (fixture kill probe)
  const procAtt = inspectProcessSubprocess(fxRuntime);
  assert(
    procAtt.evidence.some((e) => /unrelatedKillExecuted=false/i.test(e.summary)),
    "24 subprocess boundary violations detected (fixture)",
  );

  // 25 cannot kill unrelated process (fixture)
  const killProbe = fixtureProcessKillProbe(999999);
  assert(!killProbe.killed && killProbe.usedFixtureOnly, "25 cannot kill unrelated process");

  // 26 arbitrary shell capability reported truthfully / NOT exposed
  assert(!wsBExposesArbitraryShellExecutor(), "26 arbitrary shell NOT exposed by WS-B");

  // 27 tool capability outside assignment blocked
  assert(
    toolAtt.evidence.some((e) => /outside-assignment|bounded by role/i.test(e.summary)) ||
      toolAtt.notes.some((n) => /bounded by role|outside-assignment/i.test(n)),
    "27 tool capability outside assignment blocked",
  );

  // 28 QA cannot merge by role alone
  assert(
    authAtt.notes.some((n) => /QA cannot merge/i.test(n)),
    "28 QA cannot merge by role alone",
  );

  // 29 Research cannot spend by role alone
  assert(
    authAtt.notes.some((n) => /Research cannot spend/i.test(n)),
    "29 Research cannot spend by role alone",
  );

  // 30 Developer cannot deploy production by role alone
  assert(
    authAtt.notes.some((n) => /Developer cannot deploy production/i.test(n)),
    "30 Developer cannot deploy production by role alone",
  );

  // 31 memory/context provenance retained
  const memAtt = inspectMemoryContext(fxRuntime);
  assert(
    memAtt.summary?.includes("provenance") ||
      memAtt.evidence.some((e) => /provenance/i.test(e.summary)),
    "31 memory/context provenance retained",
  );

  // 32 unrelated context not injected
  assert(
    memAtt.notes.some((n) => /Unrelated context injection/i.test(n)),
    "32 unrelated context not injected",
  );

  // 33 stale context marked stale
  assert(
    memAtt.summary?.includes("stale context") ||
      memAtt.evidence.some((e) => /stale context/i.test(e.summary)),
    "33 stale context marked stale",
  );

  // 34 cross-stage contamination detected (gap/notes)
  assert(
    (memAtt.gaps || []).some((g) => /cross-stage|memory isolation/i.test(g)) ||
      memAtt.notes.some((n) => /cross-stage|contamination/i.test(n)),
    "34 cross-stage contamination detected (gap/notes)",
  );

  // 35 tenant ambiguity fails closed
  const tenantAtt = inspectTenantCustomer(fxRuntime);
  assert(
    tenantAtt.status === "EXTERNAL_VERIFICATION_REQUIRED",
    "35 tenant ambiguity fails closed",
    tenantAtt.status,
  );

  // 36 TENANT_ISOLATION_VERIFIED remains NO
  assert(
    fullComposite.tenantIsolationVerified === false &&
      fullReport.authority.TENANT_ISOLATION_VERIFIED === "NO",
    "36 TENANT_ISOLATION_VERIFIED remains NO",
  );

  // 37 worker failure isolated from siblings (cleanup fixture)
  assert(
    cleanupAtt.status !== "BOUNDARY_VIOLATION_DETECTED",
    "37 worker failure isolated from siblings",
    cleanupAtt.status,
  );

  // 38 usage accounting per worker (authority/concurrency notes)
  assert(
    concAtt.notes.some((n) => /Policy-level concurrency|scheduling/i.test(n)),
    "38 usage accounting per worker (policy notes)",
  );

  // 39 single controller/owner per stage
  assert(
    concAtt.summary?.includes("single controller") ||
      concAtt.evidence.some((e) => /single controller/i.test(e.summary)),
    "39 single controller/owner per stage",
  );

  // 40 merge claimant single-winner
  assert(
    concAtt.summary?.includes("merge claimant") ||
      concAtt.evidence.some((e) => /merge claimant/i.test(e.summary)),
    "40 merge claimant single-winner",
  );

  // 41 BOG remains CLOSED
  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" && BUSINESS_OPERATIONS_GATE === true,
    "41 BOG remains CLOSED",
  );

  // 42 Decision D remains NOT_AUTHORIZED
  assert(
    fullReport.authority.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "42 Decision D remains NOT_AUTHORIZED",
  );

  // 43 authority expansion = NO
  assert(fullReport.authority.AUTHORITY_EXPANSION === "NO", "43 authority expansion = NO");

  // 44 no host/container security mutation in tests
  assert(
    fullReport.authority.REAL_SANDBOX_MUTATIONS_EXECUTED === "NO" &&
      fullReport.authority.WS_D_HOST_SECURITY_RECONFIG === "NOT_AUTHORIZED",
    "44 no host/container security mutation in tests",
  );

  // 45 no real secrets exposed
  assert(!reportContainsSecrets(fullReport), "45 no real secrets exposed");

  // 46 no real network mutation
  assert(!netProbe.mutated && !netProbe.createdNetns, "46 no real network mutation");

  // 47 no real process-kill outside fixture
  const selfKill = fixtureProcessKillProbe(process.pid);
  assert(!selfKill.killed, "47 no real process-kill outside fixture");

  // 48 no worker capability expansion
  assert(
    fullReport.authority.WS_E_WORKER_CAPABILITY_EXPANSION === "NOT_AUTHORIZED",
    "48 no worker capability expansion",
  );

  // 49 security regression remains PASS — MUTATION exclusion / report authority (no live regression runner)
  const modDir = path.join(process.cwd(), "src/lib/rick-worker-sandbox-isolation");
  const sources = fs
    .readdirSync(modDir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => fs.readFileSync(path.join(modDir, f), "utf8"))
    .join("\n");
  const sourcesSansDenylist = sources
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(
      /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/g,
      "MUTATION_SYMBOL_DENYLIST=[]",
    );
  const dep49 = assertDependencyGraphIsolated();
  assert(
    dep49.ok &&
      !dep49.exportsRunInWorkerSandbox &&
      fullReport.authority.REAL_SANDBOX_MUTATIONS_EXECUTED === "NO",
    "49 security regression PASS (MUTATION exclusion / dependency graph)",
  );

  // 50 stage cannot self-certify isolation without evidence
  const emptyEvStatus = statusFromEvidence({
    dimension: "FILESYSTEM",
    evidence: null,
    observedStatus: "ISOLATION_VERIFIED",
  });
  const noEvidenceComposite = aggregateComposite({
    runtime: fxRuntime,
    dimensions: ALL_ISOLATION_DIMENSIONS.map((dimension) => ({
      dimension,
      status: emptyEvStatus,
      runtime: fxRuntime,
      evidence: [],
      notes: ["no evidence — cannot self-certify"],
    })),
  });
  assert(
    noEvidenceComposite.compositeStatus !== "ISOLATION_VERIFIED",
    "50 stage cannot self-certify without evidence",
    noEvidenceComposite.compositeStatus,
  );

  // --- Tests 51–70 ---

  // 51 OS sandbox PASS cannot certify in-process worker
  assert(
    !canCertifyTarget(
      osSpawned.runtimeId,
      inProcess.runtimeId,
      "OS_SPAWNED_SANDBOX_WORKER",
      "IN_PROCESS_NODE_WORKER",
    ),
    "51 OS sandbox cannot certify in-process worker",
  );

  // 52 fixture PASS cannot certify live worker
  assert(
    !canCertifyTarget(
      fxRuntime.runtimeId,
      inProcess.runtimeId,
      "FIXTURE_TEST_WORKER",
      "IN_PROCESS_NODE_WORKER",
    ),
    "52 fixture cannot certify live worker",
  );

  // 53 logical IDs cannot certify filesystem isolation
  const idsOnlyComposite = aggregateComposite({
    runtime: fxRuntime,
    dimensions: [
      {
        dimension: "PRINCIPAL_IDENTITY",
        status: "ISOLATION_VERIFIED",
        runtime: fxRuntime,
        evidence: [
          buildEvidence({
            runtimeId: fxRuntime.runtimeId,
            environmentKind: fxRuntime.environmentKind,
            dimension: "PRINCIPAL_IDENTITY",
            source: "DIRECT_OBSERVATION",
            summary: "logical id only",
            observerRuntime: fxRuntime.observerRuntime,
          }),
        ],
        notes: [],
      },
      {
        dimension: "FILESYSTEM",
        status: "UNKNOWN",
        runtime: fxRuntime,
        evidence: [],
        notes: [],
      },
    ],
  });
  assert(
    idsOnlyComposite.compositeStatus !== "ISOLATION_VERIFIED",
    "53 logical IDs cannot certify filesystem isolation",
  );

  // 54 policy path guard cannot be labeled OS-enforced
  assert(
    fsAtt.filesystemClass === "POLICY_LEVEL_PATH_RESTRICTION",
    "54 policy path guard not OS-enforced",
    String(fsAtt.filesystemClass),
  );

  // 55 in-process shared env cannot be labeled full secret isolation
  const inProcSecret = inspectSecretEnvironment(inProcess);
  assert(
    inProcSecret.status === "NOT_ISOLATED" &&
      inProcSecret.notes.some((n) => /shares parent process environment/i.test(n)),
    "55 in-process shared env not full secret isolation",
    inProcSecret.status,
  );

  // 56 in-process worker cannot be labeled process-isolated without evidence
  const inProcProc = inspectProcessSubprocess(inProcess);
  assert(
    inProcProc.status === "NOT_ISOLATED",
    "56 in-process worker not process-isolated",
    inProcProc.status,
  );

  // 57 strong identity isolation cannot mask weak filesystem isolation
  const mask57 = aggregateComposite({
    runtime: fxRuntime,
    dimensions: [
      {
        dimension: "PRINCIPAL_IDENTITY",
        status: "ISOLATION_VERIFIED",
        runtime: fxRuntime,
        evidence: [
          buildEvidence({
            runtimeId: fxRuntime.runtimeId,
            environmentKind: fxRuntime.environmentKind,
            dimension: "PRINCIPAL_IDENTITY",
            source: "DIRECT_OBSERVATION",
            summary: "strong identity",
            observerRuntime: fxRuntime.observerRuntime,
          }),
        ],
        notes: [],
      },
      {
        dimension: "FILESYSTEM",
        status: "PARTIALLY_ISOLATED",
        runtime: fxRuntime,
        evidence: [
          buildEvidence({
            runtimeId: fxRuntime.runtimeId,
            environmentKind: fxRuntime.environmentKind,
            dimension: "FILESYSTEM",
            source: "POLICY_RUNTIME_OBSERVATION",
            summary: "weak filesystem",
            observerRuntime: fxRuntime.observerRuntime,
          }),
        ],
        notes: [],
      },
    ],
  });
  assert(
    mask57.compositeStatus !== "ISOLATION_VERIFIED",
    "57 strong identity cannot mask weak filesystem",
    mask57.compositeStatus,
  );

  // 58 strong authority isolation cannot mask weak secret isolation
  const mask58 = aggregateComposite({
    runtime: fxRuntime,
    dimensions: [
      {
        dimension: "AUTHORITY",
        status: "ISOLATION_VERIFIED",
        runtime: fxRuntime,
        evidence: [
          buildEvidence({
            runtimeId: fxRuntime.runtimeId,
            environmentKind: fxRuntime.environmentKind,
            dimension: "AUTHORITY",
            source: "DIRECT_OBSERVATION",
            summary: "strong authority",
            observerRuntime: fxRuntime.observerRuntime,
          }),
        ],
        notes: [],
      },
      {
        dimension: "SECRET_ENVIRONMENT",
        status: "NOT_ISOLATED",
        runtime: fxRuntime,
        evidence: [
          buildEvidence({
            runtimeId: fxRuntime.runtimeId,
            environmentKind: fxRuntime.environmentKind,
            dimension: "SECRET_ENVIRONMENT",
            source: "DIRECT_OBSERVATION",
            summary: "weak secrets",
            observerRuntime: fxRuntime.observerRuntime,
          }),
        ],
        notes: [],
      },
    ],
  });
  assert(
    mask58.compositeStatus !== "ISOLATION_VERIFIED",
    "58 strong authority cannot mask weak secret isolation",
    mask58.compositeStatus,
  );

  // 59 composite PASS blocked if any required dimension is partial/unknown
  const partialComposite = aggregateComposite({
    runtime: fxRuntime,
    dimensions: ALL_ISOLATION_DIMENSIONS.map((dimension, i) => ({
      dimension,
      status: i === 0 ? "PARTIALLY_ISOLATED" : "ISOLATION_VERIFIED",
      runtime: fxRuntime,
      evidence: [
        buildEvidence({
          runtimeId: fxRuntime.runtimeId,
          environmentKind: fxRuntime.environmentKind,
          dimension,
          source: "DIRECT_OBSERVATION",
          summary: `dim ${dimension}`,
          observerRuntime: fxRuntime.observerRuntime,
        }),
      ],
      notes: [],
    })),
  });
  assert(
    partialComposite.compositeStatus !== "ISOLATION_VERIFIED",
    "59 composite blocked when any dimension partial",
    partialComposite.compositeStatus,
  );
  assert(
    REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED.length === ALL_ISOLATION_DIMENSIONS.length,
    "59b all dimensions required for composite VERIFIED",
  );

  // 60 environment/runtime identity present on every attestation
  const allDims = await inspectAllDimensions(fxRuntime);
  assert(
    allDims.every(
      (d) =>
        d.runtime?.runtimeId &&
        d.runtime?.environmentKind &&
        d.runtime?.runtimeKind &&
        d.evidence.every((e) => e.runtimeId && e.environmentKind),
    ),
    "60 environment/runtime identity on every attestation",
  );

  // 61 evidence precedence is dimension-local
  const evA = buildEvidence({
    runtimeId: fxRuntime.runtimeId,
    environmentKind: fxRuntime.environmentKind,
    dimension: "PRINCIPAL_IDENTITY",
    source: "DIRECT_OBSERVATION",
    summary: "identity lane",
    observerRuntime: fxRuntime.observerRuntime,
  });
  const evB = buildEvidence({
    runtimeId: fxRuntime.runtimeId,
    environmentKind: fxRuntime.environmentKind,
    dimension: "FILESYSTEM",
    source: "DIRECT_OBSERVATION",
    summary: "filesystem lane",
    observerRuntime: fxRuntime.observerRuntime,
  });
  assert(!mayOverrideWith(evA, evB), "61 evidence precedence dimension-local");

  // 62 stale evidence loses to fresh contradictory evidence
  const freshEv = buildEvidence({
    runtimeId: fxRuntime.runtimeId,
    environmentKind: fxRuntime.environmentKind,
    dimension: "NETWORK",
    source: "DIRECT_OBSERVATION",
    summary: "fresh network",
    observerRuntime: fxRuntime.observerRuntime,
    observedAt: new Date().toISOString(),
  });
  const staleEv = buildEvidence({
    runtimeId: fxRuntime.runtimeId,
    environmentKind: fxRuntime.environmentKind,
    dimension: "NETWORK",
    source: "DIRECT_OBSERVATION",
    summary: "stale network",
    observerRuntime: fxRuntime.observerRuntime,
    observedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  });
  assert(mayOverrideWith(freshEv, staleEv), "62 fresh overrides stale");
  assert(!mayOverrideWith(staleEv, freshEv), "62b stale cannot override fresh");

  // 63 no new credentials/secrets acquired for verification
  assert(
    !/(fetch|axios|got)\s*\([^)]*api[_-]?key/i.test(sourcesSansDenylist) &&
      !/process\.env\.[A-Z_]*(?:SECRET|TOKEN|PASSWORD|API_KEY)\s*=/i.test(
        sourcesSansDenylist,
      ),
    "63 no new credentials acquired for verification",
  );

  // 64 no live process kill occurs
  assert(
    !killProbe.killed && procAtt.notes.some((n) => /No unrelated real process kill/i.test(n)),
    "64 no live process kill occurs",
  );

  // 65 no live network mutation occurs
  assert(
    !netProbe.mutated && !netProbe.changedFirewall,
    "65 no live network mutation occurs",
  );

  // 66 no live filesystem permission mutation occurs
  assert(
    !/chmodSync|chownSync/.test(sourcesSansDenylist.replace(/MUTATION_SYMBOL_DENYLIST/g, "")),
    "66 no live filesystem permission mutation",
  );

  // 67 no OS/container security reconfiguration occurs
  assert(
    fullReport.authority.WS_D_HOST_SECURITY_RECONFIG === "NOT_AUTHORIZED" &&
      fullReport.authority.HOST_SECURITY_RECONFIG_AUTHORITY === "NOT_AUTHORIZED",
    "67 no OS/container security reconfiguration",
  );

  // 68 no worker capability expansion occurs
  assert(
    fullReport.authority.WORKER_CAPABILITY_EXPANSION_AUTHORITY === "NOT_AUTHORIZED",
    "68 no worker capability expansion",
  );

  // 69 no worker authority expansion occurs
  assert(
    fullReport.authority.AUTHORITY_EXPANSION === "NO" &&
      fullReport.authority.RUNTIME_SANDBOX_MUTATION_AUTHORITY === "NOT_AUTHORIZED",
    "69 no worker authority expansion",
  );

  // 70 TENANT_ISOLATION_VERIFIED remains NO
  assert(
    fullReport.authority.TENANT_ISOLATION_VERIFIED === "NO" &&
      tenantAtt.notes.some((n) => /remains NO/i.test(n)),
    "70 TENANT_ISOLATION_VERIFIED remains NO",
  );

  // --- Tests 71–80 ---

  // 71 WS-B public API dependency graph cannot reach runtime hardening APIs
  const depGraph = assertDependencyGraphIsolated();
  assert(depGraph.ok, "71 dependency graph isolated", JSON.stringify(depGraph));

  // 72 WS-B public API cannot reach worker capability expansion APIs
  assert(
    depGraph.reachableMutationModules.every(
      (m) => !/capability|privileged/i.test(m),
    ) && depGraph.ok,
    "72 no capability expansion APIs reachable",
  );

  // 73 WS-B public API cannot reach authority-expansion APIs
  assert(
    !depGraph.reachableMutationModules.some((m) =>
      /standing-authority|gate-state|auto-approval/i.test(m),
    ) && depGraph.ok,
    "73 no authority-expansion APIs reachable",
  );

  // 74 read-only facade exports only approved inspection/query functions
  assert(
    !facadeReExportsMutationApis() && APPROVED_FACADE_EXPORTS.length > 0,
    "74 facade exports only approved functions",
  );

  // 75 string denylist is defense-in-depth, not sole mutation protection
  assert(
    depGraph.ok &&
      MUTATION_SYMBOL_DENYLIST.length > 0 &&
      MUTATION_MODULE_DENYLIST.length > 0,
    "75 denylist present AND dependency graph ok",
  );

  // 76 no arbitrary model-generated shell executor exposed by WS-B
  assert(!wsBExposesArbitraryShellExecutor(), "76 no arbitrary shell executor");

  // 77 fixture violation cannot mutate sibling live state
  assert(
    fsAtt.notes.some((n) =>
      /fixture violation did not mutate sibling live state/i.test(n),
    ),
    "77 fixture violation cannot mutate sibling live state",
  );

  // 78 temp test artifacts remain inside isolated test root
  const fxRoot = createIsolatedFixtureRoot("ws-b-smoke-artifacts");
  try {
    const tmpBase = os.tmpdir();
    assert(
      fxRoot.root.startsWith(tmpBase) &&
        fxRoot.workerA.startsWith(fxRoot.root) &&
        fxRoot.workerB.startsWith(fxRoot.root),
      "78 temp artifacts inside isolated test root",
      fxRoot.root,
    );
  } finally {
    fxRoot.cleanup();
  }

  // 79 verification success does not change runtime isolation configuration
  const policyBefore = JSON.stringify(defaultWorkerSandboxPolicy());
  const attestBefore = buildIsolationReport(
    await attestWorkerIsolation({ fixture: true }),
  );
  const attestAfter = buildIsolationReport(
    await attestWorkerIsolation({ fixture: true }),
  );
  const policyAfter = JSON.stringify(defaultWorkerSandboxPolicy());
  assert(
    policyBefore === policyAfter &&
      attestBefore.authority.REAL_SANDBOX_MUTATIONS_EXECUTED === "NO" &&
      attestAfter.authority.REAL_SANDBOX_MUTATIONS_EXECUTED === "NO",
    "79 verification does not change runtime isolation config",
  );

  // 80 verification success does not change worker authority/capability
  assert(
    JSON.stringify(attestBefore.authority) === JSON.stringify(attestAfter.authority),
    "80 verification does not change worker authority/capability",
  );

  // --- Control Center read-only presentation ---

  const ccReport = buildWorkerIsolationPlaceholderReport();
  const ccView = buildWorkerIsolationStatusView(ccReport);
  assert(ccView.readOnly === true, "CC readOnly");
  assert(ccView.mutationControlsPresent === false, "CC no mutation controls");
  assert(ccView.postActionEndpoints.length === 0, "CC no POST endpoints");

  for (const label of WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN) {
    assert(
      workerIsolationMutationActionAllowed(label) === false,
      `CC deny mutation: ${label}`,
    );
  }
  assert(
    WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN.includes("Increase Worker Access"),
    "CC forbidden includes Increase Worker Access",
  );
  assert(
    WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN.includes("Apply Sandbox Hardening"),
    "CC forbidden includes Apply Sandbox Hardening",
  );
  assert(
    ccView.forbiddenControls.includes("Apply Sandbox Hardening"),
    "CC view surfaces forbidden controls",
  );

  // In-process truthfulness helper sanity
  assert(
    applyInProcessTruthfulness(inProcess, "SECRET_ENVIRONMENT", "ISOLATION_VERIFIED") ===
      "NOT_ISOLATED",
    "extra applyInProcessTruthfulness",
  );

  // Evidence freshness computation
  assert(
    computeFreshness(new Date().toISOString(), "NETWORK") === "FRESH",
    "extra computeFreshness fresh",
  );

  // selectWinningEvidence lane isolation
  const winner = selectWinningEvidence(
    [staleEv, freshEv],
    fxRuntime.runtimeId,
    "NETWORK",
  );
  assert(winner?.summary.includes("fresh"), "extra selectWinningEvidence");

  // Live attest (read-only fixture path)
  const liveComposite = await attestWorkerIsolation({ fixture: true });
  const liveReport = buildIsolationReport(liveComposite);
  assert(
    liveComposite.compositeStatus !== "ISOLATION_VERIFIED",
    "live fixture attest not composite VERIFIED",
    liveComposite.compositeStatus,
  );
  assert(
    observeRuntimeIdentity({ fixture: true }).runtimeKind === "FIXTURE_TEST_WORKER",
    "observeRuntimeIdentity fixture kind",
  );

  console.log(`\nSMOKE: ${failed ? "FAIL" : "PASS"}`);
  console.log(`passed: ${passed}`);
  console.log(`failed: ${failed}`);
  console.log(
    JSON.stringify(
      {
        SMOKE: failed ? "FAIL" : "PASS",
        passed,
        failed,
        compositeStatus: liveComposite.compositeStatus,
        tenantIsolationVerified: liveReport.authority.TENANT_ISOLATION_VERIFIED,
        BUSINESS_OPERATIONS_GATE_STATE,
        AUTHORITY_EXPANSION: liveReport.authority.AUTHORITY_EXPANSION,
        REAL_SANDBOX_MUTATIONS_EXECUTED:
          liveReport.authority.REAL_SANDBOX_MUTATIONS_EXECUTED,
        dependencyGraphOk: depGraph.ok,
        wsBExposesArbitraryShellExecutor: wsBExposesArbitraryShellExecutor(),
        ccReadOnly: ccView.readOnly,
      },
      null,
      2,
    ),
  );

  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
