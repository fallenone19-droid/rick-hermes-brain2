/**
 * Trusted fixed runners for Stage 2A.
 * NEVER accepts model-supplied command text, script paths, or arbitrary argv.
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { ACTION_LIMITS } from "./limits.js";
import { TRUSTED } from "./catalog.js";

const POWERSHELL_CANDIDATES = Object.freeze([
  "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
  "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
  "powershell.exe",
  "powershell",
]);

/**
 * Resolve powershell.exe identity from fixed candidates only.
 * @returns {string|null}
 */
export function resolvePowerShellExe() {
  for (const c of POWERSHELL_CANDIDATES) {
    if (c.includes("/") || c.includes("\\")) {
      if (fs.existsSync(c)) return c;
    }
  }
  // Last resort: bare name (PATH) — still never model-controlled.
  return process.platform === "win32" ? "powershell.exe" : null;
}

/**
 * Run fixed argv with timeout. shell:false always.
 * @param {string} command
 * @param {readonly string[]} args
 * @param {{ cwd?: string, timeoutMs?: number, maxStdout?: number, maxStderr?: number, env?: NodeJS.ProcessEnv }} opts
 */
export function runTrustedArgv(command, args, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? ACTION_LIMITS.DEFAULT_TIMEOUT_MS;
  const maxStdout = opts.maxStdout ?? ACTION_LIMITS.MAX_STDOUT_BYTES;
  const maxStderr = opts.maxStderr ?? ACTION_LIMITS.MAX_STDERR_BYTES;
  const argv = Object.freeze([...args]);
  return new Promise((resolve) => {
    let settled = false;
    const child = spawn(command, [...argv], {
      cwd: opts.cwd,
      env: opts.env || {
        PATH: process.env.PATH,
        LANG: process.env.LANG || "C",
        LC_ALL: process.env.LC_ALL || "C",
        HOME: process.env.HOME,
        SystemRoot: process.env.SystemRoot,
        USERPROFILE: process.env.USERPROFILE,
        LOCALAPPDATA: process.env.LOCALAPPDATA,
      },
      shell: false,
      windowsHide: true,
    });
    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* */
      }
      resolve({
        ok: false,
        timedOut: true,
        exitCode: null,
        stdout: stdout.toString("utf8"),
        stderr: "timeout",
        command,
        args: [...argv],
      });
    }, timeoutMs);

    child.stdout?.on("data", (chunk) => {
      if (stdout.length < maxStdout) {
        stdout = Buffer.concat([
          stdout,
          chunk.subarray(0, Math.max(0, maxStdout - stdout.length)),
        ]);
      }
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < maxStderr) {
        stderr = Buffer.concat([
          stderr,
          chunk.subarray(0, Math.max(0, maxStderr - stderr.length)),
        ]);
      }
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: false,
        timedOut: false,
        exitCode: null,
        stdout: "",
        stderr: err.message,
        command,
        args: [...argv],
      });
    });
    child.on("close", (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: exitCode === 0,
        timedOut: false,
        exitCode,
        stdout: stdout.toString("utf8"),
        stderr: stderr.toString("utf8"),
        command,
        args: [...argv],
      });
    });
  });
}

/**
 * Run a FIXED PowerShell script by -File only.
 * Refuses -Command / -EncodedCommand paths entirely.
 *
 * @param {string} fixedScriptPath - must equal a TRUSTED path
 * @param {{ timeoutMs?: number }} [opts]
 */
export async function runTrustedPowerShellFile(fixedScriptPath, opts = {}) {
  const allowed = new Set([
    TRUSTED.CANONICAL_SYNC_SCRIPT_WIN,
    TRUSTED.CANONICAL_SYNC_SCRIPT_WSL,
    TRUSTED.START_CC_SCRIPT_WSL,
  ]);
  // Also allow start script under windows runtime when present as absolute WSL path
  // that ends with the trusted relative launcher name.
  const norm = String(fixedScriptPath || "").replace(/\//g, "\\");
  const isTrustedStart =
    fixedScriptPath === TRUSTED.START_CC_SCRIPT_WSL ||
    norm.toLowerCase().endsWith("\\scripts\\start-control-center.ps1");
  if (!allowed.has(fixedScriptPath) && !isTrustedStart) {
    return {
      ok: false,
      timedOut: false,
      exitCode: null,
      stdout: "",
      stderr: "untrusted script path refused",
      errorCode: "UNTRUSTED_SCRIPT_PATH",
      command: null,
      args: [],
    };
  }
  if (/\s-Command\b|\s-EncodedCommand\b/i.test(fixedScriptPath)) {
    return {
      ok: false,
      timedOut: false,
      exitCode: null,
      stdout: "",
      stderr: "-Command refused",
      errorCode: "POWERSHELL_COMMAND_REFUSED",
      command: null,
      args: [],
    };
  }
  const ps = resolvePowerShellExe();
  if (!ps) {
    return {
      ok: false,
      timedOut: false,
      exitCode: null,
      stdout: "",
      stderr: "powershell.exe unavailable on this host",
      errorCode: "POWERSHELL_UNAVAILABLE",
      command: null,
      args: [],
    };
  }
  // Fixed switches only — no model argv.
  const args = Object.freeze([
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    fixedScriptPath,
  ]);
  return runTrustedArgv(ps, args, {
    timeoutMs: opts.timeoutMs ?? ACTION_LIMITS.DEFAULT_TIMEOUT_MS,
  });
}

/**
 * Resolve npm binary from PATH — never model-controlled.
 */
export function resolveNpm() {
  if (process.platform === "win32") return "npm.cmd";
  return "npm";
}

/**
 * Fixed npm invocation — script/args must match TRUSTED allowlist.
 */
export async function runTrustedNpm(fixedArgs, cwd, opts = {}) {
  const args = [...fixedArgs];
  const allowed =
    JSON.stringify(args) === JSON.stringify([...TRUSTED.NPM_TEST_ARGS]) ||
    JSON.stringify(args) === JSON.stringify([...TRUSTED.NPM_BUILD_ARGS]);
  if (!allowed) {
    return {
      ok: false,
      timedOut: false,
      exitCode: null,
      stdout: "",
      stderr: "npm args not in allowlist",
      errorCode: "UNTRUSTED_NPM_ARGS",
      command: null,
      args: [],
    };
  }
  const absCwd = path.resolve(cwd);
  if (!fs.existsSync(absCwd)) {
    return {
      ok: false,
      timedOut: false,
      exitCode: null,
      stdout: "",
      stderr: "cwd missing",
      errorCode: "CWD_MISSING",
      command: null,
      args: [],
    };
  }
  return runTrustedArgv(resolveNpm(), args, {
    cwd: absCwd,
    timeoutMs: opts.timeoutMs ?? ACTION_LIMITS.DEFAULT_TIMEOUT_MS,
  });
}
