import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createWorkerJob, loadWorkerJob, updateWorkerJob } from "./worker-job-store";
import { launchOutcomeStep, workerPhrase } from "../rick-loop-doctor/launch-outcome";

test("the model chosen at launch survives the patches that finish a job", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "job-model-"));
  process.env.RICK_WORKER_JOBS_DIR = path.join(root, "jobs");
  const job = await createWorkerJob({
    task_id: "rt_1",
    roadmap_item: "income-demo",
    worker_adapter: "cursor-cloud",
    worker_provider: "cursor-cloud",
    idempotency_key: "k1",
    result_metadata: { cursor_model: "composer-2.5", cursor_model_reason: "default" },
  });
  // what the doctor does when a run finishes: replace result_metadata
  await updateWorkerJob(job.worker_job_id, { state: "SUCCEEDED", result_metadata: { summary: "cursor run succeeded", pr_number: 582 } });
  const done = await loadWorkerJob(job.worker_job_id);
  assert.equal(done?.result_metadata?.cursor_model, "composer-2.5");
  assert.equal(done?.result_metadata?.cursor_model_reason, "default");
  assert.equal(done?.result_metadata?.pr_number, 582);
  // and a patch that sets null still keeps it
  await updateWorkerJob(job.worker_job_id, { result_metadata: null });
  assert.equal((await loadWorkerJob(job.worker_job_id))?.result_metadata?.cursor_model, "composer-2.5");
  // a job without a model is left alone
  const plain = await createWorkerJob({ task_id: "rt_2", roadmap_item: "x", worker_adapter: "local-process", worker_provider: "local-process", idempotency_key: "k2" });
  await updateWorkerJob(plain.worker_job_id, { result_metadata: { summary: "ok" } });
  assert.deepEqual((await loadWorkerJob(plain.worker_job_id))?.result_metadata, { summary: "ok" });
  fs.rmSync(root, { recursive: true, force: true });
});

test("the 'Launched the next task' line names the provider, the model and where it is billed", () => {
  assert.equal(
    workerPhrase({ adapter: "cursor-cloud", model: "composer-2.5", reason: "default" }),
    "on Cursor cloud agent, model composer-2.5 (default), billed to the Cursor account",
  );
  assert.equal(workerPhrase({ adapter: "ollama-cloud", model: null }), "on Ollama Cloud, model not recorded, billed to the Ollama plan");
  assert.equal(workerPhrase({ adapter: "local-process" }), "on a local process on this PC (no AI model is used), free (own PC)");
  assert.match(workerPhrase(null), /unknown provider/);
  const step = launchOutcomeStep(
    { selected_task_id: "rt_3c46", launched_job_id: "wj_1", next_action: "LAUNCHED" },
    "income-coloring",
    {},
    { adapter: "cursor-cloud", model: "claude-4-sonnet-thinking", reason: "retry" },
  );
  assert.equal(step.kind, "launched");
  assert.equal((step as { message: string }).message, "Launched the next task (rt_3c46) on Cursor cloud agent, model claude-4-sonnet-thinking (retry), billed to the Cursor account.");
});

test("a local worker is described as the 3090 model, free, never as a Cursor model", () => {
  assert.equal(workerPhrase({ adapter: "local-agent", model: "gpt-oss-20b-q via Ollama on rick-3090" }), "on a local worker (Aider), model gpt-oss-20b-q via Ollama on rick-3090, free (own 3090, electricity only)");
});
