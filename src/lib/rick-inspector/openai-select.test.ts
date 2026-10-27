import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { chooseInspector, isCorePr, openaiSpentUsd, readOpenAiInspectorConfig, recordOpenAiUsage, verdictsAgree, type Calibration } from "./openai-select";
import { chooseAndWrap, noteCapReached } from "./openai-wire";
import type { InspectorRunner } from "./types";

const cfg = { enabled: true, model: "gpt-6.1-sol", spendCapUsd: 40, openaiForCore: false, claudeOnly: [], openaiOnly: [], duringTest: false };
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
  assert.match(src, /runInspectionJob\(hermesHome, pr, \(job\) => chooseAndWrap\(hermesHome, job, claudeHeadlessRunner\(\{ home: hermesHome, label: `pull request \$\{pr\}` \}\)\)\)/);
  const cal = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-inspector-calibrate.mts"), "utf8");
  assert.match(cal, /CALIBRATION_REFUSED/, "calibration refuses to start at the cap");
  assert.match(cal, /maxCostUsd/, "and no calibration run may pass what is left of the cap");
});

import { runInspectionJob } from "./background";
import { execFileSync } from "node:child_process";

test("the 24-hour test: the OpenAI Inspector judges EVERY pull request (core too, whatever the calibration said), Claude is back the moment the test ends, and the cap still wins", () => {
  const during = { ...cfg, enabled: false, duringTest: true, spendCapUsd: 60 };
  const core = { roadmapItem: "loop-lesson-fix-l-004", changedFiles: ["src/lib/rick-loop-doctor/decide.ts"] };
  assert.equal(chooseInspector({ config: during, calibration: null, spentUsd: 3, testActive: true, ...core }).brain, "openai");
  assert.equal(chooseInspector({ config: during, calibration: { ...good, passed: false, agreed: 2 }, spentUsd: 3, testActive: true, roadmapItem: "income-x", changedFiles: ["a.md"] }).brain, "openai");
  assert.equal(chooseInspector({ config: during, calibration: null, spentUsd: 3, testActive: false, ...core }).brain, "claude", "test over: Claude is back, automatically");
  const capped = chooseInspector({ config: during, calibration: null, spentUsd: 60, testActive: true, ...core });
  assert.deepEqual([capped.brain, capped.capHit], ["claude", true]);
  assert.equal(readOpenAiInspectorConfig(fs.mkdtempSync(path.join(os.tmpdir(), "oai-empty-"))).spendCapUsd, 60, "the cap defaults to $60");
});

test("one damaged line in the usage file never resets the cap to zero (an unreadable line counts as $1)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oai-usage-"));
  fs.mkdirSync(path.join(dir, "rick-inspections"));
  fs.writeFileSync(path.join(dir, "rick-inspections", "openai-usage.jsonl"), `${JSON.stringify({ costUsd: 39 })}\n{"costUsd": 4\n${JSON.stringify({ costUsd: 1.5 })}\n`);
  assert.equal(openaiSpentUsd(dir), 41.5);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("THE REAL ENTRY: a background inspection job picks the OpenAI brain during the test, runs the real gate, saves the verdict from it, and logs which brain and why", async () => {
  const hermes = fs.mkdtempSync(path.join(os.tmpdir(), "oai-job-h-"));
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "oai-job-r-"));
  const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: repo, encoding: "utf8" }).trim();
  sh("init", "-q", "-b", "main", ".");
  fs.mkdirSync(path.join(repo, "RickVault", "07 Knowledge", "Skills"), { recursive: true });
  fs.writeFileSync(path.join(repo, "RickVault", "07 Knowledge", "Skills", "inspection-rubric.md"), "# rubric\n");
  fs.writeFileSync(path.join(repo, "a.ts"), "x\n");
  sh("add", "-A");
  sh("commit", "-qm", "c");
  const head = sh("rev-parse", "HEAD");
  fs.writeFileSync(path.join(hermes, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
  fs.writeFileSync(path.join(hermes, "RICK_OPENAI_INSPECTOR.json"), JSON.stringify({ during_test: true, spend_cap_usd: 60 }));
  fs.writeFileSync(path.join(hermes, "RICK_TEST_MODE.json"), JSON.stringify({ started_at: new Date(Date.now() - 3_600_000).toISOString(), hours: 24, workers: 2 }));
  const jobs = path.join(hermes, "rick-inspections", "jobs");
  fs.mkdirSync(jobs, { recursive: true });
  fs.writeFileSync(path.join(jobs, "pr-777.job.json"), JSON.stringify({ hermesHome: hermes, repoDir: repo, headSha: head, pr: 777, branch: "b", roadmapItem: "loop-fix-core", taskText: "t", prDescription: "d", changedFiles: ["src/lib/rick-loop-doctor/decide.ts"], redosSoFar: 0, patchId: "p1" }));
  const verdict = JSON.stringify({ grade: "B", ran: ["opened a.ts"], wrong: [], fix: [], check: [], lesson: "new", pattern: "clean" });
  const used: string[] = [];
  const claude: InspectorRunner = { id: "claude", run: async () => { used.push("claude"); return { kind: "ok", text: verdict, model: "claude", tokensIn: 1, tokensOut: 1, costUsd: 0 }; } };
  const openai: InspectorRunner = { id: "openai:x", run: async () => { used.push("openai"); return { kind: "ok", text: verdict, model: "openai:gpt-6.1-sol", tokensIn: 10, tokensOut: 5, costUsd: 0.4 }; } };
  const decision = await runInspectionJob(hermes, 777, (job) => chooseAndWrap(hermes, job, claude, () => openai));
  assert.equal(decision.kind, "pass");
  assert.deepEqual(used, ["openai"], "a CORE pull request, judged by OpenAI because the test is running");
  assert.equal(openaiSpentUsd(hermes), 0.4);
  assert.match(fs.readFileSync(path.join(hermes, "rick-inspections", "brain.log"), "utf8"), /pr=777 item=loop-fix-core brain=openai why=the 24-hour test/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(hermes, "rick-inspections", "pr-777.json"), "utf8")).latest.model, "openai:gpt-6.1-sol");
  // the test is over: the very next job goes to Claude
  fs.writeFileSync(path.join(hermes, "RICK_TEST_MODE.json"), JSON.stringify({ started_at: new Date(Date.now() - 30 * 3_600_000).toISOString(), hours: 24, workers: 2 }));
  used.length = 0;
  fs.writeFileSync(path.join(jobs, "pr-778.job.json"), JSON.stringify({ hermesHome: hermes, repoDir: repo, headSha: head, pr: 778, branch: "b", roadmapItem: "loop-fix-core", taskText: "t", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 0, patchId: "p2" }));
  await runInspectionJob(hermes, 778, (job) => chooseAndWrap(hermes, job, claude, () => openai));
  assert.deepEqual(used, ["claude"], "the test ended: Claude is the Inspector again, automatically");
  fs.rmSync(hermes, { recursive: true, force: true });
  fs.rmSync(repo, { recursive: true, force: true });
});

test("the cap in the real job path: the OpenAI run gets exactly what is left of the cap, and a run that could not finish still counts its cost and Claude takes the pull request", async () => {
  const dir = home({ enabled: true, spend_cap_usd: 60, during_test: true });
  recordOpenAiUsage(dir, { at: "2026-10-18T16:00:00Z", purpose: "inspection", pr: 1, model: "m", tokensIn: 1, tokensOut: 1, costUsd: 59.5 });
  let received: number | undefined;
  const job = { roadmapItem: "income-x", changedFiles: ["a.md"], pr: 5 };
  const factory = (o: { maxCostUsd?: number }) => { received = o.maxCostUsd; return { id: "openai:x", run: async () => ({ kind: "unavailable" as const, reason: "LIMIT" as const, detail: "cap", spentUsd: 1.2 }) }; };
  const r = chooseAndWrap(dir, job, fake("claude"), factory as never);
  assert.equal(received, 0.5, "cap 60 minus 59.5 spent");
  const out = await r.run({ prompt: "x", cwd: dir, timeoutMs: 1000 });
  assert.equal(out.kind === "ok" && out.model, "claude", "Claude took it");
  assert.equal(openaiSpentUsd(dir), 60.7, "the failed run's $1.20 is counted");
  fs.rmSync(dir, { recursive: true, force: true });
});
