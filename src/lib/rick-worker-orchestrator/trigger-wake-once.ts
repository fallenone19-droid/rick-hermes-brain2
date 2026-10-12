/**
 * Node-side one-shot wake launch for WORKER_FINISHED / observe-due.
 * Notification only — never authority. Mirrors Python trigger_controller_wake_once.
 * HOURLY_UNATTENDED_POLLING remains OFF.
 */
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { resolveHermesHome } from "./hermes-fac-paths";
import type { WakeReason } from "@/lib/rick-discord-human-gate/wake-inbox";
import { rickRepoRoot } from "../rick-repo-root";

export type WakeLaunchReceipt = {
  schemaVersion: 1;
  kind: "controller_wake_launch_v1";
  wake_launch_id: string;
  wake_reason: string;
  task_id: string | null;
  gate_id: string | null;
  mode: string;
  requested_at: string;
  script_path: string | null;
  executable_path: string;
  launch_attempted: boolean;
  launch_succeeded: boolean;
  pid: number | null;
  error_type: string | null;
  error_message: string | null;
  authority: "NOTIFICATION_ONLY_NOT_AUTHORITY";
  source: "worker_orchestrator_node";
};

function wakeOnceCandidates(): string[] {
  const out: string[] = [];
  const local = process.env.LOCALAPPDATA;
  const hermes = process.env.HERMES_HOME || resolveHermesHome();
  const winRt = process.env.RICK_WINDOWS_RUNTIME;
  const desktop = process.env.RICK_DESKTOP_RUNTIME;
  if (local) {
    out.push(
      path.join(local, "hermes", "scripts", "rick-controller-wake-once.ps1"),
    );
    out.push(
      path.join(local, "Rick", "scripts", "rick-controller-wake-once.ps1"),
    );
  }
  if (hermes) {
    out.push(path.join(hermes, "scripts", "rick-controller-wake-once.ps1"));
  }
  if (winRt) {
    out.push(path.join(winRt, "scripts", "rick-controller-wake-once.ps1"));
    out.push(
      path.join(
        winRt,
        "control-center",
        "lib",
        "rick-controller-wake-once.ps1",
      ),
    );
  }
  if (desktop) {
    out.push(path.join(desktop, "scripts", "rick-controller-wake-once.ps1"));
  }
  out.push(
    path.join(rickRepoRoot(), "scripts", "rick-controller-wake-once.ps1"),
  );
  out.push(
    path.join(
      rickRepoRoot(),
      "control-center",
      "lib",
      "rick-controller-wake-once.ps1",
    ),
  );
  return out;
}

export function resolveWakeOnceScript(): string | null {
  for (const c of wakeOnceCandidates()) {
    if (c && fs.existsSync(c)) return path.resolve(c);
  }
  return null;
}

function receiptDir(): string {
  const home = resolveHermesHome();
  if (home) return path.join(home, "rick-controller-wake-launches");
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "controller-wake-launches",
  );
}

function powershellExe(): string {
  if (process.env.RICK_POWERSHELL_EXE?.trim()) {
    return process.env.RICK_POWERSHELL_EXE.trim();
  }
  // WSL / Linux often can invoke Windows powershell.exe when on Michael's PC.
  return process.platform === "win32" ? "powershell.exe" : "powershell.exe";
}

/**
 * Best-effort spawn of wake-once. Failures do not roll back durable job/task state.
 */
export async function triggerControllerWakeOnce(opts: {
  wake_reason: WakeReason | string;
  task_id?: string | null;
  gate_id?: string | null;
  mode?: string;
}): Promise<WakeLaunchReceipt> {
  const now = new Date().toISOString();
  const stamp = randomBytes(4).toString("hex");
  const digest = createHash("sha256")
    .update(
      `${opts.gate_id || "none"}|${opts.wake_reason}|${stamp}|${now}`,
    )
    .digest("hex")
    .slice(0, 16);
  const launchId = `cwl_${digest}`;
  const receipt: WakeLaunchReceipt = {
    schemaVersion: 1,
    kind: "controller_wake_launch_v1",
    wake_launch_id: launchId,
    wake_reason: opts.wake_reason,
    task_id: opts.task_id || null,
    gate_id: opts.gate_id || null,
    mode: opts.mode || "park-continue",
    requested_at: now,
    script_path: null,
    executable_path: powershellExe(),
    launch_attempted: false,
    launch_succeeded: false,
    pid: null,
    error_type: null,
    error_message: null,
    authority: "NOTIFICATION_ONLY_NOT_AUTHORITY",
    source: "worker_orchestrator_node",
  };

  if (process.env.RICK_WORKER_WAKE_TRIGGER === "0") {
    receipt.error_type = "WAKE_TRIGGER_DISABLED";
    receipt.error_message = "RICK_WORKER_WAKE_TRIGGER=0";
    await persistReceipt(receipt);
    return receipt;
  }

  const script = resolveWakeOnceScript();
  if (!script) {
    receipt.launch_attempted = true;
    receipt.error_type = "WAKE_ONCE_SCRIPT_NOT_FOUND";
    receipt.error_message = "no candidate rick-controller-wake-once.ps1";
    await persistReceipt(receipt);
    return receipt;
  }
  receipt.script_path = script;
  receipt.launch_attempted = true;

  const args = [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    script,
    "-Mode",
    receipt.mode,
    "-Reason",
    String(opts.wake_reason),
  ];
  if (opts.gate_id) {
    args.push("-GateId", opts.gate_id);
  }

  try {
    const child = spawn(receipt.executable_path, args, {
      shell: false,
      detached: true,
      stdio: "ignore",
      env: {
        ...process.env,
        RICK_WAKE_LAUNCH_ID: launchId,
      },
    });
    // Linux/Cloud often has no powershell.exe — must trap 'error' or Node crashes.
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      child.once("error", (err) => {
        receipt.launch_succeeded = false;
        receipt.error_type = "SPAWN_FAILED";
        receipt.error_message = String(err.message || err).slice(0, 800);
        done();
      });
      child.once("spawn", () => {
        receipt.pid = child.pid ?? null;
        receipt.launch_succeeded = receipt.pid != null;
        if (!receipt.launch_succeeded) {
          receipt.error_type = "SPAWN_NO_PID";
          receipt.error_message = "powershell spawn returned no pid";
        }
        try {
          child.unref();
        } catch {
          /* */
        }
        done();
      });
      // Safety: if neither event fires promptly, do not hang ingest.
      setTimeout(() => {
        if (!settled) {
          receipt.pid = child.pid ?? null;
          if (receipt.pid != null && receipt.launch_succeeded !== false) {
            receipt.launch_succeeded = true;
            try {
              child.unref();
            } catch {
              /* */
            }
          } else if (!receipt.error_type) {
            receipt.launch_succeeded = false;
            receipt.error_type = "SPAWN_TIMEOUT";
            receipt.error_message = "spawn event not received";
          }
          done();
        }
      }, 500);
    });
  } catch (e) {
    receipt.launch_succeeded = false;
    receipt.error_type = "SPAWN_FAILED";
    receipt.error_message =
      e instanceof Error ? e.message.slice(0, 800) : String(e).slice(0, 800);
  }
  await persistReceipt(receipt);
  return receipt;
}

async function persistReceipt(receipt: WakeLaunchReceipt): Promise<void> {
  try {
    const dir = receiptDir();
    await fsPromises.mkdir(dir, { recursive: true });
    await writeAtomicJson(
      path.join(dir, `${receipt.wake_launch_id}.json`),
      receipt,
    );
  } catch {
    /* non-fatal */
  }
}
