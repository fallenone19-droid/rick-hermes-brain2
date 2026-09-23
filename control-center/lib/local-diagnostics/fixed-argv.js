/**
 * Structured fixed-argv helpers — never shell-interpolate model input.
 */

import { spawn } from "node:child_process";
import { LIMITS } from "./limits.js";

/**
 * Run a fixed argv vector with timeout. No shell.
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string, timeoutMs?: number, maxOutputBytes?: number, env?: NodeJS.ProcessEnv }} opts
 */
export function runFixedArgv(command, args, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? LIMITS.DEFAULT_TIMEOUT_MS;
  const maxOut = opts.maxOutputBytes ?? LIMITS.MAX_OUTPUT_BYTES;
  return new Promise((resolve) => {
    let settled = false;
    const child = spawn(command, args, {
      cwd: opts.cwd,
      env: opts.env || {
        PATH: process.env.PATH,
        LANG: process.env.LANG || "C",
        LC_ALL: process.env.LC_ALL || "C",
        HOME: process.env.HOME,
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
        code: "TIMEOUT",
        timedOut: true,
        exitCode: null,
        stdout: stdout.toString("utf8"),
        stderr: "timeout",
      });
    }, timeoutMs);

    child.stdout?.on("data", (chunk) => {
      if (stdout.length < maxOut) {
        stdout = Buffer.concat([
          stdout,
          chunk.subarray(0, Math.max(0, maxOut - stdout.length)),
        ]);
      }
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < maxOut) {
        stderr = Buffer.concat([
          stderr,
          chunk.subarray(0, Math.max(0, maxOut - stderr.length)),
        ]);
      }
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: false,
        code: "SPAWN_ERROR",
        timedOut: false,
        exitCode: null,
        stdout: "",
        stderr: err.message,
      });
    });
    child.on("close", (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: exitCode === 0,
        code: exitCode === 0 ? "OK" : "EXIT_NONZERO",
        timedOut: false,
        exitCode,
        stdout: stdout.toString("utf8"),
        stderr: stderr.toString("utf8"),
      });
    });
  });
}
