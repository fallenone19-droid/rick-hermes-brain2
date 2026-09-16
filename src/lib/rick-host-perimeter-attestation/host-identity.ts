/**
 * Host identity binding — segregate Cursor / Windows / Linux / cloud evidence.
 */
import { createHash } from "node:crypto";
import os from "node:os";
import type { HostIdentity, HostKind, Platform, RuntimeKind } from "./types";
import { detectHostEnvironmentReadOnly } from "./read-only-facade";

function hashId(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
}

export function classifyObserverHostKind(opts: {
  platform: Platform;
  runtimeKind: RuntimeKind;
  hostname: string;
}): HostKind {
  const hn = opts.hostname.toLowerCase();
  if (
    process.env.CURSOR_AGENT ||
    process.env.CURSOR_CLOUD ||
    /cursor/i.test(hn) ||
    opts.runtimeKind === "cloud_linux" ||
    opts.runtimeKind === "docker"
  ) {
    return "CURSOR_CLOUD_AGENT";
  }
  if (opts.platform === "windows" || opts.runtimeKind === "windows_native") {
    return "WINDOWS_LOCAL_RICK";
  }
  if (opts.platform === "linux" && opts.runtimeKind === "linux_vm") {
    return "DURABLE_LINUX_UBUNTU";
  }
  if (opts.platform === "linux") return "DURABLE_LINUX_UBUNTU";
  return "UNKNOWN_HOST";
}

export async function observeLocalHostIdentity(): Promise<HostIdentity> {
  const env = await detectHostEnvironmentReadOnly();
  const platform = env.platform as Platform;
  const runtimeKind = env.runtimeKind as RuntimeKind;
  const hostname = env.hostname || os.hostname();
  const hostKind = classifyObserverHostKind({
    platform,
    runtimeKind,
    hostname,
  });
  const hostId = hashId([
    hostKind,
    platform,
    runtimeKind,
    hostname,
    env.arch,
    String(env.isContainer),
  ]);
  return {
    hostKind,
    hostId: `host_${hostId}`,
    hostnameObserved: hostname.slice(0, 64),
    platform,
    runtimeKind,
    observedAt: new Date().toISOString(),
    observerRuntime: hostKind,
  };
}

/** Explicit identity for a non-local target that cannot be inspected here. */
export function externalOpsHostIdentity(
  target: HostKind,
  observer: HostIdentity,
): HostIdentity {
  return {
    hostKind: target,
    hostId: `ext_${target.toLowerCase()}_unverified`,
    platform: target === "WINDOWS_LOCAL_RICK" ? "windows" : "unknown",
    runtimeKind: target === "WINDOWS_LOCAL_RICK" ? "windows_native" : "unknown",
    observedAt: new Date().toISOString(),
    observerRuntime: observer.hostKind,
  };
}

export function cloudPerimeterIdentity(observer: HostIdentity): HostIdentity {
  return {
    hostKind: "CLOUD_PROVIDER_PERIMETER",
    hostId: `cloud_perimeter_${observer.hostId}`,
    platform: "unknown",
    runtimeKind: "unknown",
    observedAt: new Date().toISOString(),
    observerRuntime: observer.hostKind,
  };
}

/** Hard rule helpers for tests / aggregation. */
export function canCertifyTarget(
  evidenceHostKind: HostKind,
  claimedHostKind: HostKind,
): boolean {
  return evidenceHostKind === claimedHostKind;
}
