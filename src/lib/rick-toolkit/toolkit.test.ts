import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildPromptfooConfig,
  buildStatusRows,
  engineStatus,
  isEngineInstalled,
  loadRubrics,
  loadToolkitConfig,
  portableCases,
  runToolkitEvals,
  writeStatusFile,
} from "./index";

const repoRoot = process.cwd();

test("config loads and every engine has a pinned version and license", () => {
  const cfg = loadToolkitConfig(repoRoot);
  for (const cap of Object.values(cfg.capabilities)) {
    assert.ok(cap!.engines[cap!.engine], "main engine configured");
    for (const e of Object.values(cap!.engines)) {
      assert.ok(e.pinned && e.license);
      assert.doesNotMatch(e.license, /GPL|AGPL|community/i);
    }
  }
});

test("a GPU engine reports waiting_for_gpu without a GPU, and installed with one", () => {
  const e = { pinned: "1.0", license: "Apache-2.0", needsGpu: true };
  assert.equal(engineStatus("rick-brain", "vllm", e, { gpu: false }).state, "waiting_for_gpu");
  assert.equal(engineStatus("rick-brain", "vllm", e, { gpu: true }).state, "installed");
});

test("a missing install is an error row, an unknown engine too", () => {
  const e = { pinned: "1.0", license: "MIT", needsGpu: false, installedAt: "rick/toolkit/does-not-exist" };
  assert.equal(engineStatus("rick-evals", "x", e, { repoRoot }).state, "error");
  assert.equal(engineStatus("rick-evals", "nope", undefined, { repoRoot }).state, "error");
});

test("status file is written under rick-toolkit/status.json", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-tk-"));
  try {
    const file = writeStatusFile(tmp, buildStatusRows(loadToolkitConfig(repoRoot), { repoRoot, gpu: false }));
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(parsed.kind, "rick_toolkit_status_v1");
    assert.ok(parsed.rows.length >= 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("promptfoo config has one test per case and one assertion per rubric check", () => {
  const rubrics = loadRubrics(repoRoot);
  const cases = portableCases();
  const cfg = buildPromptfooConfig(cases, rubrics);
  assert.equal(cfg.tests.length, cases.length);
  assert.equal(cfg.providers[0], "echo");
  for (const [i, t] of cfg.tests.entries()) assert.equal(t.assert.length, rubrics[cases[i].area].length);
});

test("mock mode answers without spawning anything", () => {
  const r = runToolkitEvals({ repoRoot, mock: true });
  assert.equal(r.mock, true);
  assert.equal(r.engine, "promptfoo");
});

test("builtin engine passes the golden fixtures", () => {
  const r = runToolkitEvals({ repoRoot, engine: "builtin" });
  assert.equal(r.engine, "builtin");
  assert.equal(r.ok, true, JSON.stringify(r.failed));
});

test("falls back when the requested engine is not installed", () => {
  // Point at a temp copy of the config whose main engine path does not exist.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-tk-root-"));
  try {
    fs.cpSync(path.join(repoRoot, "rick", "toolkit"), path.join(tmp, "rick", "toolkit"), {
      recursive: true,
      filter: (src) => !src.includes("node_modules"),
    });
    const r = runToolkitEvals({ repoRoot: tmp });
    assert.equal(r.skipped[0].engine, "promptfoo");
    assert.equal(r.skipped[0].reason, "not_installed");
    assert.notEqual(r.engine, "promptfoo");
    assert.equal(r.requestedEngine, "promptfoo");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// Real-engine runs: only when the pinned engines are installed on this PC.
const pf = fs.existsSync(path.join(repoRoot, "rick/toolkit/evals/node_modules/promptfoo"));
test("promptfoo engine runs the golden cases for real", { skip: !pf, timeout: 200_000 }, () => {
  const r = runToolkitEvals({ repoRoot, engine: "promptfoo" });
  assert.equal(r.engine, "promptfoo");
  assert.equal(r.ok, true, JSON.stringify(r.failed));
  assert.equal(r.total, portableCases().length);
});
const de = fs.existsSync(path.join(os.homedir(), ".rick-toolkit/venvs/evals/bin/python"));
test("deepeval engine runs the golden cases for real", { skip: !de, timeout: 200_000 }, () => {
  const r = runToolkitEvals({ repoRoot, engine: "deepeval" });
  assert.equal(r.engine, "deepeval");
  assert.equal(r.ok, true, JSON.stringify(r.failed));
});

test("every installed engine is recorded in the toolkit asset library and passes the license rule", async () => {
  const { validateAssetLibrary } = await import("@/lib/rick-asset-library/validate");
  const lib = JSON.parse(fs.readFileSync(path.join(repoRoot, "rick", "toolkit", "ASSETS.json"), "utf8"));
  const v = validateAssetLibrary(lib);
  assert.equal(v.ok, true, JSON.stringify(v.issues));
  const names = lib.assets.map((a: { displayName: string }) => a.displayName).join("|");
  for (const [id, cap] of Object.entries(loadToolkitConfig(repoRoot).capabilities)) {
    for (const [eid, e] of Object.entries(cap!.engines)) {
      if (e.installedAt && !e.blocked && isEngineInstalled(e, repoRoot)) assert.match(names, new RegExp(eid, "i"), `${id}/${eid} missing from ASSETS.json`);
    }
  }
});

// License scan of what is actually installed (the top-level LICENSE is not enough: see sharp-libvips, espeak-ng).
import { scanNodeModules, scanPythonVenv } from "./license-scan";
const nm = path.join(repoRoot, "rick/toolkit/evals/node_modules");
test("promptfoo's installed npm tree has no copyleft package (sharp's LGPL libvips is omitted)", { skip: !fs.existsSync(nm) }, () => {
  const { disallowed, unusual } = scanNodeModules(nm);
  // node-forge is "(BSD-3-Clause OR GPL-2.0)": we take BSD-3-Clause, which classifyLicense already treats as allowed.
  assert.deepEqual(disallowed.map((f) => `${f.name}@${f.version} ${f.license}`), []);
  // Known, reported to Michael (REPORT.md): the Artistic-2.0 bevry packages and argparse (PSF-2.0) are not on the allowed list. Anything else new fails here.
  // argparse is PSF-2.0 (the Python license; the policy lists "python-2.0" but not that SPDX spelling).
  const known = new Set(["istextorbinary", "editions", "version-range", "textextensions", "binaryextensions", "argparse"]);
  assert.deepEqual(unusual.filter((f) => !known.has(f.name)).map((f) => `${f.name} ${f.license}`), []);
});
const evalsPy = path.join(os.homedir(), ".rick-toolkit/venvs/evals/bin/python");
test("DeepEval's venv has no copyleft package", { skip: !fs.existsSync(evalsPy) }, () => {
  assert.deepEqual(scanPythonVenv(evalsPy, repoRoot), []);
});
