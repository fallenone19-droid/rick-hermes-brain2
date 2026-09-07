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
    maxProcesses: 8,
    allowedEnvironmentVariables: ["PATH", "HOME", "LANG", "LC_ALL", "TERM"],
    allowChildProcesses: true, // only inside netns sandbox with filtered env
  };
}

/** Resolve a worker path; block traversal outside sandbox root and secret paths. */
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
    norm.endsWith("/.env") ||
    norm.includes("/.env.") ||
    /rick-(approvals|tool-approvals|security|firewall|network)/i.test(norm)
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

export async function detectSandboxIsolation(): Promise<{
  label: SandboxIsolationLabel;
  unshareNet: boolean;
  detail: string;
}> {
  try {
    const result = await new Promise<boolean>((resolve) => {
      const child = spawn(
        "unshare",
        ["--user", "--map-root-user", "--net", "--pid", "--fork", "--mount-proc", "/bin/true"],
        { stdio: "ignore" },
      );
      child.on("error", () => resolve(false));
      child.on("close", (code) => resolve(code === 0));
    });
    if (result) {
      return {
        label: "PARTIAL_ISOLATION",
        unshareNet: true,
        detail:
          "Linux user+net+pid namespaces via unshare (network DENY real). FS confinement is path-guard + work root (not full container). No Docker/bwrap.",
      };
    }
  } catch {
    /* fall through */
  }
  return {
    label: "LOGICAL_ONLY",
    unshareNet: false,
    detail: "unshare unavailable — path/env/timeout guards only",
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
  const spawnCmd = useNetns ? "unshare" : opts.command;
  const spawnArgs = useNetns
    ? [
        "--user",
        "--map-root-user",
        "--net",
        "--pid",
        "--fork",
        "--mount-proc",
        opts.command,
        ...args,
      ]
    : args;

  const memBytes = policy.maxMemoryMb * 1024 * 1024;
  // Prefer prlimit wrapper when available
  let finalCmd = spawnCmd;
  let finalArgs = spawnArgs;
  try {
    await new Promise<void>((resolve, reject) => {
      const t = spawn("prlimit", ["--help"], { stdio: "ignore" });
      t.on("error", reject);
      t.on("close", () => resolve());
    });
    finalCmd = "prlimit";
    finalArgs = [
      `--as=${memBytes}`,
      `--cpu=${Math.max(1, Math.ceil(policy.maxCpuMs / 1000))}`,
      "--",
      spawnCmd,
      ...spawnArgs,
    ];
  } catch {
    /* prlimit optional */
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
  const resolved = resolveSandboxPath(policy, userPath);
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
