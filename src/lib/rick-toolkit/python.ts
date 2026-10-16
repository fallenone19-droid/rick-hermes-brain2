import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadToolkitConfig, resolveInstalledPath, toolkitRoot } from "./registry";
import type { RickToolkitCapability } from "./types";

/** Model files stay under ~/.rick-toolkit/models, telemetry stays off. */
export const SAFE_PY_ENV = {
  HF_HOME: path.join(os.homedir(), ".rick-toolkit", "models", "hf"),
  HF_HUB_DISABLE_TELEMETRY: "1",
  DO_NOT_TRACK: "1",
};

export function engineInstalledPython(repoRoot: string, cap: RickToolkitCapability, engineId: string): string {
  const e = loadToolkitConfig(repoRoot).capabilities[cap]?.engines[engineId];
  if (!e?.installedAt) throw new Error(`engine_not_configured:${cap}/${engineId}`);
  return resolveInstalledPath(e.installedAt, repoRoot);
}

/** Run a runner script from rick/toolkit/<dir> in an engine's venv: JSON in on stdin, JSON out on stdout. */
export function runPythonJson<T>(opts: {
  repoRoot: string;
  python: string;
  script: string; // relative to rick/toolkit
  input: unknown;
  timeoutMs?: number;
  env?: Record<string, string>;
}): T {
  const r = spawnSync(opts.python, ["-I", path.join(toolkitRoot(opts.repoRoot), opts.script)], {
    input: JSON.stringify(opts.input),
    encoding: "utf8",
    timeout: opts.timeoutMs ?? 300_000,
    env: { ...process.env, ...SAFE_PY_ENV, ...(opts.env ?? {}) },
  });
  if (r.status !== 0) throw new Error(`${opts.script}_failed:${(r.stderr || "").slice(-300)}`);
  // Engines may print logs; the result is the last non-empty stdout line.
  const last = r.stdout.trim().split("\n").pop() ?? "";
  return JSON.parse(last) as T;
}
