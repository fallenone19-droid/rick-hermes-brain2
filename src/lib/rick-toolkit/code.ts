import { spawnSync } from "node:child_process";
import { isEngineInstalled, loadToolkitConfig, resolveInstalledPath } from "./registry";
import { SAFE_PY_ENV } from "./python";

export type AiderArgsOpts = {
  model: string;
  /** Files to put in the chat. */
  files?: string[];
  message?: string;
  /** Show the edits without writing them. Default true: Rick turns it off per task, never by default. */
  dryRun?: boolean;
};

/**
 * The only way Rick builds an Aider command line. Safe defaults: no analytics, no update checks, no auto-commits,
 * no .gitignore edits, never "yes to everything". Returns arguments, not a shell string (no injection).
 */
export function buildAiderArgs(o: AiderArgsOpts): string[] {
  if (!o.model.trim()) throw new Error("rick_code_model_required");
  const args = ["--no-analytics", "--no-check-update", "--no-show-model-warnings", "--no-auto-commits", "--no-gitignore", "--no-pretty", "--model", o.model];
  if (o.dryRun !== false) args.push("--dry-run");
  if (o.message) args.push("--message", o.message);
  for (const f of o.files ?? []) {
    if (f.startsWith("-")) throw new Error("rick_code_bad_file");
    args.push(f);
  }
  return args;
}

export type RepoMapResult = { capability: "rick-code"; engine: string; mock: boolean; map: string };

/**
 * rick-code, safe half: Aider's repo map of a git repo (tree-sitter, no model call, nothing written).
 * Editing with a model is deliberately not exposed: wiring a coding worker into worker launching is the core loop (RED gate).
 */
export function repoMap(repoDir: string, opts: { repoRoot?: string; mock?: boolean } = {}): RepoMapResult {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-code"];
  if (!cap) throw new Error("rick_code_not_configured");
  if (opts.mock) return { capability: "rick-code", engine: cap.engine, mock: true, map: "[mock repo map]" };
  const engine = cap.engines[cap.engine];
  if (engine?.blocked) throw new Error(`rick_code_license_blocked:${cap.engine}`);
  if (engine?.unavailable) throw new Error(`rick_code_engine_unavailable:${cap.engine}`);
  if (!engine || !isEngineInstalled(engine, repoRoot)) throw new Error(`rick_code_engine_not_installed:${cap.engine}`);
  const bin = resolveInstalledPath(engine.installedAt!, repoRoot);
  const r = spawnSync(bin, [...buildAiderArgs({ model: cap.settings?.model ?? "ollama/qwen2.5-coder:7b" }).filter((a) => a !== "--dry-run"), "--show-repo-map"], {
    cwd: repoDir,
    encoding: "utf8",
    timeout: 120_000,
    env: { ...process.env, ...SAFE_PY_ENV, AIDER_ANALYTICS: "false", AIDER_CHECK_UPDATE: "false" },
  });
  if (r.status !== 0) throw new Error(`rick_code_aider_failed:${(r.stderr || r.stdout || "").slice(-300)}`);
  return { capability: "rick-code", engine: cap.engine, mock: false, map: r.stdout };
}
