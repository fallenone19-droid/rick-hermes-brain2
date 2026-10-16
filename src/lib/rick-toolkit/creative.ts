import fs from "node:fs";
import zlib from "node:zlib";
import { detectGpu, isEngineInstalled, loadToolkitConfig } from "./registry";
import { engineInstalledPython, runPythonJson } from "./python";
import { silentWav } from "./voice";
import type { RickToolkitCapability } from "./types";

export type CreativeResult = { capability: RickToolkitCapability; engine: string; mock: boolean; out: string };

/** A valid 64x64 flat-grey PNG, so mock mode still hands pipelines a real image. */
export function placeholderPng(): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return ~c >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const body = Buffer.concat([Buffer.from(t), d]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const w = 64;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(w, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 128)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(Array.from({ length: w }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function prepare(cap: RickToolkitCapability, opts: { repoRoot?: string; engine?: string }) {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const c = loadToolkitConfig(repoRoot).capabilities[cap];
  if (!c) throw new Error(`${cap.replace("-", "_")}_not_configured`);
  const id = opts.engine ?? c.engine;
  return { repoRoot, c, id, engine: c.engines[id], tag: cap.replace("-", "_") };
}

/** Shared gate for engines that need the 3090 PC: unknown engine, blocked, no GPU here, or not installed. */
function gate(cap: RickToolkitCapability, opts: { repoRoot?: string; engine?: string }) {
  const p = prepare(cap, opts);
  if (!p.engine) throw new Error(`${p.tag}_engine_not_configured:${p.id}`);
  if (p.engine.blocked) throw new Error(`${p.tag}_license_blocked:${p.id}`);
  if (p.engine.unavailable) throw new Error(`${p.tag}_engine_unavailable:${p.id}`);
  if (p.engine.needsGpu && !detectGpu()) throw new Error(`${p.tag}_waiting_for_gpu:${p.id}`);
  if (!isEngineInstalled(p.engine, p.repoRoot)) throw new Error(`${p.tag}_engine_not_installed:${p.id}`);
  return p;
}

/** rick-image: a prompt to a PNG. Real engine (FLUX.1 schnell) waits for the 3090 PC. */
export function generateImage(opts: { prompt: string; out: string; repoRoot?: string; mock?: boolean; width?: number; height?: number; seed?: number }): CreativeResult {
  if (!opts.prompt.trim()) throw new Error("rick_image_empty_prompt");
  if (!/\.png$/i.test(opts.out)) throw new Error("rick_image_out_must_be_png");
  if (opts.mock) {
    const p = prepare("rick-image", opts);
    fs.writeFileSync(opts.out, placeholderPng());
    return { capability: "rick-image", engine: p.id, mock: true, out: opts.out };
  }
  const p = gate("rick-image", opts);
  runPythonJson({ repoRoot: p.repoRoot, python: engineInstalledPython(p.repoRoot, "rick-image", p.id), script: "image/flux_runner.py", input: { prompt: opts.prompt, out: opts.out, width: opts.width ?? 1024, height: opts.height ?? 1024, seed: opts.seed ?? 0 }, timeoutMs: 900_000 });
  return { capability: "rick-image", engine: p.id, mock: false, out: opts.out };
}

/** rick-music: a prompt to a WAV. Real engine (ACE-Step) waits for the 3090 PC; its runner is written there after the license scan. */
export function makeMusic(opts: { prompt: string; out: string; seconds?: number; repoRoot?: string; mock?: boolean }): CreativeResult {
  if (!opts.prompt.trim()) throw new Error("rick_music_empty_prompt");
  if (!/\.wav$/i.test(opts.out)) throw new Error("rick_music_out_must_be_wav");
  if (opts.mock) {
    const p = prepare("rick-music", opts);
    fs.writeFileSync(opts.out, silentWav(Math.min(opts.seconds ?? 1, 5)));
    return { capability: "rick-music", engine: p.id, mock: true, out: opts.out };
  }
  gate("rick-music", opts);
  throw new Error("rick_music_runner_not_written: ACE-Step runner is added on the 3090 PC after its dependency tree passes the license scan");
}

/** rick-video: a prompt to a clip through the rick-studio wan-clip service (Wan 2.2, Mochi 1 as fallback). Waits for the 3090 PC. */
export function generateVideoClip(opts: { prompt: string; out: string; repoRoot?: string; mock?: boolean; engine?: string }): CreativeResult {
  if (!opts.prompt.trim()) throw new Error("rick_video_empty_prompt");
  if (!/\.mp4$/i.test(opts.out)) throw new Error("rick_video_out_must_be_mp4");
  if (opts.mock) {
    const p = prepare("rick-video", opts);
    // Not a real video: no ffmpeg here. The marker file keeps callers' paths honest in tests.
    fs.writeFileSync(`${opts.out}.mock`, "RICK_MOCK_VIDEO\n");
    return { capability: "rick-video", engine: p.id, mock: true, out: `${opts.out}.mock` };
  }
  gate("rick-video", opts);
  throw new Error("rick_video_not_wired: the rick-studio wan-clip service call is wired when the 3090 PC runs it");
}
