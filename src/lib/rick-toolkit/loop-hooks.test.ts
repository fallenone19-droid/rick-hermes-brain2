import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { changedJobs, localAgentCheckLine, recordJobTrace, taskTypeFor } from "./loop-hooks";
import { readTrace } from "./trace";

const repoRoot = process.cwd();
const down = (async () => {
  throw new Error("no local model");
}) as unknown as typeof fetch;
const job = (id: string, state: string, item = "income-x") => ({ worker_job_id: id, roadmap_item: item, state, worker_adapter: "cursor-cloud" });

test("task types come from the roadmap item name", () => {
  assert.equal(taskTypeFor("loop-fix-x"), "loop_change");
  assert.equal(taskTypeFor("rick-sec-approvals"), "security");
  assert.equal(taskTypeFor("income-unit-economics"), "code");
});

test("changedJobs returns only jobs whose state moved, capped", () => {
  assert.deepEqual(changedJobs([job("a", "RUNNING"), job("b", "SUCCEEDED")], { a: "RUNNING", b: "RUNNING" }).map((j) => j.worker_job_id), ["b"]);
  assert.equal(changedJobs(Array.from({ length: 50 }, (_, i) => job(`j${i}`, "QUEUED")), {}).length, 20);
});

test("first pass only remembers; later passes trace new and changed jobs, log the provider check, and never throw", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-hooks-"));
  const lines: string[] = [];
  const now = new Date("2026-10-16T19:00:00.000Z");
  const run = (jobs: ReturnType<typeof job>[]) => recordJobTrace({ jobs, hermesHome: home, repoRoot, now, fetchImpl: down, say: (l) => lines.push(l) });
  assert.equal(await run([job("old", "SUCCEEDED")]), 0);
  assert.deepEqual(readTrace(home, "2026-10-16"), []);
  assert.equal(await run([job("old", "SUCCEEDED"), job("new", "LAUNCHING", "rick-sec-approvals")]), 1);
  const events = readTrace(home, "2026-10-16");
  assert.deepEqual(events.map((e) => e.event), ["job_launching", "route"]);
  assert.match(lines.join("\n"), /observe only, nothing changed/);
  assert.match(lines.join("\n"), /security -> /);
  assert.equal(await run([job("old", "SUCCEEDED"), job("new", "LAUNCHING", "rick-sec-approvals")]), 0, "nothing changed, nothing traced");
  assert.equal(await run([job("old", "SUCCEEDED"), job("new", "SUCCEEDED", "rick-sec-approvals")]), 1);
  assert.equal(readTrace(home, "2026-10-16").at(-1)!.event, "job_succeeded");
  // A broken toolkit config is swallowed.
  await assert.doesNotReject(recordJobTrace({ jobs: [job("z", "RUNNING")], hermesHome: home, repoRoot: "/nonexistent", now, fetchImpl: down }));
});

test("a local-agent job is checked against the model server it really uses (rick-3090), not this PC", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-hooks-local-"));
  const asked: string[] = [];
  const up = (async (url: string) => {
    asked.push(String(url));
    return { ok: true, status: 200, json: async () => ({ models: [{ name: "gpt-oss-20b-q:latest" }] }) };
  }) as unknown as typeof fetch;
  assert.match(await localAgentCheckLine(home, up), /local-agent -> gpt-oss-20b-q via Ollama on rick-3090: reachable, model listed \(no Cursor or cloud model is used\)/);
  assert.deepEqual(asked, ["http://100.66.64.8:11434/api/tags"]);
  assert.match(await localAgentCheckLine(home, down), /not reachable/);
  const lines: string[] = [];
  const now = new Date("2026-10-27T11:30:00.000Z");
  const run = (jobs: ReturnType<typeof job>[]) => recordJobTrace({ jobs, hermesHome: home, repoRoot, now, fetchImpl: up, say: (l) => lines.push(l) });
  await run([]);
  await run([{ ...job("loc", "RUNNING", "michael-pilot-demo-site-bakery"), worker_adapter: "local-agent" }]);
  assert.match(lines.join("\n"), /michael-pilot-demo-site-bakery \(observe only, nothing changed\): local-agent -> gpt-oss-20b-q via Ollama on rick-3090/);
  assert.doesNotMatch(lines.join("\n"), /NO_LOCAL/);
});
