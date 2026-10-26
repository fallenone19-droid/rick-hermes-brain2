/**
 * The training kit (rick/training): build the data from a fixture dataset, then run the whole LoRA pipeline on a tiny random model on CPU. Needs the Python venv from rick/training/requirements.txt
 * (RICK_TRAIN_PYTHON, default ~/rick-train-venv/bin/python); the tests that need torch skip on a machine without it, the license-gate tests only need Python.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const PY = process.env.RICK_TRAIN_PYTHON || path.join(os.homedir(), "rick-train-venv", "bin", "python");
const hasTorch = fs.existsSync(PY) && spawnSync(PY, ["-c", "import torch, transformers, peft"], { encoding: "utf8" }).status === 0;
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../rick/training"); // found from this file, not the current folder, so a run from elsewhere cannot read a different checkout
const py = (args: string[], timeout = 240_000) => spawnSync(fs.existsSync(PY) ? PY : "python3", args, { encoding: "utf8", timeout });

// built at run time so no key-shaped text sits in the file (the gate's secret scan would refuse it)
const FAKE_KEY = ["sk", "abcdefghijklmnop123456"].join("-");
const PLAN = (n: number) => `Step ${n}: read the file, change the one function, add a test that fails without the change, run the folder. `.repeat(4);

function fixture(): string {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "train-kit-"));
  const w = (rel: string, body: unknown) => {
    const f = path.join(home, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(body));
  };
  for (let i = 0; i < 12; i++) w(`rick-training-dataset/good/g${i}.json`, { id: `pr-${100 + i}`, label: "good", gold: i < 2, gradeBasis: "work", area: i % 2 ? "loop" : "income", task: `item-${i}: task ${i}`, plan: PLAN(i), keySteps: ["run the tests"] });
  w("rick-training-dataset/good/short.json", { id: "pr-900", label: "good", gradeBasis: "work", area: "loop", task: "t", plan: "too short" });
  w("rick-training-dataset/good/unjudged.json", { id: "pr-901", label: "good", gradeBasis: "process_only", area: "loop", task: "t", plan: PLAN(9) });
  w("rick-training-dataset/good/leaky.json", { id: "pr-902", label: "good", gradeBasis: "work", area: "loop", task: "t", plan: `${PLAN(1)} the key is ${FAKE_KEY}` });
  w("rick-training-dataset/good/private.json", { id: "pr-903", label: "good", gradeBasis: "work", area: "loop", task: "t", plan: `${PLAN(2)} see /home/realperson/secrets.txt` });
  for (let i = 0; i < 3; i++) w(`rick-training-dataset/negative/n${i}.json`, { id: `pr-${200 + i}`, label: "negative", gradeBasis: "process_only", area: i % 2 ? "loop" : "income", task: "bad", plan: PLAN(30 + i) });
  w("rick-inspections/pr-100.json", { history: [{ verdict: "FAIL", wrong: ["the test did not fail without the change"] }], latest: { verdict: "PASS" } });
  w("rick-inspections/pr-101.json", { history: [], latest: { verdict: "PASS" } });
  return home;
}

test("build_data: only usable good work becomes training data; unsafe, short and unjudged examples are skipped and counted", { skip: !fs.existsSync(PY) }, () => {
  const home = fixture();
  const out = path.join(home, "out");
  try {
    const r = py([path.join(KIT, "build_data.py"), "--hermes", home, "--out", out, "--gold-weight", "2"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const report = JSON.parse(fs.readFileSync(path.join(out, "data-report.json"), "utf8"));
    assert.deepEqual({ not_usable: report.skipped.not_usable, looks_unsafe: report.skipped.looks_unsafe }, { not_usable: 2, looks_unsafe: 2 }, "short + unjudged skipped; the key and the private path refused");
    assert.equal(report.sft, 12 + 2, "12 usable examples, the 2 gold ones twice");
    assert.ok(report.prefs > 0 && report.prefs <= 12);
    assert.equal(report.critique_fix, 1, "only the pull request that failed and later passed, with a critique");
    const text = fs.readFileSync(path.join(out, "sft.jsonl"), "utf8") + fs.readFileSync(path.join(out, "prefs.jsonl"), "utf8");
    assert.doesNotMatch(text, new RegExp(`${FAKE_KEY.slice(0, 18)}|realperson`), "nothing unsafe was written");
    const first = JSON.parse(fs.readFileSync(path.join(out, "sft.jsonl"), "utf8").split("\n")[0]!);
    assert.deepEqual(first.messages.map((m: { role: string }) => m.role), ["system", "user", "assistant"]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the license gate: a real run refuses a base model that is not listed with an MIT / Apache / BSD / ISC license, and says why; a listed one passes", { skip: !fs.existsSync(PY) }, () => {
  for (const bad of ["meta-llama/Llama-3.1-8B", "someone/unknown-model", ""]) {
    const r = py([path.join(KIT, "train_lora.py"), "--base", bad, "--check-license-only"]);
    assert.equal(r.status, 3, `${bad}: ${r.stdout}`);
    assert.match(r.stdout, /LICENSE_REFUSED/);
  }
  const ok = py([path.join(KIT, "train_lora.py"), "--base", "Qwen/Qwen3-8B", "--check-license-only"]);
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /LICENSE_OK Qwen\/Qwen3-8B license Apache-2\.0/);
  // a real run (no --dry-run) is stopped by the gate BEFORE anything is downloaded or trained
  const run = py([path.join(KIT, "train_lora.py"), "--base", "meta-llama/Llama-3.1-8B", "--data", "/nonexistent", "--out", "/nonexistent"]);
  assert.equal(run.status, 3);
  assert.doesNotMatch(run.stdout + run.stderr, /Traceback/);
});

test("BASE-MODELS.json: every listed base model has an allowed license and a revision, and the DeepSeek family is there", () => {
  const rows = JSON.parse(fs.readFileSync(path.join(KIT, "BASE-MODELS.json"), "utf8")).models as Array<{ id: string; license: string; revision: string }>;
  assert.ok(rows.length >= 5);
  for (const r of rows) {
    assert.match(r.license, /^(MIT|Apache-2\.0|BSD-[23]-Clause|ISC)$/, r.id);
    assert.match(r.revision, /^[0-9a-f]{8}$/, r.id);
  }
  assert.ok(rows.some((r) => r.id.startsWith("deepseek-ai/")));
});

test("BASE-MODELS.json: the four 3090 bake-off models are listed as Apache-2.0, the slow one is marked not recommended, and the license gate accepts them", () => {
  const rows = JSON.parse(fs.readFileSync(path.join(KIT, "BASE-MODELS.json"), "utf8")).models as Array<{ id: string; license: string; note: string }>;
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of ["openai/gpt-oss-20b", "Qwen/Qwen3.6-35B-A3B", "google/gemma-4-26B-A4B-it", "Qwen/Qwen3.8-27B"]) assert.equal(byId.get(id)?.license, "Apache-2.0", id);
  assert.match(byId.get("Qwen/Qwen3.8-27B")!.note, /not recommended/);
  assert.match(byId.get("openai/gpt-oss-20b")!.note, /rick-brain-v1/);
  const gate = py(["-c", "import sys; sys.path.insert(0, sys.argv[1]); import train_lora as t; print([t.check_base_model(m)[0] for m in ['openai/gpt-oss-20b','Qwen/Qwen3.6-35B-A3B','google/gemma-4-26B-A4B-it','Qwen/Qwen3.8-27B','meta-llama/Llama-3.1-8B']])", KIT]);
  assert.equal(gate.stdout.trim(), "[True, True, True, True, False]", gate.stdout + gate.stderr.slice(-400));
});

test("the whole pipeline on a tiny random model (CPU, no download): data -> LoRA adapter -> saved -> loaded again into a fresh base and the answers change", { skip: !hasTorch }, () => {
  const home = fixture();
  const out = path.join(home, "out");
  const train = path.join(home, "train");
  try {
    assert.equal(py([path.join(KIT, "build_data.py"), "--hermes", home, "--out", out]).status, 0);
    const r = py([path.join(KIT, "train_lora.py"), "--dry-run", "--data", out, "--out", train, "--epochs", "8", "--steps", "40", "--batch", "4", "--max-len", "256", "--lr", "3e-3", "--dpo-weight", "0.5"]);
    assert.equal(r.status, 0, r.stdout + r.stderr.slice(-800));
    assert.match(r.stdout, /LOSS_DROPPED=YES/);
    assert.match(r.stdout, /ADAPTER_RELOAD_OK=YES/);
    const run = JSON.parse(fs.readFileSync(path.join(train, "run.json"), "utf8"));
    assert.equal(run.dry_run, true);
    assert.equal(run.base, "tiny-random-gpt2");
    assert.ok(run.steps >= 20 && run.preference_pairs > 0);
    assert.ok(fs.existsSync(path.join(train, "adapter", "adapter_model.safetensors")));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("training with no usable data fails loudly instead of producing an empty adapter", { skip: !hasTorch }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "train-empty-"));
  try {
    fs.writeFileSync(path.join(dir, "sft.jsonl"), "");
    const r = py([path.join(KIT, "train_lora.py"), "--dry-run", "--data", dir, "--out", path.join(dir, "o")]);
    assert.equal(r.status, 2);
    assert.match(r.stdout, /TRAIN_FAIL no sft\.jsonl examples/);
    assert.equal(fs.existsSync(path.join(dir, "o", "adapter")), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the frozen test set is HELD OUT: its cases never appear in the training files, and an unreadable test set stops the build", { skip: !fs.existsSync(PY) }, () => {
  const home = fixture();
  const out = path.join(home, "out");
  try {
    const setFile = path.join(home, "rick-evals", "real-jobs", "v1.json");
    fs.mkdirSync(path.dirname(setFile), { recursive: true });
    fs.writeFileSync(setFile, JSON.stringify({ cases: [{ id: "pr-100" }, { id: "pr-101" }, { id: "pr-205" }] }));
    const r = py([path.join(KIT, "build_data.py"), "--hermes", home, "--out", out]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const all = ["sft.jsonl", "prefs.jsonl", "critique_fix.jsonl"].map((f) => fs.readFileSync(path.join(out, f), "utf8")).join("\n");
    assert.doesNotMatch(all, /"id": "pr-100"|"id": "pr-101"/, "held-out ids are not in any training file");
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, "data-report.json"), "utf8")).sft, 10, "12 usable examples minus the two held out (both were the gold ones, so nothing is repeated)");
    fs.writeFileSync(setFile, "{broken");
    const bad = py([path.join(KIT, "build_data.py"), "--hermes", home, "--out", path.join(home, "out2")]);
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /BUILD_FAIL cannot read the test set/);
    assert.equal(fs.existsSync(path.join(home, "out2", "sft.jsonl")), false, "nothing was written");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

// ---- the training logic itself (not just that it runs) ----

test("only the answer is learned: the prompt tokens are masked (-100) and the answer tokens are the labels, ending with the end-of-text token", { skip: !hasTorch }, () => {
  const code = [
    "import sys, json",
    `sys.path.insert(0, ${JSON.stringify(KIT)})`,
    "import train_lora as t",
    "tok = t.CharTokenizer()",
    "msgs = [{'role':'system','content':'S'},{'role':'user','content':'U'},{'role':'assistant','content':'ANSWER'}]",
    "ids, labels = t.encode(tok, msgs, 1000)",
    "n = len(tok.prompt_ids(msgs[:-1]))",
    "print(json.dumps({'n': n, 'prompt_masked': all(x == -100 for x in labels[:n]), 'answer_is_label': labels[n:] == ids[n:], 'ends_with_eos': labels[-1] == tok.eos_token_id, 'answer_len': len(labels) - n}))",
  ].join("\n");
  const r = spawnSync(PY, ["-c", code], { encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr.slice(-400));
  const out = JSON.parse(r.stdout.trim().split("\n").pop()!);
  assert.equal(out.prompt_masked, true);
  assert.equal(out.answer_is_label, true);
  assert.equal(out.ends_with_eos, true);
  assert.equal(out.answer_len, "ANSWER".length + 1);
});

function trainRun(home: string, extra: string[], seedData = true): { status: number | null; stdout: string; run: Record<string, unknown> | null } {
  const out = path.join(home, `out-${Math.random().toString(36).slice(2, 8)}`);
  const train = path.join(home, `train-${Math.random().toString(36).slice(2, 8)}`);
  if (seedData) assert.equal(py([path.join(KIT, "build_data.py"), "--hermes", home, "--out", out]).status, 0);
  const r = py([path.join(KIT, "train_lora.py"), "--dry-run", "--data", out, "--out", train, "--epochs", "6", "--steps", "24", "--batch", "4", "--max-len", "1024", "--lr", "3e-3", ...extra]);
  const runFile = path.join(train, "run.json");
  return { status: r.status, stdout: r.stdout + r.stderr.slice(-300), run: fs.existsSync(runFile) ? (JSON.parse(fs.readFileSync(runFile, "utf8")) as Record<string, unknown>) : null };
}

test("the preference loss really is part of the training: with --dpo-weight the loss differs from the same run without it, and run.json says so; the critique-fix examples are added only with --critique-fix", { skip: !hasTorch }, () => {
  const home = fixture();
  try {
    const plain = trainRun(home, []);
    const dpo = trainRun(home, ["--dpo-weight", "0.5"]);
    // the same path with a vanishing weight draws the same random numbers (the extra forward passes use dropout), so any difference from the 0.5 run is the preference loss itself
    const tiny = trainRun(home, ["--dpo-weight", "1e-12"]);
    const fix = trainRun(home, ["--critique-fix"]);
    assert.equal(plain.status, 0, plain.stdout);
    assert.equal(dpo.status, 0, dpo.stdout);
    assert.equal(plain.run!.dpo_weight, 0);
    assert.equal(dpo.run!.dpo_weight, 0.5);
    assert.notEqual(dpo.run!.loss_last_quarter, tiny.run!.loss_last_quarter, "the preference term itself changes the loss (same random draws, different weight)");
    assert.notEqual(dpo.run!.loss_first_quarter, tiny.run!.loss_first_quarter);
    assert.equal(plain.run!.critique_fix_examples, 0);
    assert.equal(fix.run!.critique_fix_examples, 1);
    assert.ok(Number(fix.run!.examples) > Number(plain.run!.examples), "the critique-fix example is an extra training example");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a build with no dataset, or with nothing usable, fails loudly (exit 2) and writes nothing, so a wrong path never looks like a successful build", { skip: !fs.existsSync(PY) }, () => {
  const none = fs.mkdtempSync(path.join(os.tmpdir(), "train-nodata-"));
  const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), "train-empty-ds-"));
  try {
    const out = path.join(none, "out");
    const a = py([path.join(KIT, "build_data.py"), "--hermes", path.join(none, "missing"), "--out", out]);
    assert.equal(a.status, 2);
    assert.match(a.stdout, /BUILD_FAIL no training dataset at/);
    assert.equal(fs.existsSync(out), false, "nothing was written");
    fs.mkdirSync(path.join(emptyHome, "rick-training-dataset", "good"), { recursive: true });
    fs.writeFileSync(path.join(emptyHome, "rick-training-dataset", "good", "short.json"), JSON.stringify({ id: "pr-1", gradeBasis: "work", area: "loop", task: "t", plan: "too short" }));
    const b = py([path.join(KIT, "build_data.py"), "--hermes", emptyHome, "--out", path.join(emptyHome, "out")]);
    assert.equal(b.status, 2);
    assert.match(b.stdout, /BUILD_FAIL no usable example/);
    assert.equal(fs.existsSync(path.join(emptyHome, "out")), false);
  } finally {
    fs.rmSync(none, { recursive: true, force: true });
    fs.rmSync(emptyHome, { recursive: true, force: true });
  }
});

test("an example whose prompt fills the window (no answer left to learn) is skipped and counted, and if that is every example the run fails instead of training on NaN", { skip: !hasTorch }, () => {
  const home = fixture();
  try {
    const ok = trainRun(home, ["--max-len", "300"]);
    assert.equal(ok.status, 0, ok.stdout);
    assert.ok(Number(ok.run!.skipped_too_long) >= 0 && Number.isFinite(Number(ok.run!.loss_last_quarter)), "the loss stays finite");
    const out = path.join(home, "out-all");
    assert.equal(py([path.join(KIT, "build_data.py"), "--hermes", home, "--out", out]).status, 0);
    const r = py([path.join(KIT, "train_lora.py"), "--dry-run", "--data", out, "--out", path.join(home, "train-all"), "--max-len", "20"]);
    assert.equal(r.status, 2);
    assert.match(r.stdout, /TRAIN_FAIL every example is longer than --max-len 20/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
