/**
 * Host environment detection for Cyber Stage 2.
 */
import fs from "node:fs/promises";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type HostPlatform = "windows" | "linux" | "darwin" | "unknown";
export type HostRuntimeKind =
  | "windows_native"
  | "wsl"
  | "linux_vm"
  | "cloud_linux"
  | "docker"
  | "unknown";

export type HostEnvironmentReport = {
  platform: HostPlatform;
  runtimeKind: HostRuntimeKind;
  osRelease?: string;
  hostname: string;
  arch: string;
  isContainer: boolean;
  isWsl: boolean;
  hasUfw: boolean;
  hasNft: boolean;
  hasIptables: boolean;
  hasPowershell: boolean;
  notes: string[];
  detectedAt: string;
};

async function cmdExists(bin: string): Promise<boolean> {
  try {
    await execFileAsync("sh", ["-c", `command -v ${bin} >/dev/null 2>&1`]);
    return true;
  } catch {
    return false;
  }
}

async function readText(p: string): Promise<string | null> {
  try {
    return await fs.readFile(p, "utf8");
  } catch {
    return null;
  }
}

export async function detectHostEnvironment(): Promise<HostEnvironmentReport> {
  const notes: string[] = [];
  const platformRaw = os.platform();
  const platform: HostPlatform =
    platformRaw === "win32"
      ? "windows"
      : platformRaw === "linux"
        ? "linux"
        : platformRaw === "darwin"
          ? "darwin"
          : "unknown";

  const procVersion = (await readText("/proc/version")) ?? "";
  const isWsl = /microsoft|wsl/i.test(procVersion);
  const cgroup = (await readText("/proc/1/cgroup")) ?? "";
  const dockerEnv = await readText("/.dockerenv");
  const isContainer =
    dockerEnv != null || /docker|containerd|kubepods/i.test(cgroup);

  let runtimeKind: HostRuntimeKind = "unknown";
  if (platform === "windows") runtimeKind = "windows_native";
  else if (isWsl) runtimeKind = "wsl";
  else if (isContainer) runtimeKind = "docker";
  else if (platform === "linux") {
    if (
      process.env.CURSOR_AGENT ||
      process.env.CURSOR_CLOUD ||
      /cursor/i.test(os.hostname())
    ) {
      runtimeKind = "cloud_linux";
      notes.push("Detected Cursor cloud Linux agent environment");
    } else {
      runtimeKind = "linux_vm";
    }
  }

  const osReleaseRaw = await readText("/etc/os-release");
  const pretty =
    osReleaseRaw?.match(/^PRETTY_NAME="?([^"\n]+)"?/m)?.[1] ?? undefined;

  const [hasUfw, hasNft, hasIptables, hasPwsh, hasPowershellExe] =
    await Promise.all([
      cmdExists("ufw"),
      cmdExists("nft"),
      cmdExists("iptables"),
      cmdExists("pwsh"),
      cmdExists("powershell.exe"),
    ]);

  notes.push(
    "Michael primary host is Windows — Stage 2 prioritizes Windows Defender Firewall plans.",
  );
  notes.push(
    "OS firewall APPLY requires explicit approval; cloud agents refuse live apply unless RICK_FIREWALL_APPLY=1.",
  );

  return {
    platform,
    runtimeKind,
    osRelease: pretty,
    hostname: os.hostname(),
    arch: os.arch(),
    isContainer,
    isWsl,
    hasUfw,
    hasNft,
    hasIptables,
    hasPowershell: hasPwsh || hasPowershellExe,
    notes,
    detectedAt: new Date().toISOString(),
  };
}
