import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { isEngineInstalled, loadToolkitConfig, resolveInstalledPath } from "./registry";

export type InterpolateResult = { capability: "rick-upscale"; engine: "rife"; mock: boolean; out: string; gpu: string };

const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

function cap(repoRoot: string) {
  const c = loadToolkitConfig(repoRoot).capabilities["rick-upscale"];
  if (!c) throw new Error("rick_upscale_not_configured");
  return c;
}

/** Windows path of a WSL path (the ncnn-vulkan engines are Windows .exe files driven from WSL). */
function winPath(p: string): string {
  const r = spawnSync("wslpath", ["-w", p], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("rick_upscale_wslpath_failed");
  return r.stdout.trim();
}

/**
 * rick-upscale, smooth half: make the in-between frame of two images with RIFE (ncnn-vulkan, runs on the AMD card).
 * Files are staged under a Windows-side folder because the engine is a Windows program; the result is copied back.
 */
export function interpolateFrame(a: string, b: string, out: string, opts: { repoRoot?: string; mock?: boolean; model?: string } = {}): InterpolateResult {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const c = cap(repoRoot);
  for (const f of [a, b, out]) if (!IMAGE_EXT.test(f)) throw new Error("rick_upscale_bad_image_path");
  if (opts.mock) {
    fs.copyFileSync(a, out);
    return { capability: "rick-upscale", engine: "rife", mock: true, out, gpu: "mock" };
  }
  const engine = c.engines.rife;
  if (!engine || !isEngineInstalled(engine, repoRoot)) throw new Error("rick_upscale_rife_not_installed");
  const exe = resolveInstalledPath(engine.installedAt!, repoRoot);
  const stageRoot = c.settings?.stagingDir ?? "/mnt/c/Users/falle/Tools/tmp";
  fs.mkdirSync(stageRoot, { recursive: true });
  const stage = fs.mkdtempSync(path.join(stageRoot, "rick-rife-"));
  try {
    fs.copyFileSync(a, path.join(stage, "a.png"));
    fs.copyFileSync(b, path.join(stage, "b.png"));
    const r = spawnSync(exe, ["-0", winPath(path.join(stage, "a.png")), "-1", winPath(path.join(stage, "b.png")), "-o", winPath(path.join(stage, "mid.png")), "-m", opts.model ?? c.settings?.rifeModel ?? "rife-v4.6"], {
      cwd: path.dirname(exe),
      encoding: "utf8",
      timeout: 300_000,
    });
    const log = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    if (r.status !== 0 || !fs.existsSync(path.join(stage, "mid.png"))) throw new Error(`rick_upscale_rife_failed:${log.slice(-300)}`);
    fs.copyFileSync(path.join(stage, "mid.png"), out);
    return { capability: "rick-upscale", engine: "rife", mock: false, out, gpu: /\[0 ([^\]]+)\]/.exec(log)?.[1] ?? "?" };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

/** rick-upscale, sharpen half (Real-ESRGAN): waits for Michael's OK on the model weights' license. */
export function upscaleImage(_input: string, _out: string, opts: { repoRoot?: string; mock?: boolean } = {}): { mock: true } {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const e = cap(repoRoot).engines.realesrgan;
  if (opts.mock) return { mock: true };
  throw new Error(`rick_upscale_engine_unavailable:realesrgan:${e?.unavailable ?? "not configured"}`);
}
