/**
 * Resolve the Origin CLI binary for non-login wake bash (PATH often lacks it).
 * Pin: RICK_ORIGIN_BIN. Default: /home/omni/.local/bin/origin.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const DEFAULT_ORIGIN_BIN = "/home/omni/.local/bin/origin" as const;

export type OriginBinResolution = {
  bin: string;
  method: "RICK_ORIGIN_BIN" | "DEFAULT_OMNI_LOCAL" | "PATH_WHICH" | "MISSING";
  exists: boolean;
};

export function resolveOriginBin(
  env: NodeJS.ProcessEnv = process.env,
): OriginBinResolution {
  const pin = String(env.RICK_ORIGIN_BIN || "").trim();
  if (pin) {
    return {
      bin: pin,
      method: "RICK_ORIGIN_BIN",
      exists: fs.existsSync(pin),
    };
  }
  if (fs.existsSync(DEFAULT_ORIGIN_BIN)) {
    return {
      bin: DEFAULT_ORIGIN_BIN,
      method: "DEFAULT_OMNI_LOCAL",
      exists: true,
    };
  }
  const which = spawnSync("bash", ["-c", "command -v origin || true"], {
    encoding: "utf8",
  });
  const found = (which.stdout || "").trim();
  if (found) {
    return { bin: found, method: "PATH_WHICH", exists: true };
  }
  return {
    bin: DEFAULT_ORIGIN_BIN,
    method: "MISSING",
    exists: false,
  };
}

export function runOrigin(
  args: string[],
  opts: { cwd: string; env?: NodeJS.ProcessEnv },
): {
  code: number;
  stdout: string;
  stderr: string;
  bin: string;
  method: OriginBinResolution["method"];
} {
  const env = opts.env || process.env;
  const resolved = resolveOriginBin(env);
  if (!resolved.exists) {
    return {
      code: 127,
      stdout: "",
      stderr: `ORIGIN_BIN_MISSING bin=${resolved.bin} method=${resolved.method} hint=set RICK_ORIGIN_BIN or install origin at ${DEFAULT_ORIGIN_BIN}`,
      bin: resolved.bin,
      method: resolved.method,
    };
  }
  const r = spawnSync(resolved.bin, args, {
    encoding: "utf8",
    cwd: opts.cwd,
    env: {
      ...env,
      PATH: `${path.dirname(resolved.bin)}:${env.PATH || ""}`,
    },
  });
  return {
    code: r.status == null ? -1 : r.status,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
    bin: resolved.bin,
    method: resolved.method,
  };
}

/**
 * Publish a draft PR before gate mint or PC merge.
 * Returns ok:true when already non-draft or after successful `origin pr ready`.
 *
 * Origin draft detection uses `status` only (`"draft"` | `"open"` | `"merged"` |
 * `"closed"`). Do NOT request `--json isDraft` — PC Origin CLI rejects unknown
 * field `isDraft` ("Unknown JSON field(s): isDraft").
 */
export function ensurePrPublished(opts: {
  repoDir: string;
  prNumber: number;
  env?: NodeJS.ProcessEnv;
}): {
  ok: boolean;
  wasDraft: boolean;
  published: boolean;
  detail: string;
  origin_exit_code: number | null;
  origin_stderr: string;
  origin_stdout: string;
  origin_bin: string;
} {
  const env = opts.env || process.env;
  const view = runOrigin(
    ["pr", "view", String(opts.prNumber), "--json", "status"],
    { cwd: opts.repoDir, env },
  );
  if (view.code !== 0) {
    return {
      ok: false,
      wasDraft: false,
      published: false,
      detail: `PR_VIEW_FAILED ${view.stderr || view.stdout}`,
      origin_exit_code: view.code,
      origin_stderr: view.stderr,
      origin_stdout: view.stdout,
      origin_bin: view.bin,
    };
  }
  let status = "";
  try {
    const j = JSON.parse(view.stdout) as {
      status?: string;
    };
    status = String(j.status || "").toLowerCase();
  } catch {
    return {
      ok: false,
      wasDraft: false,
      published: false,
      detail: "PR_VIEW_JSON_PARSE_FAILED",
      origin_exit_code: view.code,
      origin_stderr: view.stderr,
      origin_stdout: view.stdout,
      origin_bin: view.bin,
    };
  }
  // Proven against live Origin CLI: draft PRs report status="draft".
  if (status !== "draft") {
    return {
      ok: true,
      wasDraft: false,
      published: false,
      detail: `PR_ALREADY_PUBLISHED status=${status || "open"}`,
      origin_exit_code: view.code,
      origin_stderr: view.stderr,
      origin_stdout: view.stdout,
      origin_bin: view.bin,
    };
  }
  const ready = runOrigin(["pr", "ready", String(opts.prNumber)], {
    cwd: opts.repoDir,
    env,
  });
  if (ready.code !== 0) {
    return {
      ok: false,
      wasDraft: true,
      published: false,
      detail: `PR_READY_FAILED ${ready.stderr || ready.stdout}`,
      origin_exit_code: ready.code,
      origin_stderr: ready.stderr,
      origin_stdout: ready.stdout,
      origin_bin: ready.bin,
    };
  }
  return {
    ok: true,
    wasDraft: true,
    published: true,
    detail: "PR_PUBLISHED_VIA_ORIGIN_PR_READY",
    origin_exit_code: ready.code,
    origin_stderr: ready.stderr,
    origin_stdout: ready.stdout,
    origin_bin: ready.bin,
  };
}
