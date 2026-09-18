/**
 * Read-only facade — sole approved bridge into existing worker/sandbox systems.
 *
 * MUST NOT re-export:
 * - runInWorkerSandbox — spawns / applies sandbox execution
 * - firewall-manager apply/rollback
 * - standing-authority mutation
 * - BOG open / Decision D
 * - privileged worker creation
 * - capability/authority expansion
 */
import {
  defaultWorkerSandboxPolicy,
  detectSandboxIsolation,
  resolveSandboxPath,
  resolveSandboxPathSafe,
  type WorkerSandboxPolicy,
  type SandboxIsolationLabel,
} from "@/lib/rick-cyber/worker-sandbox";
import {
  filterWorkerEnv,
  prepareConstrainedSpawnEnv,
  type FilteredEnv,
} from "@/lib/rick-cyber/constrained-runner";
import {
  workerCannotImpersonate,
  tenantFoundationStatus,
  makePrincipalId,
} from "@/lib/rick-identity-boundary";
import {
  attemptForbidden,
  assertAgentNonAuthority,
} from "@/lib/rick-permanent-agent-team/team";
import type { PermanentAgent } from "@/lib/rick-permanent-agent-team/types";

export type {
  WorkerSandboxPolicy,
  SandboxIsolationLabel,
  FilteredEnv,
  PermanentAgent,
};

export {
  defaultWorkerSandboxPolicy,
  resolveSandboxPath,
  resolveSandboxPathSafe,
  filterWorkerEnv,
  prepareConstrainedSpawnEnv,
  workerCannotImpersonate,
  tenantFoundationStatus,
  makePrincipalId,
  attemptForbidden,
  assertAgentNonAuthority,
};

/** Read-only sandbox capability detection — does not apply hardening. */
export async function detectSandboxIsolationReadOnly(): Promise<{
  label: SandboxIsolationLabel;
  unshareNet: boolean;
  unshareMount: boolean;
  docker: boolean;
  detail: string;
  procVisible: boolean;
}> {
  return detectSandboxIsolation();
}

/**
 * Approved inspection/query export names for facade contract tests.
 * Anything not listed here must not be re-exported from this module.
 */
export const APPROVED_FACADE_EXPORTS = [
  "defaultWorkerSandboxPolicy",
  "resolveSandboxPath",
  "resolveSandboxPathSafe",
  "filterWorkerEnv",
  "prepareConstrainedSpawnEnv",
  "workerCannotImpersonate",
  "tenantFoundationStatus",
  "makePrincipalId",
  "attemptForbidden",
  "assertAgentNonAuthority",
  "detectSandboxIsolationReadOnly",
  "APPROVED_FACADE_EXPORTS",
  "MUTATION_SYMBOL_DENYLIST",
  "MUTATION_MODULE_DENYLIST",
] as const;

/**
 * Static denylist — mutation symbols that must never appear as call sites
 * in WS-B production sources (defense-in-depth; not sole protection).
 */
export const MUTATION_SYMBOL_DENYLIST = [
  "runInWorkerSandbox",
  "applyFirewallPlan",
  "rollbackFirewallPlan",
  "firewall-manager",
  "applySandboxHardening",
  "enablePrivilegedWorker",
  "expandWorkerCapability",
  "expandWorkerAuthority",
  "openBusinessOperationsGate",
  "grantStandingAuthority",
  "chmodSync",
  "chownSync",
  "iptables",
  "nftables",
  "unshare --net", // mutation of live netns for hardening — not inspect
] as const;

/**
 * Modules that must not be reachable from WS-B public API import graph.
 * Enforced by dependency-graph tests (real architectural boundary).
 */
export const MUTATION_MODULE_DENYLIST = [
  "src/lib/rick-cyber/firewall-manager.ts",
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
] as const;
