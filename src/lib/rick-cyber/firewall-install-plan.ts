/**
 * Firewall install plan — Stage 5.
 * Do NOT silently install packages. Michael / host admin must authorize.
 */

export type FirewallInstallPlan = {
  code: "FIREWALL_INSTALL_REQUIRED";
  tool: "ufw" | "nftables" | "iptables";
  package: string;
  commands: string[];
  risk: string[];
  rollback: string[];
  expectedRules: string[];
  verification: string[];
  appliesTo: "production_ubuntu_host";
  notFor: "ephemeral_cursor_pod_without_approval";
};

export function getFirewallInstallPlan(): FirewallInstallPlan {
  return {
    code: "FIREWALL_INSTALL_REQUIRED",
    tool: "ufw",
    package: "ufw",
    commands: [
      "sudo apt-get update",
      "sudo apt-get install -y ufw",
      "sudo ufw default deny incoming",
      "sudo ufw default allow outgoing",
      "# Preserve admin path BEFORE enable — Cursor/SSH/control plane as applicable",
      "sudo ufw allow OpenSSH   # only if SSH is the admin path",
      "sudo ufw deny 3847/tcp",
      "sudo ufw deny 11434/tcp",
      "sudo ufw --force enable",
      "sudo ufw status verbose",
    ],
    risk: [
      "Enabling UFW without allowing the active admin path can lock out remote management",
      "Ephemeral Cursor pods may lose control-plane connectivity",
      "Changes may not persist across image rebuilds",
      "Cloud SG is still required as outer perimeter",
    ],
    rollback: [
      "sudo ufw disable",
      "sudo ufw reset",
      "# or restore from scripts/cybersecurity/generated/*-rollback.sh",
    ],
    expectedRules: [
      "default deny inbound",
      "3847/tcp denied from public",
      "11434/tcp denied from public",
      "admin path explicitly allowed",
    ],
    verification: [
      "sudo ufw status verbose | tee /tmp/rick-ufw-verify.txt",
      "ss -tlnp | grep -E '3847|11434'",
      "From external probe (outside VPC): connect to :3847 must fail",
      "Rick cyber_firewall_verify + enforcementState=REAL_ENFORCED only after OS confirms",
    ],
    appliesTo: "production_ubuntu_host",
    notFor: "ephemeral_cursor_pod_without_approval",
  };
}

export const MICHAEL_FIREWALL_ACTIONS = [
  "1. Review getFirewallInstallPlan() / Stage 5 report — do not run blind on Cursor agent.",
  "2. On durable Cloud Rick Ubuntu (or Local): install ufw OR nftables with approval.",
  "3. Confirm admin path (SSH CIDR / console) BEFORE enable.",
  "4. Apply deny 3847/11434 public; verify with ufw status + external probe.",
  "5. Record verification output; set enforcement REAL_ENFORCED only when OS matches.",
  "6. Attest cloud SG separately (no public 3847/11434).",
] as const;
