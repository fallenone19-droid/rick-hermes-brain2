import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import type {
  RickToolkitCapability,
  RickToolkitConfig,
  RickToolkitEngineConfig,
  RickToolkitStatusFile,
  RickToolkitStatusRow,
} from "./types";

export function toolkitRoot(repoRoot = process.cwd()): string {
  return path.join(repoRoot, "rick", "toolkit");
}

export function loadToolkitConfig(repoRoot = process.cwd()): RickToolkitConfig {
  const file = path.join(toolkitRoot(repoRoot), "toolkit.config.json");
  const parsed = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")) as RickToolkitConfig;
  if (parsed.schema !== "rick-toolkit-config-v1") throw new Error("toolkit_config_schema");
  return parsed;
}

export function resolveInstalledPath(p: string, repoRoot = process.cwd()): string {
  if (p.startsWith("~/")) return path.join(os.homedir(), p.slice(2));
  return path.resolve(repoRoot, p);
}

export function isEngineInstalled(engine: RickToolkitEngineConfig, repoRoot = process.cwd()): boolean {
  if (!engine.installedAt) return true; // in-repo engine
  return fs.existsSync(resolveInstalledPath(engine.installedAt, repoRoot));
}

/** RICK_TOOLKIT_GPU=1 forces on, =0 forces off; otherwise an NVIDIA driver on PATH counts. */
export function detectGpu(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.RICK_TOOLKIT_GPU === "1") return true;
  if (env.RICK_TOOLKIT_GPU === "0") return false;
  const r = spawnSync("nvidia-smi", ["-L"], { encoding: "utf8", timeout: 5000 });
  return r.status === 0 && /GPU \d+/.test(r.stdout || "");
}

export function engineStatus(
  capability: RickToolkitCapability,
  engineId: string,
  engine: RickToolkitEngineConfig | undefined,
  opts: { repoRoot?: string; gpu?: boolean; mock?: boolean; now?: Date } = {},
): RickToolkitStatusRow {
  const checkedAt = (opts.now ?? new Date()).toISOString();
  const base = { capability, engine: engineId, checkedAt, mock: Boolean(opts.mock) };
  if (!engine) {
    return { ...base, pinned: "?", state: "error", detail: `engine_not_configured:${engineId}` };
  }
  const row = { ...base, pinned: engine.pinned };
  if (engine.unavailable) return { ...row, state: "error", detail: `unavailable: ${engine.unavailable}` };
  if (engine.blocked) return { ...row, state: "error", detail: `license_blocked: ${engine.blocked}` };
  if (engine.needsGpu && !(opts.gpu ?? detectGpu())) {
    return { ...row, state: "waiting_for_gpu", detail: "needs the 3090 PC; framework and mock mode only here" };
  }
  if (!isEngineInstalled(engine, opts.repoRoot)) {
    return { ...row, state: "error", detail: `not_installed:${engine.installedAt}` };
  }
  return { ...row, state: "installed", detail: opts.mock ? "mock mode" : "ok" };
}

export function buildStatusRows(
  config: RickToolkitConfig,
  opts: { repoRoot?: string; gpu?: boolean; mock?: boolean; now?: Date } = {},
): RickToolkitStatusRow[] {
  const gpu = opts.gpu ?? detectGpu();
  return (Object.entries(config.capabilities) as [RickToolkitCapability, NonNullable<RickToolkitConfig["capabilities"][RickToolkitCapability]>][])
    .map(([cap, c]) => engineStatus(cap, c.engine, c.engines[c.engine], { ...opts, gpu }));
}

export function writeStatusFile(hermesHome: string, rows: RickToolkitStatusRow[]): string {
  const dir = path.join(hermesHome, "rick-toolkit");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "status.json");
  const payload: RickToolkitStatusFile = { kind: "rick_toolkit_status_v1", rows };
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return file;
}
