import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildStatusRows, generateImage, generateVideoClip, loadToolkitConfig, makeMusic } from "./index";

const repoRoot = process.cwd();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-cr-"));
function withGpu<T>(v: "0" | "1", fn: () => T): T {
  const prev = process.env.RICK_TOOLKIT_GPU;
  process.env.RICK_TOOLKIT_GPU = v;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.RICK_TOOLKIT_GPU;
    else process.env.RICK_TOOLKIT_GPU = prev;
  }
}

test("mock image is a real PNG, mock music a real WAV, mock video a marked placeholder", () => {
  const dir = tmp();
  try {
    const img = generateImage({ prompt: "a red fox", out: path.join(dir, "i.png"), repoRoot, mock: true });
    assert.equal(fs.readFileSync(img.out).subarray(1, 4).toString(), "PNG");
    const mus = makeMusic({ prompt: "calm piano", out: path.join(dir, "m.wav"), repoRoot, mock: true });
    assert.equal(fs.readFileSync(mus.out).subarray(0, 4).toString(), "RIFF");
    const vid = generateVideoClip({ prompt: "waves", out: path.join(dir, "v.mp4"), repoRoot, mock: true });
    assert.match(vid.out, /\.mp4\.mock$/);
    assert.match(fs.readFileSync(vid.out, "utf8"), /RICK_MOCK_VIDEO/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("bad input is refused before anything runs", () => {
  assert.throws(() => generateImage({ prompt: " ", out: "a.png", repoRoot, mock: true }), /empty_prompt/);
  assert.throws(() => generateImage({ prompt: "x", out: "a.jpg", repoRoot, mock: true }), /must_be_png/);
  assert.throws(() => makeMusic({ prompt: "x", out: "a.mp3", repoRoot, mock: true }), /must_be_wav/);
  assert.throws(() => generateVideoClip({ prompt: "x", out: "a.gif", repoRoot, mock: true }), /must_be_mp4/);
});

test("without a GPU the real engines say they are waiting for the GPU; with one but no install they say not installed", () => {
  withGpu("0", () => {
    assert.throws(() => generateImage({ prompt: "x", out: "a.png", repoRoot }), /waiting_for_gpu:flux/);
    assert.throws(() => makeMusic({ prompt: "x", out: "a.wav", repoRoot }), /waiting_for_gpu:ace-step/);
    assert.throws(() => generateVideoClip({ prompt: "x", out: "a.mp4", repoRoot }), /waiting_for_gpu:wan/);
  });
  withGpu("1", () => {
    assert.throws(() => generateImage({ prompt: "x", out: "a.png", repoRoot }), /engine_not_installed:flux/);
  });
});

test("status rows: image, music and video show waiting_for_gpu on this PC", () => {
  const rows = buildStatusRows(loadToolkitConfig(repoRoot), { repoRoot, gpu: false });
  for (const cap of ["rick-image", "rick-music", "rick-video"]) assert.equal(rows.find((r) => r.capability === cap)?.state, "waiting_for_gpu", cap);
});

test("Wan 2.2, Mochi 1, FLUX and ACE-Step are Apache-2.0 in config; Mochi is the video fallback", () => {
  const caps = loadToolkitConfig(repoRoot).capabilities;
  for (const [c, e] of [["rick-image", "flux"], ["rick-music", "ace-step"], ["rick-video", "wan"], ["rick-video", "mochi"]] as const) {
    assert.equal(caps[c]!.engines[e].license, "Apache-2.0", `${c}/${e}`);
  }
  assert.deepEqual(caps["rick-video"]!.fallback, ["mochi"]);
});
