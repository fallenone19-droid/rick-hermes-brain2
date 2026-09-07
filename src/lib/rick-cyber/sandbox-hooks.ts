/**
 * Coding sandbox network policy hooks (Stage 1 — prepare only).
 * Full coding sandbox is NOT built here.
 */
import type { SandboxNetworkMode, SandboxNetworkPolicy } from "@/lib/rick-cyber/types";

export const DEFAULT_SANDBOX_NETWORK: SandboxNetworkPolicy = {
  mode: "DENY",
};

export function sandboxAllowsHost(
  policy: SandboxNetworkPolicy,
  hostname: string,
  isApprovedProviderHost: boolean,
): boolean {
  switch (policy.mode) {
    case "DENY":
      return false;
    case "ALLOW_PROVIDER_ONLY":
      return isApprovedProviderHost;
    case "ALLOW_EXPLICIT_HOSTS":
      return (policy.explicitHosts ?? []).some(
        (h) => h.toLowerCase() === hostname.toLowerCase(),
      );
    default:
      return false;
  }
}

export function describeSandboxNetworkMode(mode: SandboxNetworkMode): string {
  switch (mode) {
    case "DENY":
      return "Sandbox network DENY — no outbound from code runner";
    case "ALLOW_PROVIDER_ONLY":
      return "Sandbox may reach approved provider hosts only";
    case "ALLOW_EXPLICIT_HOSTS":
      return "Sandbox may reach explicitly listed hosts only";
  }
}

/**
 * Stage 1: no shell network tools are exposed by Rick.
 * Documented for audits — child_process network bypass not available in app tools.
 */
export const SHELL_NETWORK_STATUS = {
  shellToolsExposed: false,
  curlWgetTools: false,
  rawSockets: false,
  note:
    "No child_process/curl/wget tools in Rick app. Future code_loop sandbox must default to network DENY.",
} as const;
