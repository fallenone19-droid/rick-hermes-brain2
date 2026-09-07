/**
 * Service ownership / privilege inspection — Stage 3.
 */

import os from "node:os";

export type ServiceOwnershipReport = {
  inspectedAt: string;
  user: string;
  uid: number;
  gid: number;
  groups: string[];
  isRoot: boolean;
  flag?: "HIGH_RISK_RUNTIME_PRIVILEGE";
  owners: Array<{
    component: string;
    expectedUser: string;
    observed: string;
    notes: string;
  }>;
  leastPrivilegeMigration: string[];
};

export function inspectServiceOwnership(): ServiceOwnershipReport {
  const uid = typeof process.getuid === "function" ? process.getuid() : -1;
  const gid = typeof process.getgid === "function" ? process.getgid() : -1;
  const user = os.userInfo().username;
  const isRoot = uid === 0;
  const groups: string[] = [];
  try {
    // best-effort from env / os
    const gids = typeof process.getgroups === "function" ? process.getgroups() : [];
    for (const g of gids) groups.push(String(g));
  } catch {
    /* ignore */
  }

  return {
    inspectedAt: new Date().toISOString(),
    user,
    uid,
    gid,
    groups,
    isRoot,
    flag: isRoot ? "HIGH_RISK_RUNTIME_PRIVILEGE" : undefined,
    owners: [
      {
        component: "Rick UI / Next.js",
        expectedUser: "rick (or non-root deploy user)",
        observed: user,
        notes: isRoot
          ? "Running as root — migrate to dedicated service user"
          : "Non-root — acceptable for Stage 3 cloud agent",
      },
      {
        component: "Node runtime",
        expectedUser: "same as Rick",
        observed: user,
        notes: "In-process with Rick UI",
      },
      {
        component: "Ollama",
        expectedUser: "ollama or dedicated user",
        observed: "external process (not inspected if not running)",
        notes: "Must not run as root unnecessarily; bind loopback only",
      },
      {
        component: "Future workers",
        expectedUser: "rick-worker (restricted)",
        observed: "NOT DEPLOYED",
        notes: "Must use constrained-runner env filter + no provider secrets",
      },
    ],
    leastPrivilegeMigration: [
      "Create system user `rick` with home limited to app/.hermes paths",
      "chown -R rick:rick /path/to/rick-app and .hermes/memory",
      "chmod 700 dirs / 600 sensitive files",
      "Run systemd unit as User=rick Group=rick",
      "Do not switch identity blindly on live cloud agent without validation",
    ],
  };
}

/** Documented systemd hardening options — apply only after compatibility test. */
export const SYSTEMD_HARDENING_CANDIDATES = [
  "NoNewPrivileges=true",
  "PrivateTmp=true",
  "ProtectSystem=strict",
  "ProtectHome=read-only",
  "ReadWritePaths=/path/to/app /path/to/.hermes",
  "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6",
  "CapabilityBoundingSet=",
  "AmbientCapabilities=",
] as const;

export const AVOID_CAPABILITIES = [
  "CAP_NET_ADMIN",
  "CAP_SYS_ADMIN",
  "CAP_SYS_PTRACE",
] as const;
