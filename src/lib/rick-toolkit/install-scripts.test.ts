import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const dir = path.join(process.cwd(), "rick/toolkit/install-3090");
const scripts = fs.readdirSync(dir).filter((f) => f.endsWith(".sh") && f !== "lib.sh");
const sh = (cmd: string, env: Record<string, string> = {}) => spawnSync("bash", ["-c", cmd], { encoding: "utf8", env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv });

test("there is a script per GPU group, and none for the license-blocked ones", () => {
  assert.deepEqual(scripts.sort(), ["brain.sh", "code.sh", "image.sh", "train.sh", "video.sh"]);
});

test("every script parses, sources lib.sh, ends with the license scan, and never names an excluded package as an install", () => {
  for (const s of scripts.concat("lib.sh")) {
    assert.equal(sh(`bash -n ${path.join(dir, s)}`).status, 0, s);
  }
  for (const s of scripts) {
    const text = fs.readFileSync(path.join(dir, s), "utf8");
    assert.match(text, /source "\$\(dirname "\$0"\)\/lib\.sh"/, s);
    const lines = text.trim().split("\n");
    assert.match(lines[lines.length - 1], /^license_scan \w/, `${s} must end with the license scan`);
    assert.match(text, /require_approval/, s);
    for (const line of lines.filter((l) => l.startsWith("pip_install"))) {
      assert.doesNotMatch(line, /\b(unsloth|axolotl|openhands-ai|chatterbox|kokoro|misaki|phonemizer|pykakasi|faster-whisper)\b/i, `${s}: ${line}`);
    }
  }
});

test("--dry-run prints the plan, exits 0, and installs nothing", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-3090-"));
  try {
    for (const s of scripts) {
      const r = sh(`bash ${path.join(dir, s)} --dry-run`, { RICK_TOOLKIT_HOME: home, TORCH_INDEX: "https://download.pytorch.org/whl/cu128", WAN_CLIP_DIR: "/x" });
      assert.equal(r.status, 0, `${s}: ${r.stderr}`);
      assert.match(r.stdout, /license scan/, s);
    }
    assert.equal(fs.existsSync(path.join(home, "venvs")), false, "dry run created a venv");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a real run is refused without the checker's approval flag, and without a GPU on this PC", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-3090-"));
  try {
    const noApproval = sh(`bash ${path.join(dir, "train.sh")}`, { RICK_TOOLKIT_HOME: home, TORCH_INDEX: "x" });
    assert.equal(noApproval.status, 3);
    assert.match(noApproval.stderr, /approved-by-checker/);
    const noGpu = sh(`bash ${path.join(dir, "train.sh")} --approved-by-checker`, { RICK_TOOLKIT_HOME: home, TORCH_INDEX: "x" });
    if (spawnSync("bash", ["-c", "command -v nvidia-smi"]).status !== 0) {
      assert.equal(noGpu.status, 4);
      assert.match(noGpu.stderr, /no NVIDIA GPU/);
    }
    assert.equal(fs.existsSync(path.join(home, "venvs")), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("lib guards: unpinned package refused, weights over 5 GB refused, flagged licenses stop the install", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-3090-"));
  try {
    const lib = path.join(dir, "lib.sh");
    const unpinned = sh(`source ${lib} --dry-run; pip_install x requests`, { RICK_TOOLKIT_HOME: home });
    assert.equal(unpinned.status, 6);
    assert.match(unpinned.stderr, /unpinned/);
    const pinned = sh(`source ${lib} --dry-run; pip_install x requests==2.34.2`, { RICK_TOOLKIT_HOME: home });
    assert.equal(pinned.status, 0, pinned.stderr);
    const big = sh(`source ${lib}; weights_guard big 24`, { RICK_TOOLKIT_HOME: home });
    assert.equal(big.status, 7);
    assert.match(big.stderr, /Michael's OK/);
    assert.equal(sh(`source ${lib} --michael-ok-weights; weights_guard big 24`, { RICK_TOOLKIT_HOME: home }).status, 0);
    assert.equal(sh(`source ${lib}; weights_guard small 3`, { RICK_TOOLKIT_HOME: home }).status, 0);
    // A fake venv whose "python" reports a flagged package makes license_scan stop with exit 8.
    const fake = path.join(home, "venvs", "v", "bin");
    fs.mkdirSync(fake, { recursive: true });
    fs.writeFileSync(path.join(fake, "python"), '#!/usr/bin/env bash\necho \'[{"name":"badpkg","version":"1","license":"GPL-3.0"}]\'\n', { mode: 0o755 });
    const flagged = sh(`source ${lib}; license_scan v`, { RICK_TOOLKIT_HOME: home });
    assert.equal(flagged.status, 8);
    assert.match(flagged.stderr, /LICENSE SCAN FLAGGED/);
    fs.writeFileSync(path.join(fake, "python"), "#!/usr/bin/env bash\necho '[]'\n", { mode: 0o755 });
    assert.equal(sh(`source ${lib}; license_scan v`, { RICK_TOOLKIT_HOME: home }).status, 0);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
