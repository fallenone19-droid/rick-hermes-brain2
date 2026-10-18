import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { chooseInspector, isCorePr, openaiSpentUsd, readOpenAiInspectorConfig, recordOpenAiUsage, verdictsAgree, type Calibration } from "./openai-select";
import { chooseAndWrap, noteCapReached } from "./openai-wire";
import type { InspectorRunner } from "./types";

const cfg = { enabled: true, model: "gpt-6.1-sol", spendCapUsd: 40, openaiForCore: false, claudeOnly: [], openaiOnly: [] };
const good: Calibration = { at: "2026-10-18T15:00:00Z", agreed: 9, of: 10, passed: true, model: "gpt-6.1-sol", costUsd: 8, rows: [] };
const pick = (over: Partial<Parameters<typeof chooseInspector>[0]> = {}) => chooseInspector({ config: cfg, calibration: good, spentUsd: 5, roadmapItem: "income-kdp-research", changedFiles: ["rick/income/kdp.md"], ...over });

test("agreement means the same pass or fail and a grade within one letter", () => {
  assert.equal(verdictsAgree("B", "A"), true);
  assert.equal(verdictsAgree("B", "B"), true);
  assert.equal(verdictsAgree("B", "C"), false, "pass vs fail");
  assert.equal(verdictsAgree("C", "D"), true);
  assert.equal(verdictsAgree("C", "F"), false, "two letters");
  assert.equal(verdictsAgree("A", "C"), false);
});

test("core work keeps Claude: security, loop, approvals, merger, spending, notifications, the Inspector itself", () => {
  for (const [item, files] of [
    ["loop-lesson-fix-l-004", ["x.ts"]], ["rick-sec-approvals", ["x.ts"]],
    ["income-foo", ["src/lib/rick-loop-doctor/decide.ts"]], ["income-foo", ["control-center/lib/phone-push.js"]],
    ["income-foo", ["src/lib/rick-inspector/gate.ts"]], ["income-foo", ["src/lib/rick-discord-human-gate/x.ts"]],
    ["income-foo", ["android/rick/app/src/main/java/A.kt"]], ["income-foo", ["control-center/lib/spend-tile.js"]],
  ] as Array<[string, string[]]>) assert.equal(isCorePr({ roadmapItem: item, changedFiles: files }), true, `${item} ${files[0]}`);
  assert.equal(isCorePr({ roadmapItem: "income-kdp-research", changedFiles: ["rick/income/kdp/plan.md", "src/lib/rick-kdp/x.ts"] }), false);
  assert.equal(pick({ roadmapItem: "loop-fix" }).brain, "claude");
  assert.equal(pick().brain, "openai");
});

test("OpenAI is used only when enabled, calibrated (8 of 10), and under the cap; every other case is Claude with the reason", () => {
  assert.equal(pick({ config: { ...cfg, enabled: false } }).brain, "claude");
  assert.match(pick({ calibration: null }).why, /not calibrated/);
  assert.match(pick({ calibration: { ...good, agreed: 7, passed: false } }).why, /7 of 10/);
  const capped = pick({ spentUsd: 40 });
  assert.deepEqual([capped.brain, capped.capHit], ["claude", true]);
  assert.equal(pick({ spentUsd: 39.99 }).brain, "openai");
  assert.equal(pick({ config: { ...cfg, openaiForCore: true }, roadmapItem: "loop-x" }).brain, "openai", "Michael may override core");
  assert.equal(pick({ config: { ...cfg, claudeOnly: ["income-kdp-research"] } }).brain, "claude");
  assert.equal(pick({ config: { ...cfg, openaiOnly: ["loop-x"] }, roadmapItem: "loop-x" }).brain, "openai");
});

function home(over: object = { enabled: true }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oai-home-"));
  fs.writeFileSync(path.join(dir, "RICK_OPENAI_INSPECTOR.json"), JSON.stringify(over));
  fs.mkdirSync(path.join(dir, "rick-inspections"), { recursive: true });
  fs.writeFileSync(path.join(dir, "rick-inspections", "openai-calibration.json"), JSON.stringify(good));
  return dir;
}
const fake = (id: string, kind: "ok" | "unavailable" = "ok"): InspectorRunner => ({ id, run: async () => (kind === "ok" ? { kind: "ok", text: "{}", model: id, tokensIn: 100, tokensOut: 10, costUsd: 0.5 } : { kind: "unavailable", reason: "LIMIT", detail: "limit" }) });

test("the job picks the brain, counts what OpenAI cost, and falls back to Claude when OpenAI cannot run", async () => {
  const dir = home();
  const job = { roadmapItem: "income-kdp-research", changedFiles: ["rick/income/x.md"], pr: 801 };
  const r = chooseAndWrap(dir, job, fake("claude"), () => fake("openai:gpt-6.1-sol"));
  assert.equal(r.id, "openai:gpt-6.1-sol");
  assert.equal((await r.run({ prompt: "x", cwd: dir, timeoutMs: 1000 })).kind, "ok");
  assert.equal(openaiSpentUsd(dir), 0.5);
  const fb = chooseAndWrap(dir, job, fake("claude"), () => fake("openai:x", "unavailable"));
  const out = await fb.run({ prompt: "x", cwd: dir, timeoutMs: 1000 });
  assert.equal(out.kind === "ok" && out.model, "claude", "OpenAI could not run: Claude took it");
  const coreWrap = chooseAndWrap(dir, { ...job, roadmapItem: "loop-fix" }, fake("claude"), () => fake("openai:x"));
  assert.equal(coreWrap.id, "claude");
  assert.match(fs.readFileSync(path.join(dir, "rick-inspections", "brain.log"), "utf8"), /brain=claude why=core work/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("at the cap: Claude again, the test is cut to one worker, and the Alerts list says so once", () => {
  const dir = home({ enabled: true, spend_cap_usd: 40 });
  recordOpenAiUsage(dir, { at: "2026-10-18T16:00:00Z", purpose: "inspection", pr: 1, model: "m", tokensIn: 1, tokensOut: 1, costUsd: 40.2 });
  const r = chooseAndWrap(dir, { roadmapItem: "income-x", changedFiles: ["a.md"], pr: 2 }, fake("claude"), () => fake("openai:x"));
  assert.equal(r.id, "claude");
  const back = JSON.parse(fs.readFileSync(path.join(dir, "rick-test", "BACKSTOP.json"), "utf8"));
  assert.equal(back.workers_cap, 1);
  assert.match(back.reason, /OpenAI Inspector test reached its cap/);
  const inbox = JSON.parse(fs.readFileSync(path.join(dir, "rick-app-alerts", "inbox.json"), "utf8"));
  assert.equal(inbox.alerts.length, 1);
  noteCapReached(dir, 41, 40);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "rick-app-alerts", "inbox.json"), "utf8")).alerts.length, 1, "once");
  assert.equal(readOpenAiInspectorConfig(dir).spendCapUsd, 40);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the real entry point uses the chooser: job-main asks chooseAndWrap for each pull request's brain", () => {
  const src = fs.readFileSync(path.join(__dirname, "job-main.ts"), "utf8");
  assert.match(src, /import \{ chooseAndWrap \} from "\.\/openai-wire"/);
  assert.match(src, /runInspectionJob\(hermesHome, pr, \(job\) => chooseAndWrap\(hermesHome, job, claudeHeadlessRunner\(\)\)\)/);
  const cal = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-inspector-calibrate.mts"), "utf8");
  assert.match(cal, /CALIBRATION_REFUSED/, "calibration refuses to start at the cap");
  assert.match(cal, /maxCostUsd/, "and no calibration run may pass what is left of the cap");
});
