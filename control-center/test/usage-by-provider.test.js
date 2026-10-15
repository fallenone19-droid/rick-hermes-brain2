import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { readUsageByProvider, usageByProvider } from "../lib/usage-by-provider.js";
import { renderHealthOpsHtml } from "../lib/health-ops-status.js";

const NOW = new Date("2026-10-15T14:00:00Z");
const job = (created_at, state, model = "composer-2.5", adapter = "cursor-cloud") => ({ created_at, adapter, model, state });

test("usage by provider counts today's launches per provider and model, and says where they are billed", () => {
  const out = usageByProvider(
    [
      job("2026-10-15T00:00:09Z", "SUCCEEDED"),
      job("2026-10-15T00:10:08Z", "SUCCEEDED"),
      job("2026-10-15T00:20:08Z", "FAILED_RETRYABLE"),
      job("2026-10-15T12:12:22Z", "FAILED_RETRYABLE"),
      job("2026-10-15T13:20:18Z", "RUNNING"),
      job("2026-10-14T23:59:59Z", "SUCCEEDED"), // yesterday: not counted
      job("2026-10-15T09:00:00Z", "SUCCEEDED", null, "ollama-cloud"),
    ],
    NOW,
  );
  assert.equal(out.total, 6);
  assert.match(out.label, /6 launches/);
  assert.deepEqual(out.lines[0], "Cursor cloud agent, composer-2.5: 5 launches (2 finished, 1 running, 2 ended without a result), billed to the Cursor account");
  assert.match(out.lines[1], /^Ollama Cloud, no paid model: 1 launch \(1 finished, 0 running, 0 ended without a result\), billed to the Ollama plan$/);
  assert.match(usageByProvider([], NOW).label, /no launches yet/);
  assert.match(usageByProvider([job("2026-10-15T01:00:00Z", "SUCCEEDED", null)], NOW).lines[0], /model not recorded/);
});

test("the Health page shows the usage line and rows", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "rick-usage-"));
  mkdirSync(path.join(dir, "rick-linux-mirror"), { recursive: true });
  writeFileSync(path.join(dir, "rick-linux-mirror", "SNAPSHOT.json"), JSON.stringify({ jobs: [{ created_at: "2026-10-15T01:00:00Z", adapter: "cursor-cloud", model: "composer-2.5", state: "SUCCEEDED" }] }));
  const usage = readUsageByProvider({ HERMES_HOME: dir }, NOW);
  assert.equal(usage.total, 1);
  const html = renderHealthOpsHtml({ usage, gatePoll: {}, loopDoctor: {}, lessons: {}, nextAction: {}, phone: {}, logTail: { lines: [] } }, "csrf");
  assert.match(html, /Usage by provider today/);
  assert.match(html, /data-health-usage="1"/);
  assert.match(html, /Cursor cloud agent, composer-2\.5: 1 launch/);
  assert.match(html, /does not read the Cursor usage page/);
  assert.equal(readUsageByProvider({ HERMES_HOME: path.join(dir, "missing") }, NOW).total, 0);
});
