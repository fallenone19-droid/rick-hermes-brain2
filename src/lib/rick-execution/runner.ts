/**
 * Safe local command runner — executable + args, timeouts, output caps, filtered env.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { filterWorkerEnv } from "@/lib/rick-cyber/constrained-runner";
import { redactSecretsInText, scrubKnownEnvSecrets } from "@/lib/rick-cyber/redact";
import { classifyCommand } from "./classifier";
import {
  executionWorkRoot,
  projectRoot,
  resolveExecutionPath,
} from "./roots";
import type { CommandRiskClass, ExecutionErrorCategory } from "./types";

export type RunCommandOpts = {
  command: string;
  args?: string[];
  cwd?: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  /** Inject a fake secret into child env to prove redaction (tests only). */
  injectTestSecret?: string;
};

export type RunCommandResult = {
  status: "SUCCESS" | "FAILED" | "TIMEOUT" | "BLOCKED";
  exitCode: number | null;
  stdout: string;
  stderr: string;
  stdoutSummary: string;
  stderrSummary: string;
  durationMs: number;
  risk: CommandRiskClass;
  errorCategory?: ExecutionErrorCategory;
  blockedReason?: string;
  truncated: boolean;
};

function summarize(text: string, max = 2000): string {
  const redacted = scrubKnownEnvSecrets(redactSecretsInText(text));
  if (redacted.length <= max) return redacted;
  return `${redacted.slice(0, max)}\n…[truncated ${redacted.length - max} chars]`;
}

function classifyFailure(
  exitCode: number | null,
  stderr: string,
  stdout: string,
): ExecutionErrorCategory {
  const blob = `${stderr}\n${stdout}`;
  if (/SyntaxError|ParseError|Unexpected token/i.test(blob)) return "SYNTAX_ERROR";
  if (/FAIL|failed|AssertionError|not ok/i.test(blob)) return "TEST_FAILURE";
  if (/Cannot find module|MODULE_NOT_FOUND|ENOENT/i.test(blob))
    return "DEPENDENCY_FAILURE";
  if (/EACCES|permission denied/i.test(blob)) return "PERMISSION_DENIED";
  if (exitCode !== 0 && /build/i.test(blob)) return "BUILD_FAILURE";
  if (exitCode !== 0) return "UNKNOWN";
  return "UNKNOWN";
}

export async function runSafeCommand(
  opts: RunCommandOpts,
): Promise<RunCommandResult> {
  const args = opts.args ?? [];
  const classified = classifyCommand(opts.command, args);
  if (!classified.allowed) {
    return {
      status: "BLOCKED",
      exitCode: null,
      stdout: "",
      stderr: "",
      stdoutSummary: "",
      stderrSummary: classified.reason,
      durationMs: 0,
      risk: classified.risk,
      errorCategory: "POLICY_BLOCKED",
      blockedReason: classified.reason,
      truncated: false,
    };
  }

  let cwd = opts.cwd ?? executionWorkRoot();
  if (opts.cwd) {
    const resolved = await resolveExecutionPath(opts.cwd, { forWrite: false });
    if (!resolved.ok) {
      // Allow project root cwd explicitly
      const abs = path.isAbsolute(opts.cwd)
        ? path.resolve(opts.cwd)
        : path.resolve(projectRoot(), opts.cwd);
      const underProject =
        abs === projectRoot() ||
        abs.startsWith(projectRoot() + path.sep) ||
        abs.startsWith(executionWorkRoot() + path.sep);
      if (!underProject) {
        return {
          status: "BLOCKED",
          exitCode: null,
          stdout: "",
          stderr: "",
          stdoutSummary: "",
          stderrSummary: resolved.reason,
          durationMs: 0,
          risk: classified.risk,
          errorCategory: "PATH_ESCAPE",
          blockedReason: resolved.reason,
          truncated: false,
        };
      }
      cwd = abs;
    } else {
      cwd = resolved.abs;
    }
  }

  const timeoutMs = opts.timeoutMs ?? 30_000;
  const maxOut = opts.maxOutputBytes ?? 64_000;
  const filtered = filterWorkerEnv(process.env, {
    allowKeys: ["PATH", "HOME", "LANG", "LC_ALL", "TERM", "NODE_ENV", "npm_config_cache"],
    stripProxy: true,
  });
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: process.env.HOME ?? executionWorkRoot(),
    LANG: "C.UTF-8",
    NODE_ENV: "test",
  };
  for (const [k, v] of Object.entries(filtered.env)) {
    if (["PATH", "HOME", "LANG", "LC_ALL", "TERM", "NODE_ENV"].includes(k)) {
      env[k] = v;
    }
  }
  // Never pass secrets
  delete env.BRAVE_SEARCH_API_KEY;
  delete env.OPENAI_API_KEY;
  delete env.OLLAMA_API_KEY;
  if (opts.injectTestSecret) {
    env.RICK_EXEC_TEST_SECRET = opts.injectTestSecret;
  }

  const started = Date.now();
  return await new Promise<RunCommandResult>((resolve) => {
    const child = spawn(opts.command, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });

    let stdout = "";
    let stderr = "";
    let truncated = false;
    let timedOut = false;
    let killed = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killed = true;
      try {
        child.kill("SIGKILL");
        // Best-effort process group cleanup
        if (child.pid) {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            /* ignore */
          }
        }
      } catch {
        /* ignore */
      }
    }, timeoutMs);

    child.stdout?.on("data", (b: Buffer) => {
      if (stdout.length >= maxOut) {
        truncated = true;
        return;
      }
      const chunk = b.toString("utf8");
      const room = maxOut - stdout.length;
      stdout += chunk.slice(0, room);
      if (chunk.length > room) truncated = true;
    });
    child.stderr?.on("data", (b: Buffer) => {
      if (stderr.length >= maxOut) {
        truncated = true;
        return;
      }
      const chunk = b.toString("utf8");
      const room = maxOut - stderr.length;
      stderr += chunk.slice(0, room);
      if (chunk.length > room) truncated = true;
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        status: "FAILED",
        exitCode: null,
        stdout: summarize(stdout),
        stderr: summarize(String(err)),
        stdoutSummary: summarize(stdout),
        stderrSummary: summarize(String(err)),
        durationMs: Date.now() - started,
        risk: classified.risk,
        errorCategory: "ENVIRONMENT_FAILURE",
        truncated,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      const durationMs = Date.now() - started;
      const outSum = summarize(stdout);
      const errSum = summarize(stderr);
      if (timedOut || killed) {
        resolve({
          status: "TIMEOUT",
          exitCode: code,
          stdout: outSum,
          stderr: errSum,
          stdoutSummary: outSum,
          stderrSummary: errSum,
          durationMs,
          risk: classified.risk,
          errorCategory: "TIMEOUT",
          truncated,
        });
        return;
      }
      if (code === 0) {
        resolve({
          status: "SUCCESS",
          exitCode: 0,
          stdout: outSum,
          stderr: errSum,
          stdoutSummary: outSum,
          stderrSummary: errSum,
          durationMs,
          risk: classified.risk,
          truncated,
        });
        return;
      }
      resolve({
        status: "FAILED",
        exitCode: code,
        stdout: outSum,
        stderr: errSum,
        stdoutSummary: outSum,
        stderrSummary: errSum,
        durationMs,
        risk: classified.risk,
        errorCategory: classifyFailure(code, stderr, stdout),
        truncated,
      });
    });
  });
}

/** Parse simple node/npm test output for pass/fail counts when possible. */
export function parseTestOutput(stdout: string, stderr: string, exitCode: number | null): {
  passed?: number;
  failed?: number;
  skipped?: number;
  inferredPass: boolean;
} {
  const blob = `${stdout}\n${stderr}`;
  const failHidden =
    exitCode === 0 && /\b(FAIL|failed|AssertionError|not ok)\b/i.test(blob);
  const mPass = blob.match(/(\d+)\s+passed/i);
  const mFail = blob.match(/(\d+)\s+failed/i);
  const mSkip = blob.match(/(\d+)\s+skipped/i);
  return {
    passed: mPass ? Number(mPass[1]) : undefined,
    failed: mFail ? Number(mFail[1]) : undefined,
    skipped: mSkip ? Number(mSkip[1]) : undefined,
    inferredPass: exitCode === 0 && !failHidden,
  };
}
