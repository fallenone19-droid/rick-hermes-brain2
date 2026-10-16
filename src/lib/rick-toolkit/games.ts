import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isEngineInstalled, loadToolkitConfig, resolveInstalledPath, toolkitRoot } from "./registry";
import { engineInstalledPython, runPythonJson } from "./python";
import { playwrightEnv } from "./research";

export type PhaserCheck = { capability: "rick-games"; engine: "phaser"; mock: boolean; ready: boolean; scoreBefore: number; scoreAfter: number; coinsAfter: number; canvas: [number, number]; errors: string[] };
export type GodotCheck = { capability: "rick-games"; engine: "godot"; mock: boolean; version: string; output: string };

function gamesCap(repoRoot: string) {
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-games"];
  if (!cap) throw new Error("rick_games_not_configured");
  return cap;
}

/** Open the Phaser starter (or another Phaser game page) in headless Chromium and prove it runs: a player moves, a coin is collected. */
export function checkPhaserGame(opts: { repoRoot?: string; mock?: boolean; htmlPath?: string } = {}): PhaserCheck {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = gamesCap(repoRoot);
  if (opts.mock) return { capability: "rick-games", engine: "phaser", mock: true, ready: true, scoreBefore: 0, scoreAfter: 10, coinsAfter: 3, canvas: [640, 480], errors: [] };
  const phaser = cap.engines.phaser;
  if (!phaser || !isEngineInstalled(phaser, repoRoot)) throw new Error("rick_games_phaser_not_installed");
  const html = opts.htmlPath ?? path.join(toolkitRoot(repoRoot), "games", "phaser-starter", "index.html");
  const r = runPythonJson<Omit<PhaserCheck, "capability" | "engine" | "mock">>({
    repoRoot,
    python: engineInstalledPython(repoRoot, "rick-research", "playwright"),
    script: "games/phaser_check.py",
    input: { url: pathToFileURL(html).href },
    env: playwrightEnv(repoRoot),
    timeoutMs: 90_000,
  });
  return { capability: "rick-games", engine: "phaser", mock: false, ...r };
}

/** Run a Godot script headless (a Windows .exe driven from WSL). The script must print a line the caller can read. */
export function runGodotHeadless(projectDir: string, script: string, opts: { repoRoot?: string; mock?: boolean } = {}): GodotCheck {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = gamesCap(repoRoot);
  if (opts.mock) return { capability: "rick-games", engine: "godot", mock: true, version: "mock", output: "RICK_GODOT_OK mock" };
  const godot = cap.engines.godot;
  if (!godot || !isEngineInstalled(godot, repoRoot)) throw new Error("rick_games_godot_not_installed");
  if (!/^res:\/\/[\w./-]+\.gd$/.test(script)) throw new Error("rick_games_bad_script");
  const exe = resolveInstalledPath(godot.installedAt!, repoRoot);
  const r = spawnSync(exe, ["--headless", "--path", ".", "--script", script], { cwd: projectDir, encoding: "utf8", timeout: 120_000 });
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  if (r.status !== 0) throw new Error(`rick_games_godot_failed:${output.slice(-300)}`);
  const version = /Godot Engine v([\w.]+)/.exec(output)?.[1] ?? "?";
  return { capability: "rick-games", engine: "godot", mock: false, version, output: output.trim() };
}
