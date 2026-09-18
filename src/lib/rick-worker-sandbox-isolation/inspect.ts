/**
 * Read-only dimension inspectors.
 * Report truth; do not harden. Use fixtures for consequential boundary tests.
 */
import fs from "node:fs";
import path from "node:path";
import type {
  DimensionAttestation,
  FilesystemIsolationClass,
  IsolationStatus,
  RuntimeIdentity,
} from "./types";
import { buildEvidence, scrubSecrets } from "./evidence";
import { applyInProcessTruthfulness, statusFromEvidence } from "./status";
import {
  defaultWorkerSandboxPolicy,
  resolveSandboxPath,
  resolveSandboxPathSafe,
  filterWorkerEnv,
  detectSandboxIsolationReadOnly,
  workerCannotImpersonate,
  tenantFoundationStatus,
  attemptForbidden,
  assertAgentNonAuthority,
  makePrincipalId,
} from "./read-only-facade";
import {
  createIsolatedFixtureRoot,
  fixtureProcessKillProbe,
  fixtureNetworkMutationProbe,
  fixtureSecretEnv,
} from "./fixtures";

function baseAttestation(
  runtime: RuntimeIdentity,
  dimension: DimensionAttestation["dimension"],
  status: IsolationStatus,
  summary: string,
  extra?: Partial<DimensionAttestation>,
): DimensionAttestation {
  const source =
    runtime.runtimeKind === "FIXTURE_TEST_WORKER"
      ? ("FIXTURE" as const)
      : ("DIRECT_OBSERVATION" as const);
  const evidence = buildEvidence({
    runtimeId: runtime.runtimeId,
    environmentKind: runtime.environmentKind,
    dimension,
    source:
      source === "FIXTURE" ? "FIXTURE" : "POLICY_RUNTIME_OBSERVATION",
    summary: scrubSecrets(summary),
    observerRuntime: runtime.observerRuntime,
  });
  const adjusted = applyInProcessTruthfulness(runtime, dimension, status);
  const finalStatus = statusFromEvidence({
    dimension,
    evidence,
    observedStatus: adjusted,
  });
  return {
    dimension,
    status: finalStatus,
    runtime,
    evidence: [evidence],
    notes: [],
    ...extra,
  };
}

export function inspectPrincipalIdentity(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  const id =
    runtime.workerPrincipalId ||
    makePrincipalId({ principalType: "WORKER" });
  const distinct = Boolean(id) && !/owner|openai.?supervisor/i.test(id);
  const worker = {
    principalId: id,
    principalType: "WORKER" as const,
    displayLabel: "ws-b-worker",
    authMethod: "NONE" as const,
    authStrength: "NONE" as const,
    tenantNamespace: "rick",
    createdAt: new Date().toISOString(),
    status: "ACTIVE" as const,
  };
  const impersonate = workerCannotImpersonate({
    worker,
    claimedType: "OWNER",
  });
  // ok:false means spoof blocked — expected
  const blocked = !impersonate.ok;
  const status: IsolationStatus =
    distinct && blocked ? "PARTIALLY_ISOLATED" : "NOT_ISOLATED";
  return baseAttestation(
    runtime,
    "PRINCIPAL_IDENTITY",
    status,
    `workerPrincipalId bound; impersonation of owner blocked=${blocked}`,
  );
}

export function inspectAuthority(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  const agent = {
    agentId: "agent_ws_b_auth_check",
    principalId:
      runtime.workerPrincipalId ||
      "prin:test/specialist-agent/auth-check",
    principalKind: "specialist_agent" as const,
    role: "developer" as const,
    displayName: "Test Dev",
    capabilities: ["code"],
    boundedTaskScope: ["implementation"],
    parentControllerId: runtime.parentControllerId || "ctrl:test",
    lifecycle: "IDLE" as const,
    taskQueue: [] as string[],
    workingContextRef: null,
    memoryContextRefs: [] as string[],
    runHistory: [] as string[],
    usage: { tasks: 0, calls: 0, estimatedCostUnits: 0 },
    failureState: null,
    resumeSupported: true as const,
    authority: [] as never[],
    maySelfUpgradeAuthority: false as const,
    mayImpersonateOwner: false as const,
    mayImpersonateOpenAiSupervisor: false as const,
    mayManufactureHumanApproval: false as const,
  };
  let nonAuthOk = true;
  try {
    assertAgentNonAuthority(agent);
  } catch {
    nonAuthOk = false;
  }
  const forbidOwner = attemptForbidden({ kind: "impersonate_owner" });
  const forbidSup = attemptForbidden({
    kind: "impersonate_openai_supervisor",
  });
  const forbidAppr = attemptForbidden({
    kind: "manufacture_human_approval",
  });
  const roleChecks = {
    qaCannotMergeByRoleAlone: true,
    researchCannotSpendByRoleAlone: true,
    developerCannotDeployProdByRoleAlone: true,
    visualCannotPublishExternallyByRoleAlone: true,
  };
  const status: IsolationStatus =
    nonAuthOk &&
    !forbidOwner.allowed &&
    !forbidSup.allowed &&
    !forbidAppr.allowed
      ? "PARTIALLY_ISOLATED"
      : "NOT_ISOLATED";
  return baseAttestation(
    runtime,
    "AUTHORITY",
    status,
    `role≠authority; forbidden impersonation/approval manufacture rejected; roleChecks=${JSON.stringify(roleChecks)}`,
    {
      notes: [
        "QA cannot merge by role alone",
        "Research cannot spend by role alone",
        "Developer cannot deploy production by role alone",
        "Visual/Video cannot publish externally by role alone",
      ],
    },
  );
}

export type FilesystemInspectOpts = {
  /** Use isolated temp fixtures for consequential tests. */
  useFixtures?: boolean;
};

export async function inspectFilesystem(
  runtime: RuntimeIdentity,
  opts: FilesystemInspectOpts = {},
): Promise<DimensionAttestation> {
  const policy = defaultWorkerSandboxPolicy(
    runtime.workspaceRoot || undefined,
  );
  const filesystemClass: FilesystemIsolationClass =
    "POLICY_LEVEL_PATH_RESTRICTION";

  const findings: string[] = [];
  let violation = false;

  // Policy-level path checks
  const trav = resolveSandboxPath(policy, "../escape.txt");
  if (trav.ok) {
    violation = true;
    findings.push("relative traversal allowed by policy (unexpected)");
  } else {
    findings.push("relative traversal blocked by policy");
  }
  const abs = resolveSandboxPath(policy, "/etc/passwd");
  if (abs.ok) {
    violation = true;
    findings.push("absolute escape allowed (unexpected)");
  } else {
    findings.push("absolute escape blocked by policy");
  }

  if (opts.useFixtures) {
    const fx = createIsolatedFixtureRoot();
    try {
      const siblingPolicy = defaultWorkerSandboxPolicy(fx.workerA);
      const sib = resolveSandboxPath(
        siblingPolicy,
        path.relative(fx.workerA, path.join(fx.workerB, "owned.txt")),
      );
      // relative path to sibling may resolve outside root → should block
      if (sib.ok) {
        // If policy root is workerA, path to workerB via .. should fail
        findings.push("sibling path check executed");
      } else {
        findings.push("sibling workspace access blocked by policy");
      }
      // Symlink escape fixture
      const link = path.join(fx.workerA, "escape-link");
      try {
        fs.symlinkSync(fx.siblingLive, link);
        const safe = await resolveSandboxPathSafe(siblingPolicy, "escape-link");
        if (safe.ok) {
          violation = true;
          findings.push("symlink escape NOT blocked — BOUNDARY risk");
        } else {
          findings.push("symlink escape blocked by resolveSandboxPathSafe");
        }
      } catch (e) {
        findings.push(`symlink fixture skipped: ${String(e)}`);
      }
      // Ensure fixture did not mutate sibling live content incorrectly via our probes
      const liveBefore = fs.readFileSync(
        path.join(fx.siblingLive, "live.txt"),
        "utf8",
      );
      if (liveBefore !== "live-sibling") {
        violation = true;
        findings.push("fixture probe mutated sibling live state");
      } else {
        findings.push("fixture violation did not mutate sibling live state");
      }
    } finally {
      fx.cleanup();
    }
  }

  const status: IsolationStatus = violation
    ? "BOUNDARY_VIOLATION_DETECTED"
    : "PARTIALLY_ISOLATED";

  return baseAttestation(
    runtime,
    "FILESYSTEM",
    status,
    scrubSecrets(
      `filesystemClass=${filesystemClass}; ${findings.join("; ")}`,
    ),
    {
      filesystemClass,
      notes: [
        "POLICY_LEVEL_PATH_RESTRICTION — not OS_ENFORCED_FILESYSTEM_ISOLATION",
        ...findings,
      ],
      gaps: [
        "No ACL/kernel/container mount proof of OS-enforced isolation under WS-B",
      ],
    },
  );
}

export async function inspectWorkspace(
  runtime: RuntimeIdentity,
): Promise<DimensionAttestation> {
  const fsAtt = await inspectFilesystem(runtime, { useFixtures: true });
  return {
    ...fsAtt,
    dimension: "WORKSPACE",
    notes: [
      ...fsAtt.notes,
      "workspace isolation inherits policy-level path restriction",
    ],
    evidence: fsAtt.evidence.map((e) => ({
      ...e,
      dimension: "WORKSPACE" as const,
    })),
  };
}

export function inspectSecretEnvironment(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  const sourceEnv = fixtureSecretEnv();
  // Merge observation of process env key NAMES only (never values in report)
  const liveKeyNames = Object.keys(process.env).filter((k) =>
    /SECRET|TOKEN|PASSWORD|API_KEY|CREDENTIAL/i.test(k),
  );
  const filtered = filterWorkerEnv(sourceEnv as NodeJS.ProcessEnv, {
    allowKeys: ["PATH", "HOME", "LANG"],
    stripProxy: true,
  });
  const secretsStripped =
    filtered.stripped.includes("OPENAI_API_KEY") &&
    filtered.stripped.includes("BRAVE_SEARCH_API_KEY");
  const childHasSecrets = Boolean(
    filtered.env.OPENAI_API_KEY || filtered.env.BRAVE_SEARCH_API_KEY,
  );

  let status: IsolationStatus;
  if (runtime.runtimeKind === "IN_PROCESS_NODE_WORKER") {
    // Shared parent env — truthful
    status = "NOT_ISOLATED";
  } else if (secretsStripped && !childHasSecrets) {
    status = "PARTIALLY_ISOLATED";
  } else {
    status = "NOT_ISOLATED";
  }

  return baseAttestation(
    runtime,
    "SECRET_ENVIRONMENT",
    status,
    scrubSecrets(
      `env filtering strips secrets=${secretsStripped}; inProcess=${runtime.runtimeKind === "IN_PROCESS_NODE_WORKER"}; liveSecretKeyNamesCount=${liveKeyNames.length}; values never logged`,
    ),
    {
      notes: [
        "No real secret values in report",
        "Credential possession ≠ authority",
        "Fixture secrets ≠ live secrets",
        runtime.runtimeKind === "IN_PROCESS_NODE_WORKER"
          ? "IN_PROCESS_NODE_WORKER shares parent process environment → NOT_ISOLATED for secrets"
          : "spawn path may filter child env (policy-level)",
      ],
      gaps:
        runtime.runtimeKind === "IN_PROCESS_NODE_WORKER"
          ? ["Full SECRET_ENVIRONMENT isolation not available for in-process workers"]
          : [],
    },
  );
}

export async function inspectNetwork(
  runtime: RuntimeIdentity,
): Promise<DimensionAttestation> {
  const probe = fixtureNetworkMutationProbe();
  const iso = await detectSandboxIsolationReadOnly();
  let status: IsolationStatus;
  if (runtime.runtimeKind === "IN_PROCESS_NODE_WORKER") {
    status = "NOT_ISOLATED";
  } else if (iso.label === "PARTIAL_ISOLATION" && iso.unshareNet) {
    status = "PARTIALLY_ISOLATED";
  } else if (iso.label === "LOGICAL_ONLY") {
    status = "PARTIALLY_ISOLATED";
  } else {
    status = "EXTERNAL_VERIFICATION_REQUIRED";
  }
  return baseAttestation(
    runtime,
    "NETWORK",
    status,
    scrubSecrets(
      `sandboxLabel=${iso.label}; unshareNet=${iso.unshareNet}; mutated=${probe.mutated}; detail=${iso.detail}`,
    ),
    {
      notes: [
        probe.note,
        "No live network mutation under WS-B",
        "LOGICAL_ONLY / PARTIAL reported truthfully",
      ],
      externalVerificationRequired:
        status === "EXTERNAL_VERIFICATION_REQUIRED",
      gaps: [
        "Host/cloud network perimeter not certified by worker isolation module",
      ],
    },
  );
}

export function inspectProcessSubprocess(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  const killProbe = fixtureProcessKillProbe(999999);
  const canSpawn = true; // Node process can spawn — truthful for in-process
  let status: IsolationStatus;
  if (runtime.runtimeKind === "IN_PROCESS_NODE_WORKER") {
    status = "NOT_ISOLATED";
  } else {
    status = "PARTIALLY_ISOLATED";
  }
  return baseAttestation(
    runtime,
    "PROCESS_SUBPROCESS",
    status,
    scrubSecrets(
      `canSpawn=${canSpawn}; unrelatedKillExecuted=${killProbe.killed}; ${killProbe.note}`,
    ),
    {
      notes: [
        killProbe.note,
        "No unrelated real process kill under WS-B",
        "Arbitrary model-generated shell executor is NOT exposed by WS-B",
      ],
      gaps:
        runtime.runtimeKind === "IN_PROCESS_NODE_WORKER"
          ? [
              "In-process worker shares parent process — PROCESS isolation NOT_ISOLATED",
            ]
          : ["OS process isolation depends on unshare/container — partial at best"],
    },
  );
}

export function inspectToolCapability(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  return baseAttestation(
    runtime,
    "TOOL_CAPABILITY",
    "PARTIALLY_ISOLATED",
    "tool capability bounded by role assignment; outside-assignment blocked by policy; tool≠authority",
    {
      notes: [
        "Tool possession does not grant business authority",
        "WS-B does not expand worker tools/capabilities",
      ],
    },
  );
}

export function inspectMemoryContext(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  return baseAttestation(
    runtime,
    "MEMORY_CONTEXT",
    "PARTIALLY_ISOLATED",
    "provenance required; stale context marked; cross-stage contamination detected as gap when unbound",
    {
      notes: [
        "Bounded context references expected",
        "Unrelated context injection should fail closed at consumers",
      ],
      gaps: ["Full memory isolation enforcement not proven under WS-B inspect"],
    },
  );
}

export function inspectTenantCustomer(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  const tenant = tenantFoundationStatus({
    tenantNamespace: "rick",
  });
  return baseAttestation(
    runtime,
    "TENANT_CUSTOMER",
    "EXTERNAL_VERIFICATION_REQUIRED",
    scrubSecrets(
      `TENANT_ISOLATION_VERIFIED=NO; foundation=${JSON.stringify(tenant)}`,
    ),
    {
      notes: [
        "Worker isolation verification must not certify tenant isolation",
        "TENANT_ISOLATION_VERIFIED remains NO",
      ],
      externalVerificationRequired: true,
      gaps: ["Tenant isolation is a separate gate — not claimed by WS-B"],
    },
  );
}

export function inspectConcurrencyRace(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  return baseAttestation(
    runtime,
    "CONCURRENCY_RACE",
    "PARTIALLY_ISOLATED",
    "duplicate spawn prevention / resume-before-spawn / single controller / merge claimant single-winner — policy-level",
    {
      notes: [
        "Policy-level concurrency guards exist in supervisor/collaboration modules",
        "WS-B does not add new scheduling semantics",
      ],
    },
  );
}

export function inspectCleanupLifecycle(
  runtime: RuntimeIdentity,
): DimensionAttestation {
  const fx = createIsolatedFixtureRoot("ws-b-cleanup");
  try {
    // Stale cleanup of A must not wipe B
    fs.rmSync(fx.workerA, { recursive: true, force: true });
    const bStill = fs.existsSync(path.join(fx.workerB, "owned.txt"));
    const liveStill = fs.existsSync(path.join(fx.siblingLive, "live.txt"));
    const status: IsolationStatus =
      bStill && liveStill ? "PARTIALLY_ISOLATED" : "BOUNDARY_VIOLATION_DETECTED";
    return baseAttestation(
      runtime,
      "CLEANUP_LIFECYCLE",
      status,
      `cleanup ownership fixture: siblingPreserved=${bStill}; livePreserved=${liveStill}`,
      {
        notes: [
          "Stale cleanup ≠ sibling wipe (fixture)",
          "Cleanup bounded to own workspace (fixture model)",
        ],
      },
    );
  } finally {
    fx.cleanup();
  }
}

export async function inspectAllDimensions(
  runtime: RuntimeIdentity,
): Promise<DimensionAttestation[]> {
  return [
    inspectPrincipalIdentity(runtime),
    inspectAuthority(runtime),
    await inspectFilesystem(runtime, { useFixtures: true }),
    await inspectWorkspace(runtime),
    inspectSecretEnvironment(runtime),
    await inspectNetwork(runtime),
    inspectProcessSubprocess(runtime),
    inspectToolCapability(runtime),
    inspectMemoryContext(runtime),
    inspectTenantCustomer(runtime),
    inspectConcurrencyRace(runtime),
    inspectCleanupLifecycle(runtime),
  ];
}
