import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { noPassMessage, noPassStep, type TryRow } from "./no-pass-notice";

const start = "2026-10-18T17:00:00Z";
const at = (h: number) => new Date(Date.parse(start) + h * 3_600_000);
const row = (item: string, grade: string, h: number, inspector = "openai:gpt-6.1-sol"): TryRow => ({ item, grade, inspectedAt: at(h).toISOString(), reason: "the cover has no age range", inspector });

test("no notice before 3 hours, none once something passed, one with grades and reasons when nothing did", () => {
  assert.equal(noPassMessage(start, at(2.9), [row("a", "D", 1)]), null);
  assert.equal(noPassMessage(start, at(3.1), [row("a", "D", 1), row("b", "B", 2)]), null);
  const m = noPassMessage(start, at(3.1), [row("a", "D", 1), row("b", "C", 2, "claude-opus-5-5")])!;
  assert.match(m, /^Nothing has passed in the first 3 hours of the test \(2 inspections, none B or better\)\. Rick keeps running\.\na: D \(OpenAI\): the cover has no age range\nb: C \(Claude\)/);
  assert.match(noPassMessage(start, at(3.1), [])!, /no pull request has been inspected yet/);
  assert.equal(noPassMessage(start, at(3.1), [row("old", "D", -5)])!.includes("old"), false, "tries from before the test do not count");
});

test("the doctor step writes ONE Alerts row for the test and never repeats it", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "nopass-"));
  fs.writeFileSync(path.join(home, "RICK_TEST_MODE.json"), JSON.stringify({ started_at: start, hours: 24 }));
  fs.mkdirSync(path.join(home, "rick-inspections"));
  fs.writeFileSync(path.join(home, "rick-inspections", "pr-9.json"), JSON.stringify({ history: [{ roadmapItem: "income-x", grade: "D", inspectedAt: at(1).toISOString(), wrong: ["no sources"], model: "openai:gpt-6.1-sol" }] }));
  const env = { ...process.env, RICK_APP_ALERTS_FILE: path.join(home, "inbox.json") } as NodeJS.ProcessEnv;
  assert.equal(noPassStep(home, at(2), env), "", "too early");
  assert.match(noPassStep(home, at(3.2), env), /one notice was written/);
  const inbox = JSON.parse(fs.readFileSync(path.join(home, "inbox.json"), "utf8"));
  assert.deepEqual(inbox.alerts.map((a: { id: string; kind: string }) => [a.id, a.kind]), [["alert:test-no-pass", "alert"]]);
  assert.match(inbox.alerts[0].body, /income-x: D \(OpenAI\): no sources/);
  assert.equal(noPassStep(home, at(4), env), "", "once");
  fs.rmSync(home, { recursive: true, force: true });
});
