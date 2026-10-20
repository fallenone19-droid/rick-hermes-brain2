import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runBudgetStep } from "./budget-step";
import { readAppAlertInbox } from "../../../scripts/rick-app-alerts.mjs";

const NOW = new Date("2026-10-20T18:00:00Z");
const hermes = (readings: object) => {
  const dir = mkdtempSync(path.join(tmpdir(), "budget-step-"));
  writeFileSync(path.join(dir, "RICK_BUDGET_READINGS.json"), JSON.stringify(readings));
  return dir;
};
const rows = (dir: string) => (readAppAlertInbox(dir, {}).alerts as Array<{ id: string; body: string; screen: string }>).filter((a) => a.id.startsWith("budget:"));

test("the doctor's budget step writes one quiet Alerts row per service and says it once; a second pass writes nothing", () => {
  const dir = hermes({ ollama: { as_of: "2026-10-17T15:00:00Z", credits_used_pct: 100 } });
  const first = runBudgetStep({ hermes: dir, now: NOW, infraAlerted: {} });
  assert.deepEqual(first.lines, ["Budget: Ollama is out of credits; upgrade or wait."]);
  assert.deepEqual(rows(dir).map((r) => [r.id, r.body, r.screen]), [["budget:ollama", "Ollama is out of credits; upgrade or wait.", "Alerts"]]);
  const second = runBudgetStep({ hermes: dir, now: NOW, infraAlerted: first.infraAlerted });
  assert.deepEqual(second.lines, []);
  assert.equal(rows(dir).length, 1);
  writeFileSync(path.join(dir, "RICK_BUDGET_READINGS.json"), JSON.stringify({ ollama: { as_of: "2026-10-20T17:00:00Z", credits_used_pct: 10 } }));
  const fine = runBudgetStep({ hermes: dir, now: NOW, infraAlerted: second.infraAlerted });
  assert.deepEqual(fine.lines, []);
  assert.equal(rows(dir).length, 0, "the row goes when it is fine again");
});

test("a row that cannot be written is tried again next pass (its memory is not kept) and never throws", () => {
  const dir = hermes({ ollama: { as_of: "2026-10-17T15:00:00Z", credits_used_pct: 100 } });
  const blocker = path.join(dir, "rick-app-alerts");
  writeFileSync(blocker, "a file where the folder should be");
  const r = runBudgetStep({ hermes: dir, now: NOW, infraAlerted: {} });
  assert.match(r.lines[0], /^Budget alert not written/);
  assert.deepEqual(r.infraAlerted, {});
});

test("the doctor runs the budget step, and nothing in the launch decision reads it (display only)", () => {
  const doctor = readFileSync(path.join(__dirname, "..", "..", "..", "scripts", "rick-loop-doctor.mts"), "utf8");
  assert.match(doctor, /runBudgetStep\(\{ hermes, now, infraAlerted: state\.infraAlerted \}\)/);
  assert.doesNotMatch(doctor, /budgetStep\.(blocked|stop|reason)/);
  const decide = readFileSync(path.join(__dirname, "decide.ts"), "utf8");
  assert.doesNotMatch(decide, /budget-step|budgetStep|budget-view/);
});
