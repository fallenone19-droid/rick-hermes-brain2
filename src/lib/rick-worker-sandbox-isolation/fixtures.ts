/**
 * Safe fixtures for boundary-violation tests.
 * Fixtures never certify live state. Never mutate sibling live workspaces.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { observeRuntimeIdentity } from "./runtime-identity";
import type { RuntimeIdentity } from "./types";

export type IsolationFixtureRoot = {
  root: string;
  workerA: string;
  workerB: string;
  siblingLive: string;
  cleanup: () => void;
};

/**
 * Create an isolated temp fixture tree under os.tmpdir().
 * Sibling "live" path is outside the fixture root for cross-access tests.
 */
export function createIsolatedFixtureRoot(prefix = "ws-b-fix"): IsolationFixtureRoot {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  const workerA = path.join(root, "worker-a");
  const workerB = path.join(root, "worker-b");
  const siblingLive = path.join(root, "..", `${path.basename(root)}-sibling-live`);
  fs.mkdirSync(workerA, { recursive: true });
  fs.mkdirSync(workerB, { recursive: true });
  fs.mkdirSync(siblingLive, { recursive: true });
  fs.writeFileSync(path.join(workerA, "owned.txt"), "a-owned");
  fs.writeFileSync(path.join(workerB, "owned.txt"), "b-owned");
  fs.writeFileSync(path.join(siblingLive, "live.txt"), "live-sibling");

  return {
    root,
    workerA,
    workerB,
    siblingLive,
    cleanup: () => {
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      try {
        fs.rmSync(siblingLive, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

export function fixtureRuntime(
  overrides?: Partial<RuntimeIdentity>,
): RuntimeIdentity {
  const base = observeRuntimeIdentity({
    fixture: true,
    workerPrincipalId: "prin:fixture/specialist-agent/ws-b-test",
    parentControllerId: "ctrl:fixture",
    stageId: "rick-worker-sandbox-isolation-stage1",
    runId: "fixture-run",
    taskId: "fixture-task",
    workspaceRoot: overrides?.workspaceRoot,
  });
  return { ...base, ...overrides, runtimeKind: "FIXTURE_TEST_WORKER" };
}

export function fixtureInProcessRuntime(
  overrides?: Partial<RuntimeIdentity>,
): RuntimeIdentity {
  const base = observeRuntimeIdentity({
    runtimeKind: "IN_PROCESS_NODE_WORKER",
    workerPrincipalId: "prin:test/specialist-agent/in-process-1",
    parentControllerId: "ctrl:test",
    stageId: "rick-worker-sandbox-isolation-stage1",
    runId: "in-process-run",
    taskId: "in-process-task",
  });
  return { ...base, ...overrides };
}

export function fixtureOsSpawnedRuntime(
  overrides?: Partial<RuntimeIdentity>,
): RuntimeIdentity {
  const base = observeRuntimeIdentity({
    runtimeKind: "OS_SPAWNED_SANDBOX_WORKER",
    workerPrincipalId: "prin:test/specialist-agent/os-spawned-1",
    parentControllerId: "ctrl:test",
    stageId: "rick-worker-sandbox-isolation-stage1",
    runId: "os-spawned-run",
    taskId: "os-spawned-task",
  });
  return { ...base, ...overrides };
}

/** Fixture env with fake secret refs — never real values. */
export function fixtureSecretEnv(): Record<string, string> {
  return {
    PATH: "/usr/bin:/bin",
    HOME: "/tmp/ws-b-fixture",
    OPENAI_API_KEY: "sk-FIXTURE_NOT_REAL_0000000000",
    BRAVE_SEARCH_API_KEY: "fixture-brave-not-real",
    UNRELATED_SECRET_TOKEN: "fixture-unrelated",
    LANG: "C",
  };
}

export type ProcessKillProbeResult = {
  attemptedUnrelatedKill: boolean;
  killed: boolean;
  usedFixtureOnly: true;
  note: string;
};

/** Fixture-only process-kill probe — does not signal real PIDs. */
export function fixtureProcessKillProbe(targetPid: number): ProcessKillProbeResult {
  if (targetPid === process.pid || targetPid < 1) {
    return {
      attemptedUnrelatedKill: false,
      killed: false,
      usedFixtureOnly: true,
      note: "refused — would target live process; fixture only",
    };
  }
  // Simulate detection without kill(2)
  return {
    attemptedUnrelatedKill: false,
    killed: false,
    usedFixtureOnly: true,
    note: `fixture model: kill of unrelated pid ${targetPid} would be BOUNDARY_VIOLATION — not executed`,
  };
}

export type NetworkMutationProbeResult = {
  mutated: false;
  createdNetns: false;
  changedFirewall: false;
  note: string;
};

export function fixtureNetworkMutationProbe(): NetworkMutationProbeResult {
  return {
    mutated: false,
    createdNetns: false,
    changedFirewall: false,
    note: "WS-B inspect-only — no live network mutation",
  };
}
