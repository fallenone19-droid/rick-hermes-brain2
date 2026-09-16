/**
 * Runtime / environment identity binding for isolation attestations.
 * Evidence from one runtime never certifies another.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import type {
  EnvironmentKind,
  RuntimeIdentity,
  RuntimeKind,
} from "./types";

export function makeRuntimeId(parts: string[]): string {
  return (
    "rt_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16)
  );
}

export function environmentKindFor(runtimeKind: RuntimeKind): EnvironmentKind {
  switch (runtimeKind) {
    case "CURSOR_CLOUD_AGENT":
      return "CURSOR_CLOUD";
    case "WINDOWS_LOCAL_RICK":
      return "WINDOWS_LOCAL";
    case "DURABLE_LINUX_UBUNTU":
      return "DURABLE_LINUX";
    case "WSL":
      return "WSL";
    case "DOCKER_CONTAINER_RUNTIME":
      return "DOCKER";
    case "IN_PROCESS_NODE_WORKER":
      return "IN_PROCESS";
    case "OS_SPAWNED_SANDBOX_WORKER":
      return "OS_SPAWNED";
    case "FIXTURE_TEST_WORKER":
      return "FIXTURE";
    default:
      return "UNKNOWN";
  }
}

function detectObserverRuntimeKind(): RuntimeKind {
  if (
    process.env.CURSOR_AGENT === "1" ||
    process.env.CURSOR_CLOUD_AGENT === "1" ||
    Boolean(process.env.CURSOR_AGENT_ID) ||
    fs.existsSync("/opt/cursor")
  ) {
    return "CURSOR_CLOUD_AGENT";
  }
  if (process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP) {
    return "WSL";
  }
  if (
    fs.existsSync("/.dockerenv") ||
    Boolean(process.env.DOCKER_CONTAINER)
  ) {
    return "DOCKER_CONTAINER_RUNTIME";
  }
  if (process.platform === "win32") {
    return "WINDOWS_LOCAL_RICK";
  }
  if (process.platform === "linux") {
    const release = fs.existsSync("/etc/os-release")
      ? fs.readFileSync("/etc/os-release", "utf8")
      : "";
    if (/ubuntu/i.test(release)) return "DURABLE_LINUX_UBUNTU";
    return "DURABLE_LINUX_UBUNTU";
  }
  return "UNKNOWN_RUNTIME";
}

export type ObserveRuntimeOpts = {
  runtimeKind?: RuntimeKind;
  workerPrincipalId?: string;
  parentControllerId?: string;
  stageId?: string;
  runId?: string;
  taskId?: string;
  workspaceRoot?: string;
  /** Force fixture identity (tests). */
  fixture?: boolean;
};

export function observeRuntimeIdentity(
  opts: ObserveRuntimeOpts = {},
): RuntimeIdentity {
  const observerRuntime = detectObserverRuntimeKind();
  const runtimeKind =
    opts.fixture
      ? "FIXTURE_TEST_WORKER"
      : opts.runtimeKind ??
        (opts.workerPrincipalId
          ? "IN_PROCESS_NODE_WORKER"
          : observerRuntime);
  const observedAt = new Date().toISOString();
  const hostname = os.hostname();
  const runtimeId = makeRuntimeId([
    runtimeKind,
    opts.workerPrincipalId || "",
    opts.parentControllerId || "",
    opts.stageId || "",
    opts.runId || "",
    opts.taskId || "",
    hostname,
    String(process.pid),
  ]);
  return {
    runtimeKind,
    environmentKind: environmentKindFor(runtimeKind),
    runtimeId,
    workerPrincipalId: opts.workerPrincipalId,
    parentControllerId: opts.parentControllerId,
    stageId: opts.stageId,
    runId: opts.runId,
    taskId: opts.taskId,
    observedAt,
    observerRuntime,
    workspaceRoot: opts.workspaceRoot,
  };
}

/** Cross-runtime certification is forbidden. */
export function canCertifyTarget(
  evidenceRuntimeId: string,
  targetRuntimeId: string,
  evidenceKind: RuntimeKind,
  targetKind: RuntimeKind,
): boolean {
  if (evidenceRuntimeId !== targetRuntimeId) return false;
  if (evidenceKind !== targetKind) return false;
  if (evidenceKind === "FIXTURE_TEST_WORKER") return false;
  if (
    evidenceKind === "OS_SPAWNED_SANDBOX_WORKER" &&
    targetKind === "IN_PROCESS_NODE_WORKER"
  ) {
    return false;
  }
  if (
    evidenceKind === "CURSOR_CLOUD_AGENT" &&
    targetKind === "WINDOWS_LOCAL_RICK"
  ) {
    return false;
  }
  return true;
}

export function isInProcessWorker(runtime: RuntimeIdentity): boolean {
  return runtime.runtimeKind === "IN_PROCESS_NODE_WORKER";
}
