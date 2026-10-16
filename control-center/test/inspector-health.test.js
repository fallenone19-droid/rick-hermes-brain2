import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readInspectorHealth, renderInspectorHealthHtml } from "../lib/inspector-health.js";

const home = () => mkdtempSync(path.join(os.tmpdir(), "inspector-health-"));

test("OFF by default, and it says so plainly", () => {
  const h = readInspectorHealth({ HERMES_HOME: home() });
  assert.equal(h.enabled, false);
  assert.match(renderInspectorHealthHtml(h), /switched OFF/);
});

test("when Claude is not signed in or the limit is hit, Health says the Inspector is waiting and nothing passes", () => {
  for (const [reason, text] of [["LIMIT", /waiting for the Claude limit/], ["NOT_SIGNED_IN", /not signed in/]]) {
    const dir = home();
    writeFileSync(path.join(dir, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
    mkdirSync(path.join(dir, "rick-inspections"), { recursive: true });
    writeFileSync(path.join(dir, "rick-inspections", "queue.json"), JSON.stringify({ queue: [{ pr: 700, roadmapItem: "x", reason, since: "2026-10-16T00:00:00Z", tries: 2 }] }));
    const html = renderInspectorHealthHtml(readInspectorHealth({ HERMES_HOME: dir }));
    assert.match(html, text);
    assert.match(html, /Nothing passes without inspection/);
    assert.match(html, /PR 700/);
  }
});

test("latest verdicts and the Claude usage are shown", () => {
  const dir = home();
  writeFileSync(path.join(dir, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
  mkdirSync(path.join(dir, "rick-inspections"), { recursive: true });
  writeFileSync(path.join(dir, "rick-inspections", "pr-701.json"), JSON.stringify({ latest: { pr: 701, grade: "F", verdict: "FAIL", pattern: "label-only PDF", inspectedAt: "2026-10-16T01:00:00Z" } }));
  writeFileSync(path.join(dir, "rick-inspections", "usage.jsonl"), `${JSON.stringify({ pr: 701, tokensIn: 1000, tokensOut: 200, costUsd: 0.5 })}\n`);
  const h = readInspectorHealth({ HERMES_HOME: dir });
  assert.equal(h.inspections, 1);
  assert.equal(h.tokens, 1200);
  const html = renderInspectorHealthHtml(h);
  assert.match(html, /PR 701 FAIL F/);
  assert.match(html, /about 1200 tokens/);
});

test("Health says whether the Inspector can start Claude and whether the doctor's code is current", () => {
  const dir = home();
  mkdirSync(path.join(dir, "rick-inspections"), { recursive: true });
  mkdirSync(path.join(dir, "rick-loop-doctor"), { recursive: true });
  writeFileSync(path.join(dir, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
  writeFileSync(path.join(dir, "rick-inspections", "readiness.json"), JSON.stringify({ ready: false, line: "Inspector can't find Claude Code on this PC.", checkedAt: "x" }));
  writeFileSync(path.join(dir, "rick-loop-doctor", "code-freshness.json"), JSON.stringify({ repo_checkout_behind_main: "344", doctor_tree_behind_main: "0", doctor_tree_commit: "abc1234", checked_at: "x" }));
  const html = renderInspectorHealthHtml(readInspectorHealth({ HERMES_HOME: dir }));
  assert.match(html, /data-health-inspector-ready="no"[^>]*>Inspector can&#39;t find Claude Code/);
  assert.match(html, /data-health-doctor-code="behind">Doctor code is behind main: doctor copy 0 commits, repo checkout 344 commits/);
  writeFileSync(path.join(dir, "rick-loop-doctor", "code-freshness.json"), JSON.stringify({ repo_checkout_behind_main: "0", doctor_tree_behind_main: "0", doctor_tree_commit: "abc1234" }));
  assert.match(renderInspectorHealthHtml(readInspectorHealth({ HERMES_HOME: dir })), /data-health-doctor-code="current">Doctor code is current with main \(abc1234\)/);
});
