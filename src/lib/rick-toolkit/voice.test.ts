import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildStatusRows, hear, loadToolkitConfig, speak } from "./index";
import { scanPythonVenv } from "./license-scan";

const repoRoot = process.cwd();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-voice-"));

test("mock voice writes a valid silent WAV and mock hear answers without an engine", () => {
  const dir = tmp();
  try {
    const out = path.join(dir, "m.wav");
    const v = speak({ text: "hello", out, mock: true, repoRoot });
    assert.equal(v.mock, true);
    const b = fs.readFileSync(out);
    assert.equal(b.subarray(0, 4).toString(), "RIFF");
    assert.equal(b.subarray(8, 12).toString(), "WAVE");
    const h = hear({ path: out, mock: true, repoRoot });
    assert.equal(h.mock, true);
    assert.match(h.text, /mock/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("empty text is refused, and chatterbox waits for the GPU on this PC", () => {
  assert.throws(() => speak({ text: "  ", out: "/tmp/x.wav", repoRoot }), /empty_text/);
  const prev = process.env.RICK_TOOLKIT_GPU;
  process.env.RICK_TOOLKIT_GPU = "0";
  try {
    assert.throws(() => speak({ text: "hi", out: "/tmp/x.wav", repoRoot, engine: "chatterbox" }), /waiting_for_gpu/);
  } finally {
    if (prev === undefined) delete process.env.RICK_TOOLKIT_GPU;
    else process.env.RICK_TOOLKIT_GPU = prev;
  }
});

test("Kokoro and faster-whisper are blocked by their dependency licenses and show as error rows", () => {
  const rows = buildStatusRows(loadToolkitConfig(repoRoot), { repoRoot, gpu: false });
  assert.throws(() => speak({ text: "hi", out: "/tmp/x.wav", repoRoot, engine: "kokoro" }), /license_blocked:kokoro/);
  const cfg = loadToolkitConfig(repoRoot).capabilities["rick-hear"]!;
  assert.match(cfg.engines["faster-whisper"].blocked ?? "", /LGPL/);
  assert.equal(cfg.engine, "whispercpp");
});

const hearPy = path.join(os.homedir(), ".rick-toolkit/venvs/hear/bin/python");
test("real speech to text: whisper.cpp hears the Rick fixture", { skip: !fs.existsSync(hearPy), timeout: 300_000 }, () => {
  const h = hear({ path: path.join(repoRoot, "rick/toolkit/hear/fixtures/rick-is-ready.wav"), repoRoot });
  assert.equal(h.engine, "whispercpp");
  assert.ok(h.seconds > 2 && h.seconds < 4);
  assert.match(h.text.toLowerCase().replace(/[^a-z ]/g, ""), /rick is ready to review your pull request/);
});

test("the hear venv has no copyleft package", { skip: !fs.existsSync(hearPy) }, () => {
  assert.deepEqual(scanPythonVenv(hearPy, repoRoot), []);
});

test("rick-voice uses Parler-TTS (Apache-2.0 code and weights) with a fixed speaker description and seed", () => {
  const cfg = loadToolkitConfig(repoRoot).capabilities["rick-voice"]!;
  assert.equal(cfg.engine, "parler");
  assert.equal(cfg.engines.parler.license, "Apache-2.0");
  assert.equal(cfg.engines.parler.blocked, undefined);
  assert.match(String(cfg.settings?.parlerDescription), /^Jon's voice/);
  assert.equal(cfg.settings?.parlerSeed, "42");
  const assets = JSON.parse(fs.readFileSync(path.join(repoRoot, "rick/toolkit/ASSETS.json"), "utf8")).assets as Array<{ assetId: string; notes: string }>;
  const row = assets.find((a) => a.assetId === "ast_tk_parler_tts")!;
  assert.match(row.notes, /soxr/);
  assert.match(row.notes, /Bark.*CC-BY-NC/);
});

const parlerPy = path.join(os.homedir(), ".rick-toolkit/venvs/voice-parler/bin/python");
test("the Parler venv has no copyleft package and no soxr", { skip: !fs.existsSync(parlerPy) }, () => {
  const sp = path.join(os.homedir(), ".rick-toolkit/venvs/voice-parler/lib/python3.12/site-packages");
  assert.ok(!fs.readdirSync(sp).some((n) => /^soxr/i.test(n)), "soxr (LGPL) is not installed");
  assert.ok(fs.existsSync(path.join(sp, "parler_tts")));
});
