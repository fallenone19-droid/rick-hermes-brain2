import fs from "node:fs";
import { detectGpu, isEngineInstalled, loadToolkitConfig } from "./registry";
import { engineInstalledPython, runPythonJson } from "./python";

export type VoiceResult = {
  capability: "rick-voice";
  engine: string;
  mock: boolean;
  path: string;
  seconds: number;
  sampleRate: number;
};

/** A valid 0.1 s silent mono 16-bit WAV, so mock mode still hands pipelines a real file. */
export function silentWav(seconds = 0.1, rate = 24000): Buffer {
  const n = Math.round(seconds * rate);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + n * 2, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(n * 2, 40);
  return Buffer.concat([h, Buffer.alloc(n * 2)]);
}

/** rick-voice: text to a WAV file. Engine is chosen in toolkit.config.json (or `engine`). */
export function speak(opts: { text: string; out: string; repoRoot?: string; mock?: boolean; engine?: string; voice?: string }): VoiceResult {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-voice"];
  if (!cap) throw new Error("rick_voice_not_configured");
  const id = opts.engine ?? cap.engine;
  if (!opts.text.trim()) throw new Error("rick_voice_empty_text");
  if (opts.mock) {
    fs.writeFileSync(opts.out, silentWav());
    return { capability: "rick-voice", engine: id, mock: true, path: opts.out, seconds: 0.1, sampleRate: 24000 };
  }
  const engine = cap.engines[id];
  if (!engine) throw new Error(`rick_voice_engine_not_configured:${id}`);
  if (engine.blocked) throw new Error(`rick_voice_license_blocked:${id}`);
  if (engine.needsGpu && !detectGpu()) throw new Error(`rick_voice_waiting_for_gpu:${id}`);
  if (!isEngineInstalled(engine, repoRoot)) throw new Error(`rick_voice_engine_not_installed:${id}`);
  const r = runPythonJson<{ path: string; seconds: number; sampleRate: number }>({
    repoRoot,
    python: engineInstalledPython(repoRoot, "rick-voice", id),
    script: "voice/voice_runner.py",
    input: {
      engine: id,
      text: opts.text,
      out: opts.out,
      voice: opts.voice ?? cap.settings?.voice ?? "af_heart",
      description: cap.settings?.parlerDescription,
      seed: Number(cap.settings?.parlerSeed ?? 42),
      model: cap.settings?.parlerModel,
    },
  });
  return { capability: "rick-voice", engine: id, mock: false, ...r };
}
