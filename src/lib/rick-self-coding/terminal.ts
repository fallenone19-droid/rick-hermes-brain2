import { spawnSync } from "node:child_process";
import type { CommandExecResult } from "./types";

const DENY_COMMAND =
  /\brm\s+-rf\b|\bsudo\b|\bcurl\b|\bwget\b|\bssh\b|\bchmod\s+777\b|\bkill\b|\bmkfs\b|\bdd\s+if=/i;

const ALLOW_PREFIXES = ["node ", "npx tsx ", "npx --no-install tsx "];

export function commandAllowed(command: string): boolean {
  const c = command.trim();
  if (!c || DENY_COMMAND.test(c)) return false;
  return ALLOW_PREFIXES.some((p) => c === p.trim() || c.startsWith(p));
}

export function runControlledCommand(opts: {
  command: string;
  cwd: string;
  timeoutMs?: number;
}): CommandExecResult {
  const started = Date.now();
  if (!commandAllowed(opts.command)) {
    return {
      command: opts.command,
      ok: false,
      exitCode: 126,
      durationMs: Date.now() - started,
      summary: "command refused by self-coding terminal policy",
    };
  }
  const parts = opts.command.trim().split(/\s+/);
  const r = spawnSync(parts[0]!, parts.slice(1), {
    cwd: opts.cwd,
    encoding: "utf8",
    timeout: opts.timeoutMs ?? 30_000,
    maxBuffer: 2 * 1024 * 1024,
    shell: false,
    env: {
      ...process.env,
      RICK_WRITE_DURABLE_REPORT: "0",
    },
  });
  const out = `${r.stdout || ""}\n${r.stderr || ""}`.trim();
  return {
    command: opts.command,
    ok: r.status === 0,
    exitCode: r.status ?? 1,
    durationMs: Date.now() - started,
    summary: out.slice(0, 400) || (r.error ? r.error.message : "ok"),
  };
}

export function runValidationCommands(opts: {
  commands: string[];
  cwd: string;
}): CommandExecResult[] {
  return opts.commands.map((command) =>
    runControlledCommand({ command, cwd: opts.cwd }),
  );
}
