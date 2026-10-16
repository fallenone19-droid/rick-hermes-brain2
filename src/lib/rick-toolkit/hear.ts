import { isEngineInstalled, loadToolkitConfig } from "./registry";
import { engineInstalledPython, runPythonJson } from "./python";

export type HearResult = { capability: "rick-hear"; engine: string; mock: boolean; text: string; language: string; seconds: number };

/** rick-hear: speech to text. Rick calls this, never the vendor. */
export function hear(opts: { path: string; repoRoot?: string; mock?: boolean; language?: string }): HearResult {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-hear"];
  if (!cap) throw new Error("rick_hear_not_configured");
  if (opts.mock) {
    return { capability: "rick-hear", engine: cap.engine, mock: true, text: "[mock transcript]", language: opts.language ?? "en", seconds: 0 };
  }
  const engine = cap.engines[cap.engine];
  if (engine?.blocked) throw new Error(`rick_hear_license_blocked:${cap.engine}`);
  if (!engine || !isEngineInstalled(engine, repoRoot)) throw new Error(`rick_hear_engine_not_installed:${cap.engine}`);
  const r = runPythonJson<{ text: string; language: string; seconds: number }>({
    repoRoot,
    python: engineInstalledPython(repoRoot, "rick-hear", cap.engine),
    script: "hear/hear_runner.py",
    input: { path: opts.path, model: cap.settings?.model ?? "base.en", language: opts.language ?? "en" },
  });
  return { capability: "rick-hear", engine: cap.engine, mock: false, ...r };
}
