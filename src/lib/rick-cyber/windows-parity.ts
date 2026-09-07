/**
 * Windows Local Rick parity notes — documentation module (not executed on Ubuntu).
 */
export const WINDOWS_PARITY_GAPS = {
  firewall: {
    cloudUbuntu: "ufw/nft/iptables path; currently FIREWALL_NOT_ENFORCED on Cursor pod",
    localWindows: "Windows Defender Firewall plans (Stage 2) — do not mutate from cloud agent",
    gap: "REAL_ENFORCED must be verified separately on Michael's Windows host with approval",
  },
  sandbox: {
    cloudUbuntu: "PARTIAL_ISOLATION via unshare netns + path/env/timeout",
    localWindowsRecommended: [
      "Windows Sandbox",
      "Hyper-V VM",
      "WSL2 isolated worker distro",
      "Docker Desktop",
      "Restricted Windows account",
      "Job Objects / AppContainer where practical",
    ],
    gap: "Windows sandbox not implemented in this cloud Stage 4 run",
  },
  transport: {
    shared: "Obsidian vault EXTERNAL_SYNC_SECURITY_DEPENDENCY",
    prefer: "Tailscale / WireGuard / private VPN for any direct sockets",
  },
} as const;
