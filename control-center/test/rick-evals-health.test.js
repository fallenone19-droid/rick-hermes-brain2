import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { readRickEvalsHealth, renderRickEvalsHealthHtml } from "../lib/rick-evals-health.js";
import { renderHealthOpsHtml } from "../lib/health-ops-status.js";

test("Health shows Rick eval scores when latest.json exists", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "rick-evals-health-"));
  const evalDir = path.join(dir, "rick-evals");
  mkdirSync(evalDir, { recursive: true });
  const now = new Date("2026-10-16T12:00:00Z");
  writeFileSync(
    path.join(evalDir, "latest.json"),
    JSON.stringify({
      kind: "rick_evals_latest_v1",
      runKind: "model_run",
      modelId: "ollama:test-model",
      ok: true,
      overallScore: 92,
      fixtureSetVersion: "2026-10-16",
      finishedAt: now.toISOString(),
      areas: [
        { area: "code", score: 90, passed: true },
        { area: "books", score: 94, passed: true },
      ],
    }),
  );
  const evals = readRickEvalsHealth({ HERMES_HOME: dir }, now);
  assert.equal(evals.ok, true);
  assert.match(evals.label, /92/);
  const html = renderHealthOpsHtml(
    {
      rickEvals: evals,
      usage: { label: "x", lines: [] },
      gatePoll: {},
      loopDoctor: {},
      lessons: {},
      nextAction: {},
      phone: {},
      logTail: { lines: [] },
    },
    "csrf",
  );
  assert.match(html, /data-health-rick-evals="1"/);
  assert.match(html, /Rick evals/);
  assert.match(renderRickEvalsHealthHtml(evals), /code/);
});

test("Health ignores the old golden-string result (it scored 100 for any model)", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "rick-evals-health-old-"));
  const evalDir = path.join(dir, "rick-evals");
  mkdirSync(evalDir, { recursive: true });
  const now = new Date("2026-10-16T12:00:00Z");
  writeFileSync(
    path.join(evalDir, "latest.json"),
    JSON.stringify({ kind: "rick_evals_latest_v1", ok: true, overallScore: 100, finishedAt: now.toISOString(), areas: [{ area: "code", score: 100, passed: true }] }),
  );
  const evals = readRickEvalsHealth({ HERMES_HOME: dir }, now);
  assert.equal(evals.ok, false);
  assert.equal(evals.overallScore, null);
  assert.match(evals.label, /No model has been scored/);
});

test("Health names the model that was scored", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "rick-evals-health-model-"));
  const evalDir = path.join(dir, "rick-evals");
  mkdirSync(evalDir, { recursive: true });
  const now = new Date("2026-10-16T12:00:00Z");
  writeFileSync(
    path.join(evalDir, "latest.json"),
    JSON.stringify({ kind: "rick_evals_latest_v1", runKind: "model_run", modelId: "ollama:qwen3:8b", ok: false, overallScore: 41, finishedAt: now.toISOString(), areas: [{ area: "code", score: 41, passed: false }] }),
  );
  assert.match(readRickEvalsHealth({ HERMES_HOME: dir }, now).label, /ollama:qwen3:8b: overall 41%/);
});
