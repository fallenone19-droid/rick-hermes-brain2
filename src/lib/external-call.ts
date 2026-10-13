/**
 * Every call out of the loop (git, the origin CLI, PowerShell, HTTP) gets a time limit.
 * A hung call used to hold a whole doctor pass until the wrapper killed it (the 01:00Z freeze:
 * three 180 s timeouts, two sentinel restarts, ~20 minutes with no passes).
 *
 * - execFileSync / spawnSync: drop-in replacements with a default limit by command. On Linux the
 *   command runs under coreutils `timeout`, which kills the WHOLE process group (git leaves a
 *   git-remote-https child that would otherwise keep the pipe open and hang a sync call).
 *   On timeout execFileSync throws ExternalCallTimeout with a plain message; spawnSync returns
 *   status null, timedOut true and the message on stderr. Callers already handle a failed call.
 * - fetchWithTimeout: fetch with a referenced timer; throws ExternalCallTimeout, never hangs.
 */
import {
  execFileSync as nodeExecFileSync,
  spawnSync as nodeSpawnSync,
  type ExecFileSyncOptions,
  type SpawnSyncOptions,
  type SpawnSyncReturns,
} from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export class ExternalCallTimeout extends Error {
  code = "EXTERNAL_TIMEOUT" as const;
  constructor(public label: string, public seconds: number) {
    super(`${label} timed out after ${seconds}s`);
    this.name = "ExternalCallTimeout";
  }
}

export function isExternalTimeout(error: unknown): boolean {
  return error instanceof ExternalCallTimeout || (error as { code?: string } | null)?.code === "EXTERNAL_TIMEOUT";
}

const GIT_NETWORK = new Set(["fetch", "push", "pull", "clone", "ls-remote"]);
const GIT_HEAVY = new Set(["rebase", "merge", "checkout", "worktree", "diff", "log", "cherry-pick", "reset", "gc", "add", "commit", "am", "apply"]);

function gitSubcommand(args: readonly string[]): string {
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a === "-C" || a === "-c") {
      i++;
      continue;
    }
    if (a.startsWith("-")) continue;
    return a;
  }
  return "";
}

export function describeCall(cmd: string, args: readonly string[] = []): string {
  const base = path.basename(cmd).replace(/\.exe$/i, "");
  if (base === "git") return `git ${gitSubcommand(args) || "command"}`;
  const words = args.filter((a) => !String(a).startsWith("-")).slice(0, 2).map(String);
  return [base, ...words].join(" ").slice(0, 60);
}

/** Default limit in ms for a command, unless the caller passes its own. */
export function defaultTimeoutMs(cmd: string, args: readonly string[] = []): number {
  const base = path.basename(cmd).replace(/\.exe$/i, "");
  if (base === "git") {
    const sub = gitSubcommand(args);
    if (GIT_NETWORK.has(sub)) return 90_000;
    if (GIT_HEAVY.has(sub)) return 60_000;
    return 30_000;
  }
  if (base === "origin") return args.includes("merge") ? 120_000 : 60_000;
  if (base === "powershell" || base === "pwsh" || base === "wsl") return 60_000;
  return 60_000;
}

const TIMEOUT_BIN = process.platform === "linux" && fs.existsSync("/usr/bin/timeout") ? "/usr/bin/timeout" : null;

function wrap(cmd: string, args: readonly string[], ms: number): [string, string[]] {
  if (!TIMEOUT_BIN) return [cmd, [...args].map(String)];
  return [TIMEOUT_BIN, ["--kill-after=5s", `${Math.max(1, Math.ceil(ms / 1000))}s`, cmd, ...[...args].map(String)]];
}

/** git reads these to give up on a stalled transfer instead of waiting forever. */
function withGitStallLimits(cmd: string, env: NodeJS.ProcessEnv | undefined): NodeJS.ProcessEnv | undefined {
  if (path.basename(cmd) !== "git") return env;
  return { GIT_HTTP_LOW_SPEED_LIMIT: "1000", GIT_HTTP_LOW_SPEED_TIME: "45", GIT_TERMINAL_PROMPT: "0", ...(env || process.env) };
}

function timedOutStatus(status: number | null, signal: string | null | undefined, wrapped: boolean): boolean {
  if (wrapped && (status === 124 || status === 137)) return true;
  return signal === "SIGKILL" || signal === "SIGTERM";
}

function execFileSyncBounded(cmd: string, argsOrOpts?: unknown, maybeOpts?: unknown): unknown {
  const args: string[] = Array.isArray(argsOrOpts) ? (argsOrOpts as string[]) : [];
  const opts = ((Array.isArray(argsOrOpts) ? maybeOpts : argsOrOpts) || {}) as ExecFileSyncOptions;
  const ms = typeof opts.timeout === "number" && opts.timeout > 0 ? opts.timeout : defaultTimeoutMs(cmd, args);
  const [bin, wrappedArgs] = wrap(cmd, args, ms);
  try {
    return (nodeExecFileSync as (...a: unknown[]) => unknown)(bin, wrappedArgs, {
      ...opts,
      env: withGitStallLimits(cmd, opts.env as NodeJS.ProcessEnv | undefined),
      // Backstop for the case where `timeout` itself is missing.
      timeout: ms + (TIMEOUT_BIN ? 10_000 : 0),
      killSignal: "SIGKILL",
    });
  } catch (error) {
    const e = error as { status?: number | null; signal?: string | null; code?: string };
    if (e?.code === "ETIMEDOUT" || timedOutStatus(e?.status ?? null, e?.signal, Boolean(TIMEOUT_BIN))) {
      throw new ExternalCallTimeout(describeCall(cmd, args), Math.ceil(ms / 1000));
    }
    throw error;
  }
}

function spawnSyncBounded(cmd: string, argsOrOpts?: unknown, maybeOpts?: unknown): SpawnSyncReturns<string | Buffer> & { timedOut?: boolean } {
  const args: string[] = Array.isArray(argsOrOpts) ? (argsOrOpts as string[]) : [];
  const opts = ((Array.isArray(argsOrOpts) ? maybeOpts : argsOrOpts) || {}) as SpawnSyncOptions;
  const ms = typeof opts.timeout === "number" && opts.timeout > 0 ? opts.timeout : defaultTimeoutMs(cmd, args);
  const [bin, wrappedArgs] = wrap(cmd, args, ms);
  const result = (nodeSpawnSync as (...a: unknown[]) => SpawnSyncReturns<string | Buffer>)(bin, wrappedArgs, {
    ...opts,
    env: withGitStallLimits(cmd, opts.env as NodeJS.ProcessEnv | undefined),
    timeout: ms + (TIMEOUT_BIN ? 10_000 : 0),
    killSignal: "SIGKILL",
  }) as SpawnSyncReturns<string | Buffer> & { timedOut?: boolean };
  const errCode = (result.error as { code?: string } | undefined)?.code;
  if (errCode === "ETIMEDOUT" || timedOutStatus(result.status, result.signal, Boolean(TIMEOUT_BIN))) {
    const timeout = new ExternalCallTimeout(describeCall(cmd, args), Math.ceil(ms / 1000));
    result.timedOut = true;
    result.status = null;
    result.error = timeout;
    const note = `${timeout.message}\n`;
    result.stderr = (typeof result.stderr === "string" ? `${result.stderr}${note}` : Buffer.from(note)) as never;
  }
  return result;
}

export const execFileSync = execFileSyncBounded as typeof nodeExecFileSync;
export const spawnSync = spawnSyncBounded as unknown as typeof nodeSpawnSync;

/** fetch that cannot hang: a referenced timer aborts it and the error says what timed out. */
export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 30_000, label?: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const outer = init.signal;
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener("abort", () => controller.abort(), { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted && !outer?.aborted) {
      let host = "";
      try {
        host = new URL(url).host;
      } catch {
        host = "";
      }
      throw new ExternalCallTimeout(label || `request to ${host || "server"}`, Math.ceil(timeoutMs / 1000));
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
