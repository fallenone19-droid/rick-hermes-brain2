import assert from "node:assert/strict";
import test from "node:test";
import { assertNotExcludedPath, buildStatusRows, loadToolkitConfig, planTrainJob, runTrainJob } from "./index";

const repoRoot = process.cwd();
const base = { baseModel: "Qwen/Qwen3-8B", datasetPath: "/data/rick/lessons.jsonl", outDir: "/data/rick/out/run1", outRoot: "/data/rick/out", repoRoot };

test("a valid LoRA job is planned and nothing runs", () => {
  const spec = planTrainJob(base);
  assert.equal(spec.engine, "trl");
  assert.equal(spec.method, "lora");
  assert.equal(spec.epochs, 2);
  assert.equal(runTrainJob(spec, { repoRoot, mock: true }).mock, true);
});

test("refused: unknown base model, non-jsonl dataset, output outside the root, silly hyperparameters", () => {
  assert.throws(() => planTrainJob({ ...base, baseModel: "meta-llama/Llama-3-8B" }), /base_model_not_allowed/);
  assert.throws(() => planTrainJob({ ...base, datasetPath: "/data/x.csv" }), /must_be_jsonl/);
  assert.throws(() => planTrainJob({ ...base, outDir: "/data/rick/out/../elsewhere" }), /out_outside_root/);
  assert.throws(() => planTrainJob({ ...base, outDir: "/data/rick/out2" }), /out_outside_root/);
  assert.throws(() => planTrainJob({ ...base, epochs: 99 }), /bad_hyperparameters/);
  assert.throws(() => planTrainJob({ ...base, learningRate: 0.5 }), /bad_hyperparameters/);
});

test("Unsloth and Axolotl are blocked by their dependency licenses, and excluded folders are refused", () => {
  assert.throws(() => planTrainJob({ ...base, engine: "unsloth" }), /license_blocked:unsloth/);
  assert.throws(() => planTrainJob({ ...base, engine: "axolotl" }), /license_blocked:axolotl/);
  const e = loadToolkitConfig(repoRoot).capabilities["rick-train"]!.engines;
  assert.match(e.unsloth.blocked!, /LGPL/);
  assert.match(e.axolotl.blocked!, /LGPL/);
  for (const bad of ["/x/unsloth/studio/app.py", "/x/src/axolotl/integrations/foo.yml", "C:\\x\\axolotl\\integrations\\a.yml"]) assert.throws(() => assertNotExcludedPath(bad), /excluded_folder/);
  assert.doesNotThrow(() => assertNotExcludedPath("/data/rick/lessons.jsonl"));
});

test("the real run waits for the GPU on this PC", () => {
  const prev = process.env.RICK_TOOLKIT_GPU;
  process.env.RICK_TOOLKIT_GPU = "0";
  try {
    assert.throws(() => runTrainJob(planTrainJob(base), { repoRoot }), /waiting_for_gpu:trl/);
  } finally {
    if (prev === undefined) delete process.env.RICK_TOOLKIT_GPU;
    else process.env.RICK_TOOLKIT_GPU = prev;
  }
  assert.equal(buildStatusRows(loadToolkitConfig(repoRoot), { repoRoot, gpu: false }).find((r) => r.capability === "rick-train")?.state, "waiting_for_gpu");
});
