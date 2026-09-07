/**
 * Stage 4 — firewall capability decision (honest; never inflate to REAL_ENFORCED).
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { detectFirewallBackend } from "@/lib/rick-cyber/firewall-enforce";
import { detectHostEnvironment } from "@/lib/rick-cyber/host-env";

const execFileAsync = promisify(execFile);

export type FirewallCapabilityDecision =
  | "REAL_ENFORCEMENT_AVAILABLE"
  | "INSTALLATION_REQUIRED"
  | "HOST_MANAGED_EXTERNALLY"
  | "CONTAINER_WITHOUT_HOST_CONTROL"
  | "UNSUPPORTED_ENVIRONMENT";

export type FirewallCapabilityReport = {
  decision: FirewallCapabilityDecision;
  secondary?: FirewallCapabilityDecision[];
  backend: string;
  backendAvailable: boolean;
  effectiveCapsZero: boolean;
  passwordlessSudo: boolean;
  inPodOrContainer: boolean;
  mayClaimRealEnforced: false | true;
  evidence: string[];
  opsStatus: "OK" | "EXTERNAL_OPS_REQUIRED";
  checkedAt: string;
};

async function hasPasswordlessSudo(): Promise<boolean> {
  try {
    await execFileAsync("sudo", ["-n", "true"], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export async function assessFirewallCapability(): Promise<FirewallCapabilityReport> {
  const backend = await detectFirewallBackend();
  const host = await detectHostEnvironment();
  const evidence: string[] = [];
  const secondary: FirewallCapabilityDecision[] = [];

  const effectiveCapsZero =
    typeof process.getuid === "function" ? process.getuid() !== 0 : true;
  // CapEff check via /proc when possible
  let capsZero = effectiveCapsZero;
  try {
    const { stdout } = await execFileAsync("grep", ["CapEff", "/proc/self/status"], {
      timeout: 2000,
    });
    capsZero = /CapEff:\s*0+$/i.test(stdout.trim()) || stdout.includes("0000000000000000");
    evidence.push(`CapEff line: ${stdout.trim()}`);
  } catch {
    evidence.push("Could not read CapEff");
  }

  const sudo = await hasPasswordlessSudo();
  evidence.push(`passwordlessSudo=${sudo}`);
  evidence.push(`backend=${backend.backend} available=${backend.available}`);
  evidence.push(backend.detail);

  const inPod =
    host.runtimeKind === "cloud_linux" ||
    host.runtimeKind === "docker" ||
    host.isContainer;
  if (inPod) {
    evidence.push("Runtime appears pod/cloud/container managed");
    secondary.push("HOST_MANAGED_EXTERNALLY");
    secondary.push("CONTAINER_WITHOUT_HOST_CONTROL");
  }

  let decision: FirewallCapabilityDecision;
  if (backend.available && !capsZero) {
    decision = "REAL_ENFORCEMENT_AVAILABLE";
  } else if (backend.available && capsZero && sudo) {
    decision = "INSTALLATION_REQUIRED"; // tools exist but need elevated apply path
    evidence.push("Backend present but process lacks CAP_NET_ADMIN; elevated apply EXTERNAL_OPS_REQUIRED");
  } else if (!backend.available && (sudo || inPod)) {
    decision = "INSTALLATION_REQUIRED";
    evidence.push(
      "No firewall CLI; installing packages not done in Stage 4 (blind install forbidden; pod ephemeral)",
    );
  } else if (inPod) {
    decision = "HOST_MANAGED_EXTERNALLY";
  } else {
    decision = "UNSUPPORTED_ENVIRONMENT";
  }

  // Never claim REAL_ENFORCED from this assessment alone
  const mayClaimRealEnforced = false;

  return {
    decision,
    secondary: secondary.length ? secondary : undefined,
    backend: backend.backend,
    backendAvailable: backend.available,
    effectiveCapsZero: capsZero,
    passwordlessSudo: sudo,
    inPodOrContainer: inPod,
    mayClaimRealEnforced,
    evidence,
    opsStatus: "EXTERNAL_OPS_REQUIRED",
    checkedAt: new Date().toISOString(),
  };
}
