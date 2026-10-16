import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { jobShowsPremiumRefused, taskNeedsRealCoder } from "./cursor-model";
import { clearWorkerAdaptersForTests, registerWorkerAdapter, SCRIPTED_WORKER_IDS, selectCompatibleAdapter } from "./worker-adapter";
import type { WorkerAdapter } from "./worker-adapter";

const adapter = (id: string, ok: boolean): WorkerAdapter => ({ id, provider: id, canHandle: () => ok, launch: async () => ({}) as never, observe: async () => ({}) as never }) as unknown as WorkerAdapter;
const req = {} as never;

afterEach(() => clearWorkerAdaptersForTests());

test("a scripted stand-in is never the fallback, but still runs when asked for by name", async () => {
  clearWorkerAdaptersForTests();
  registerWorkerAdapter(adapter("cursor-cloud", false));
  registerWorkerAdapter(adapter("local-process", true));
  registerWorkerAdapter(adapter("local-mock", true));
  assert.equal(await selectCompatibleAdapter(req, ["cursor-cloud"], new Set(["cursor-cloud"])), null, "no AI worker left: nothing is launched");
  assert.equal((await selectCompatibleAdapter(req, ["local-process"]))?.id, "local-process", "named explicitly (tests, opt-in)");
  assert.deepEqual([...SCRIPTED_WORKER_IDS].sort(), ["local-mock", "local-process"]);
});

test("a real AI worker is still chosen by the fallback pass", async () => {
  clearWorkerAdaptersForTests();
  registerWorkerAdapter(adapter("cursor-cloud", false));
  registerWorkerAdapter(adapter("claude-code", true));
  registerWorkerAdapter(adapter("local-process", true));
  assert.equal((await selectCompatibleAdapter(req, ["cursor-cloud"]))?.id, "claude-code");
});

test("security and loop tasks need a real coder; ordinary ones are not forced", () => {
  assert.equal(taskNeedsRealCoder("rick-sec-approvals", "Approvals cannot be faked."), true);
  assert.equal(taskNeedsRealCoder("loop-fix-doctor-syntax", "x"), true);
  assert.equal(taskNeedsRealCoder("income-unit-economics", "Margins and pricing"), false);
  assert.equal(taskNeedsRealCoder("something", "A security review of the app"), true);
});

test("a refused premium model is not treated as Cursor being out", () => {
  assert.equal(jobShowsPremiumRefused({ result_metadata: { cursor_model: "claude-4-sonnet-thinking" }, failure_metadata: { error_message: "Model 'claude-4-sonnet-thinking' is not available or invalid." } }), true);
  assert.equal(jobShowsPremiumRefused({ result_metadata: { cursor_model: "composer-2.5" }, failure_metadata: { error_message: "out of credits" } }), false);
});
