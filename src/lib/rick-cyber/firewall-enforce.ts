/**
 * Stage 3 — detect firewall backend, lockout safety, expected posture, drift.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { detectHostEnvironment } from "@/lib/rick-cyber/host-env";
import {
  scanLocalListeners,
  APPROVED_PORTS,
  type ExposureScanReport,
} from "@/lib/rick-cyber/ports";
import type {
  ExpectedFirewallPosture,
  FirewallBackend,
  FirewallDriftReport,
  FirewallEnforcementState,
} from "@/lib/rick-cyber/firewall-enforce-types";

const execFileAsync = promisify(execFile);
const POSTURE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-firewall-expected.json",
);
const ENFORCE_STATE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-firewall-enforcement.json",
);

async function cmdExists(bin: string): Promise<boolean> {
  try {
    await execFileAsync("sh", ["-c", `command -v ${bin} >/dev/null 2>&1`]);
    return true;
  } catch {
    return false;
  }
}

export async function detectFirewallBackend(): Promise<{
  backend: FirewallBackend;
  available: boolean;
  detail: string;
}> {
  const env = await detectHostEnvironment();
  if (env.platform === "windows") {
    return {
      backend: "windows_defender",
      available: env.hasPowershell,
      detail: "Windows Defender Firewall (PowerShell NetFirewallRule)",
    };
  }
  if (await cmdExists("ufw")) {
    return { backend: "ufw", available: true, detail: "ufw present" };
  }
  if (await cmdExists("nft")) {
    return { backend: "nftables", available: true, detail: "nftables present" };
  }
  if (await cmdExists("iptables")) {
    return { backend: "iptables", available: true, detail: "iptables present" };
  }
  return {
    backend: "none",
    available: false,
    detail:
      "No host firewall CLI (ufw/nft/iptables). Cloud SG = EXTERNAL_OPS_VERIFICATION_REQUIRED.",
  };
}

export type LockoutCheck = {
  ok: boolean;
  code?: "FIREWALL_LOCKOUT_RISK";
  reason: string;
  sshListening: boolean;
  adminPath: string;
};

/** Abort apply if rules would block active SSH admin path. */
export async function checkFirewallLockoutSafety(): Promise<LockoutCheck> {
  const exposure = await scanLocalListeners();
  const ssh = exposure.sockets.find((s) => s.port === 22);
  if (ssh) {
    // If we would blanket-block without preserving SSH — abort
    return {
      ok: false,
      code: "FIREWALL_LOCKOUT_RISK",
      reason:
        "SSH is listening — refusing blanket inbound deny without explicit SSH allow for current admin path.",
      sshListening: true,
      adminPath: `tcp/${ssh.localAddress}:22`,
    };
  }
  return {
    ok: true,
    reason:
      "No SSH listener detected; Cursor control-plane is admin path for this cloud agent.",
    sshListening: false,
    adminPath: "cursor_control_plane",
  };
}

export async function loadExpectedFirewallPosture(): Promise<ExpectedFirewallPosture | null> {
  try {
    const raw = await fs.readFile(POSTURE_PATH, "utf8");
    return JSON.parse(raw) as ExpectedFirewallPosture;
  } catch {
    return null;
  }
}

export async function saveExpectedFirewallPosture(
  posture: ExpectedFirewallPosture,
): Promise<void> {
  await fs.mkdir(path.dirname(POSTURE_PATH), { recursive: true, mode: 0o700 });
  await fs.writeFile(POSTURE_PATH, `${JSON.stringify(posture, null, 2)}\n`, {
    mode: 0o600,
  });
  try {
    await fs.chmod(POSTURE_PATH, 0o600);
  } catch {
    /* ignore */
  }
}

export async function defaultExpectedPosture(planId?: string): Promise<ExpectedFirewallPosture> {
  return {
    version: 1,
    rickPort: 3847,
    ollamaPort: 11434,
    rickBind: "loopback",
    ollamaBind: "loopback",
    inboundDefault: "deny_rick_ports_externally",
    updatedAt: new Date().toISOString(),
    planId,
  };
}

export type StoredEnforcement = {
  state: FirewallEnforcementState;
  backend: FirewallBackend;
  updatedAt: string;
  note: string;
  lastPlanId?: string;
};

export async function loadEnforcementState(): Promise<StoredEnforcement> {
  try {
    const raw = await fs.readFile(ENFORCE_STATE_PATH, "utf8");
    return JSON.parse(raw) as StoredEnforcement;
  } catch {
    const backend = await detectFirewallBackend();
    return {
      state: backend.available ? "PROPOSE_ONLY" : "FIREWALL_NOT_ENFORCED",
      backend: backend.backend,
      updatedAt: new Date().toISOString(),
      note: backend.detail,
    };
  }
}

export async function saveEnforcementState(
  state: StoredEnforcement,
): Promise<void> {
  await fs.mkdir(path.dirname(ENFORCE_STATE_PATH), { recursive: true, mode: 0o700 });
  await fs.writeFile(
    ENFORCE_STATE_PATH,
    `${JSON.stringify(state, null, 2)}\n`,
    { mode: 0o600 },
  );
  try {
    await fs.chmod(ENFORCE_STATE_PATH, 0o600);
  } catch {
    /* ignore */
  }
}

/**
 * Compare expected posture + enforcement state vs live listeners.
 */
export async function detectSecurityDrift(
  exposure?: ExposureScanReport,
): Promise<FirewallDriftReport> {
  const expected = await loadExpectedFirewallPosture();
  const enf = await loadEnforcementState();
  const scan = exposure ?? (await scanLocalListeners());
  const details: string[] = [];
  let drifted = false;
  let code: FirewallDriftReport["code"];

  for (const sock of scan.sockets) {
    const approved = APPROVED_PORTS.find((p) => p.port === sock.port);
    if (!approved) continue;
    if (
      sock.localAddress === "0.0.0.0" ||
      sock.localAddress === "::" ||
      sock.localAddress === "*"
    ) {
      drifted = true;
      code = "EXPOSURE_DRIFT_DETECTED";
      details.push(
        `EXPOSURE_DRIFT: ${approved.name} on ${sock.localAddress}:${sock.port} (expected loopback)`,
      );
    }
  }

  if (
    expected &&
    (enf.state === "FIREWALL_NOT_ENFORCED" ||
      enf.state === "SIMULATED" ||
      enf.state === "PROPOSE_ONLY" ||
      enf.state === "UNKNOWN")
  ) {
    // Expected deny-external but host firewall not enforced
    drifted = true;
    code = code ?? "FIREWALL_DRIFT_DETECTED";
    details.push(
      `FIREWALL_DRIFT_DETECTED: expected deny external :${expected.rickPort} but enforcementState=${enf.state}`,
    );
  }

  return {
    drifted,
    code,
    details,
    expected,
    enforcementState: enf.state,
  };
}

/**
 * Attempt real host firewall apply when backend exists + lockout OK + RICK_FIREWALL_APPLY=1.
 * Returns resulting enforcement state — never claims REAL_ENFORCED for script-only.
 */
export async function attemptRealFirewallEnforcement(opts: {
  planId: string;
  platform: "windows" | "linux";
}): Promise<{
  state: FirewallEnforcementState;
  note: string;
  lockout: LockoutCheck;
}> {
  const lockout = await checkFirewallLockoutSafety();
  if (!lockout.ok) {
    return {
      state: "PROPOSE_ONLY",
      note: `FIREWALL_LOCKOUT_RISK: ${lockout.reason}`,
      lockout,
    };
  }

  const backend = await detectFirewallBackend();
  if (!backend.available) {
    await saveEnforcementState({
      state: "FIREWALL_NOT_ENFORCED",
      backend: backend.backend,
      updatedAt: new Date().toISOString(),
      note: backend.detail,
      lastPlanId: opts.planId,
    });
    await saveExpectedFirewallPosture(
      await defaultExpectedPosture(opts.planId),
    );
    return {
      state: "FIREWALL_NOT_ENFORCED",
      note: backend.detail,
      lockout,
    };
  }

  if (process.env.RICK_FIREWALL_APPLY !== "1") {
    await saveEnforcementState({
      state: "SIMULATED",
      backend: backend.backend,
      updatedAt: new Date().toISOString(),
      note: "Backend available but RICK_FIREWALL_APPLY!=1 — script/plan only",
      lastPlanId: opts.planId,
    });
    await saveExpectedFirewallPosture(
      await defaultExpectedPosture(opts.planId),
    );
    return {
      state: "SIMULATED",
      note: "Set RICK_FIREWALL_APPLY=1 for live host mutation after approval",
      lockout,
    };
  }

  // Live path reserved for hosts with tools + flag. We still prefer script execution by operator
  // rather than unattended iptables from Node without CAP_NET_ADMIN.
  await saveEnforcementState({
    state: "SIMULATED",
    backend: backend.backend,
    updatedAt: new Date().toISOString(),
    note:
      "Live packet-filter mutation requires host-admin script run (CAP_NET_ADMIN). State remains SIMULATED until operator verifies.",
    lastPlanId: opts.planId,
  });
  await saveExpectedFirewallPosture(await defaultExpectedPosture(opts.planId));
  return {
    state: "SIMULATED",
    note: "Operator must run generated script then mark verified — avoiding unattended netfilter from app process",
    lockout,
  };
}
