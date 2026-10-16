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
  const voice = rows.find((r) => r.capability === "rick-voice")!;
  assert.equal(voice.state, "error");
  assert.match(voice.detail, /license_blocked.*GPL/);
  assert.throws(() => speak({ text: "hi", out: "/tmp/x.wav", repoRoot }), /license_blocked:kokoro/);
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
