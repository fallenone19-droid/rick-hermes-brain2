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
