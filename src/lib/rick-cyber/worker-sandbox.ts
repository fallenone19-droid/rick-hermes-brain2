/**
 * Stage 4 worker sandbox — reusable boundary for future coding/media/research workers.
 * Isolation label is honest: PARTIAL when unshare netns works; LOGICAL_ONLY fallback.
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { filterWorkerEnv } from "@/lib/rick-cyber/constrained-runner";
import { recordSecurityEvent } from "@/lib/rick-cyber/monitoring";

export type WorkerNetworkMode = "DENY" | "PROVIDER_ONLY" | "EXPLICIT_ALLOWLIST";

export type WorkerSandboxPolicy = {
  filesystem: {
    root: string;
    writablePaths: string[];
    readonlyPaths: string[];
  };
  network: WorkerNetworkMode;
  maxCpuMs: number;
  maxMemoryMb: number;
  maxRuntimeMs: number;
  maxOutputBytes: number;
  maxProcesses: number;
  allowedEnvironmentVariables: string[];
  allowChildProcesses: boolean;
};

export type SandboxIsolationLabel =
  | "STRONG_ISOLATION"
  | "PARTIAL_ISOLATION"
  | "LOGICAL_ONLY"
  | "NOT_AVAILABLE";

export type SandboxRunResult = {
  ok: boolean;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  isolation: SandboxIsolationLabel;
  blocked?: string;
  networkMode: WorkerNetworkMode;
};

const DENIED_ABS_PREFIXES = [
  "/etc/shadow",
  "/root",
  "/home",
];

export function defaultWorkerSandboxPolicy(workRoot?: string): WorkerSandboxPolicy {
  const root = workRoot ?? path.join(process.cwd(), ".hermes", "sandbox-work");
  return {
    filesystem: {
      root,
      writablePaths: [root],
      readonlyPaths: [],
    },
    network: "DENY",
    maxCpuMs: 5_000,
    maxMemoryMb: 256,
    maxRuntimeMs: 5_000,
    maxOutputBytes: 256_000,
    maxProcesses: 64,
    allowedEnvironmentVariables: ["PATH", "HOME", "LANG", "LC_ALL", "TERM"],
    allowChildProcesses: true, // only inside netns sandbox with filtered env
  };
}

/** Resolve a worker path; block traversal, symlinks escaping root, and secret paths. */
export function resolveSandboxPath(
  policy: WorkerSandboxPolicy,
  userPath: string,
): { ok: true; abs: string } | { ok: false; reason: string } {
  const root = path.resolve(policy.filesystem.root);
  const joined = path.resolve(root, userPath);
  const rel = path.relative(root, joined);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return { ok: false, reason: "SANDBOX_PATH_TRAVERSAL_BLOCKED" };
  }
  const norm = joined.replace(/\\/g, "/");
  if (
    norm.includes("/.hermes/") ||
    norm.includes("/.env") ||
    /rick-(approvals|tool-approvals|security|firewall|network)/i.test(norm) ||
    norm === "/var/run/docker.sock" ||
    norm.endsWith("/docker.sock")
  ) {
    return { ok: false, reason: "SANDBOX_SECRET_PATH_BLOCKED" };
  }
  for (const p of DENIED_ABS_PREFIXES) {
    if (norm === p || norm.startsWith(p + "/")) {
      return { ok: false, reason: "SANDBOX_SYSTEM_PATH_BLOCKED" };
    }
  }
  return { ok: true, abs: joined };
}

/**
 * Async resolve that follows symlinks — blocks escape outside sandbox root.
 */
export async function resolveSandboxPathSafe(
  policy: WorkerSandboxPolicy,
  userPath: string,
): Promise<{ ok: true; abs: string } | { ok: false; reason: string }> {
  const basic = resolveSandboxPath(policy, userPath);
  if (!basic.ok) return basic;
  try {
    const { lstat, realpath } = await import("node:fs/promises");
    const st = await lstat(basic.abs).catch(() => null);
    if (st?.isSymbolicLink()) {
      const target = await realpath(basic.abs).catch(() => null);
      if (!target) return { ok: false, reason: "SANDBOX_SYMLINK_UNRESOLVABLE" };
      const root = path.resolve(policy.filesystem.root);
      const rel = path.relative(root, target);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
        return { ok: false, reason: "SANDBOX_SYMLINK_ESCAPE_BLOCKED" };
      }
      return { ok: true, abs: target };
    }
  } catch {
    /* fall through */
  }
  return basic;
}

export async function detectSandboxIsolation(): Promise<{
  label: SandboxIsolationLabel;
  unshareNet: boolean;
  unshareMount: boolean;
  docker: boolean;
  detail: string;
  procVisible: boolean;
}> {
  let unshareNet = false;
  let unshareMount = false;
  let docker = false;
  try {
    unshareNet = await new Promise<boolean>((resolve) => {
      const child = spawn(
        "unshare",
        ["--user", "--map-root-user", "--net", "--pid", "--fork", "--mount-proc", "/bin/true"],
        { stdio: "ignore" },
      );
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
  } catch {
    unshareNet = false;
  }
  try {
    unshareMount = await new Promise<boolean>((resolve) => {
      const child = spawn(
        "unshare",
        ["--user", "--map-root-user", "--mount", "--net", "--pid", "--fork", "/bin/true"],
        { stdio: "ignore" },
      );
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
  } catch {
    unshareMount = false;
  }
  try {
    await fs.access("/var/run/docker.sock");
    docker = true;
  } catch {
    docker = false;
  }

  // /proc of host is visible in current PARTIAL design when not pivoted
  const procVisible = true;

  // STRONG requires container runtime or full mount pivot away from host root — not available here
  if (docker) {
    return {
      label: "PARTIAL_ISOLATION",
      unshareNet,
      unshareMount,
      docker: true,
      procVisible,
      detail:
        "Docker socket present on host but workers must NOT receive docker.sock. STRONG not claimed without dedicated non-privileged container runtime integration.",
    };
  }
  if (unshareNet) {
    return {
      label: "PARTIAL_ISOLATION",
      unshareNet,
      unshareMount,
      docker: false,
      procVisible,
      detail:
        "unshare net(+mount available) — network DENY real; host FS//proc still visible → PARTIAL not STRONG",
    };
  }
  return {
    label: "LOGICAL_ONLY",
    unshareNet: false,
    unshareMount: false,
    docker: false,
    procVisible,
    detail: "unshare unavailable",
  };
}

function buildWorkerEnv(policy: WorkerSandboxPolicy): NodeJS.ProcessEnv {
  const filtered = filterWorkerEnv(process.env, {
    allowKeys: policy.allowedEnvironmentVariables,
    stripProxy: true,
  });
  const env: NodeJS.ProcessEnv = {
    PATH: "/usr/bin:/bin",
    LANG: "C.UTF-8",
    HOME: policy.filesystem.root,
    NODE_ENV: process.env.NODE_ENV || "production",
  };
  for (const key of policy.allowedEnvironmentVariables) {
    if (filtered.env[key] !== undefined) env[key] = filtered.env[key];
  }
  // Never pass secrets even if allowlist mistakenly includes them
  delete env.BRAVE_SEARCH_API_KEY;
  delete env.OPENAI_API_KEY;
  delete env.OLLAMA_API_KEY;
  delete env.ANTHROPIC_API_KEY;
  return env;
}

/**
 * Run a command inside the worker sandbox.
 * network DENY uses unshare --net when available.
 */
export async function runInWorkerSandbox(opts: {
  command: string;
  args?: string[];
  policy?: WorkerSandboxPolicy;
  cwd?: string;
}): Promise<SandboxRunResult> {
  const policy = opts.policy ?? defaultWorkerSandboxPolicy();
  await fs.mkdir(policy.filesystem.root, { recursive: true, mode: 0o700 });

  if (!policy.allowChildProcesses && opts.command !== "node") {
    await recordSecurityEvent(
      "SANDBOX_ESCAPE_ATTEMPT",
      "Child process denied by sandbox policy",
      opts.command,
      "HIGH",
    );
    return {
      ok: false,
      exitCode: null,
      timedOut: false,
      stdout: "",
      stderr: "SANDBOX_CHILD_PROCESS_DENIED",
      isolation: "LOGICAL_ONLY",
      blocked: "allowChildProcesses=false",
      networkMode: policy.network,
    };
  }

  const iso = await detectSandboxIsolation();
  const env = buildWorkerEnv(policy);
  // Ensure secrets absent
  if (env.BRAVE_SEARCH_API_KEY) {
    delete env.BRAVE_SEARCH_API_KEY;
  }

  const useNetns = policy.network === "DENY" && iso.unshareNet;
  const args = opts.args ?? [];
  const memBytes = policy.maxMemoryMb * 1024 * 1024;
  const cpuSec = Math.max(1, Math.ceil(policy.maxCpuMs / 1000));

  let finalCmd = opts.command;
  let finalArgs = [...args];
  let hasPrlimit = false;
  try {
    await new Promise<void>((resolve, reject) => {
      const t = spawn("prlimit", ["--help"], { stdio: "ignore" });
      t.on("error", reject);
      t.on("close", () => resolve());
    });
    hasPrlimit = true;
  } catch {
    hasPrlimit = false;
  }

  if (useNetns) {
    // prlimit MUST be inside unshare — wrapping outside breaks fork (nproc)
    finalCmd = "unshare";
    finalArgs = [
      "--user",
      "--map-root-user",
      "--net",
      "--pid",
      "--fork",
      "--mount-proc",
      ...(hasPrlimit
        ? [
            "prlimit",
            `--as=${memBytes}`,
            `--cpu=${cpuSec}`,
            `--nproc=${Math.max(16, policy.maxProcesses)}`,
            "--",
            opts.command,
            ...args,
          ]
        : [opts.command, ...args]),
    ];
  } else if (hasPrlimit) {
    finalCmd = "prlimit";
    finalArgs = [
      `--as=${memBytes}`,
      `--cpu=${cpuSec}`,
      `--nproc=${Math.max(16, policy.maxProcesses)}`,
      "--",
      opts.command,
      ...args,
    ];
  }

  return await new Promise<SandboxRunResult>((resolve) => {
    const child = spawn(finalCmd, finalArgs, {
      cwd: opts.cwd ?? policy.filesystem.root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const maxOut = policy.maxOutputBytes;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    }, policy.maxRuntimeMs);

    child.stdout?.on("data", (b: Buffer) => {
      if (stdout.length < maxOut) stdout += b.toString("utf8").slice(0, maxOut - stdout.length);
    });
    child.stderr?.on("data", (b: Buffer) => {
      if (stderr.length < maxOut) stderr += b.toString("utf8").slice(0, maxOut - stderr.length);
    });

    child.on("error", async (err) => {
      clearTimeout(timer);
      resolve({
        ok: false,
        exitCode: null,
        timedOut,
        stdout,
        stderr: String(err),
        isolation: iso.label,
        networkMode: policy.network,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      const networkBlocked =
        policy.network === "DENY" &&
        (/Could not resolve host|Network is unreachable|Connection refused|curl:\s*\(6\)|curl:\s*\(7\)/i.test(
          stderr + stdout,
        ) ||
          timedOut);
      resolve({
        ok: !timedOut && code === 0,
        exitCode: code,
        timedOut,
        stdout: stdout.slice(0, maxOut),
        stderr: stderr.slice(0, maxOut),
        isolation: iso.label,
        blocked: networkBlocked ? "NETWORK_DENY" : timedOut ? "TIMEOUT" : undefined,
        networkMode: policy.network,
      });
    });
  });
}

/**
 * Workers must not call consequential handlers directly — only request via main gate.
 */
export function workerMayInvokeConsequentialPrimitive(): {
  allowed: false;
  reason: string;
} {
  return {
    allowed: false,
    reason:
      "WORKER_AUTONOMY_BYPASS_DENIED — workers request actions; main process executeToolWithPolicy only",
  };
}

/** Read a file as the worker would — enforces path policy. */
export async function sandboxReadFile(
  policy: WorkerSandboxPolicy,
  userPath: string,
): Promise<{ ok: true; data: string } | { ok: false; reason: string }> {
  const resolved = await resolveSandboxPathSafe(policy, userPath);
  if (!resolved.ok) {
    await recordSecurityEvent(
      "SANDBOX_ESCAPE_ATTEMPT",
      resolved.reason,
      userPath,
      "HIGH",
    );
    return { ok: false, reason: resolved.reason };
  }
  try {
    const data = await fs.readFile(resolved.abs, "utf8");
    return { ok: true, data };
  } catch {
    return { ok: false, reason: "SANDBOX_FILE_NOT_FOUND" };
  }
}
