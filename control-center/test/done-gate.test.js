/**
 * The definition-of-done gate (lib/done-gate.js): nothing written means no gate; code written asks for run_tests, then a
 * failing run asks for a fix, a passing run after the last change is enough; a page asks for a look after the last change
 * and a look with problems is not enough; an Android app asks for build then run, a crash is not enough; nudges are
 * bounded; the Inspector runs once when the evidence is in, a C hands the problems back once, the closing note says what
 * was and was not verified; CHAT_DONE_GATE=0 turns it off; the prompt holds the request, the evidence and the files.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chatInspectionPrompt, claudeChatInspector, createDoneGate, projectOf } from "../lib/done-gate.js";

const proj = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "gate-")); fs.writeFileSync(path.join(d, "package.json"), "{}"); return d; };
const env = { CHAT_DONE_INSPECTOR: "0" };

test("no writes: no nudge, no note; a question answered with read_file only is untouched", async () => {
  const g = createDoneGate({ env });
  g.note("read_file", { path: "/x/y.js" }, "content");
  assert.equal(await g.nextStep("what does y do?"), null);
  assert.equal(g.closingNote(), "");
});

test("code written: asks for run_tests once; a FAILED run asks for the fix; a PASSED run after the last change passes; a change after the run asks again", async () => {
  const d = proj();
  const g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "sum.js") }, "ok");
  const n1 = await g.nextStep("make sum");
  assert.match(n1.message, /run_tests .*never|write tests for the main behaviours/);
  assert.match(n1.message, /Automatic done check/);
  g.note("run_tests", { folder: d }, "TESTS FAILED (node --test; 1 passed, 1 failed; exit 1; 0.2s).\nFAILING:\n- adds");
  const n2 = await g.nextStep("make sum");
  assert.equal(n2, null, "the tests kind for this project was already asked once: no second nudge for it");
  assert.match(g.closingNote(), /NOT VERIFIED:[\s\S]*FAILED/);
  g.note("run_tests", { folder: d }, "TESTS PASSED (node --test; 2 passed, 0 failed; exit 0; 0.2s).");
  assert.equal(await g.nextStep("make sum"), null);
  assert.match(g.closingNote(), /DONE CHECK: tests passed\.$/);
  g.note("edit_file", { path: path.join(d, "sum.js"), old_text: "a", new_text: "b" }, "ok");
  assert.match(g.closingNote(), /NOT VERIFIED:[\s\S]*changed after the last test run/);
});

test("a page: needs a look after the last change; a look with problems is not enough; a clean look is; a static folder with NO TESTS is excused from tests", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gate-page-"));
  const g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  const n1 = await g.nextStep("make a page");
  assert.match(n1.message, /look_at_page/);
  assert.doesNotMatch(n1.message, /run_tests/);
  g.note("look_at_page", { target: d }, "LOOKED AT file:///x as desktop (1100x800).\nPAGE ERRORS (1): \n- boom\nLAYOUT PROBLEMS (0): none");
  assert.match(g.closingNote(), /NOT VERIFIED:[\s\S]*page errors/);
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  g.note("look_at_page", { target: path.join(d, "index.html") }, "LOOKED AT file:///x as desktop (1100x800).\nPAGE ERRORS (0): none\nLAYOUT PROBLEMS (0): none");
  assert.equal(await g.nextStep("make a page"), null);
  assert.match(g.closingNote(), /page looked at, no problems\.$/);
  // a look through a dev_server URL counts for the folder the server serves
  const g2 = createDoneGate({ env });
  g2.note("write_file", { path: path.join(d, "index.html") }, "ok");
  g2.note("dev_server", { action: "start", folder: d }, "DEV SERVER RUNNING: http://127.0.0.1:4321/ (srv-x; static)");
  g2.note("look_at_page", { target: "http://127.0.0.1:4321/" }, "LOOKED AT http://127.0.0.1:4321/ as desktop (1100x800).\nThis was a live URL: only the screenshot, title and text could be read.");
  assert.equal(await g2.nextStep("page"), null);
});

test("android: build after the change, then run; a crash is not enough", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gate-android-"));
  fs.writeFileSync(path.join(d, "settings.gradle.kts"), "");
  fs.mkdirSync(path.join(d, "app/src"), { recursive: true });
  const g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "app/src/Main.kt") }, "ok");
  assert.match((await g.nextStep("app")).message, /build_android/);
  g.note("build_android", { folder: d }, "ANDROID BUILD OK (50s): debug APK 6.1 MB at /x.apk");
  assert.match((await g.nextStep("app")).message, /run_android/);
  g.note("run_android", { folder: d }, "PHONE RUN CRASHED: com.a on Android 14");
  assert.match(g.closingNote(), /CRASHED/);
  g.note("run_android", { folder: d }, "PHONE RUN OK: com.a on Android 14 (emulator-5554; 9s).");
  assert.equal(await g.nextStep("app"), null);
  assert.match(g.closingNote(), /ran on the virtual phone/);
});

test("nudges are bounded by CHAT_DONE_MAX_NUDGES and the gate can be switched off", async () => {
  const d = proj();
  const g = createDoneGate({ env: { ...env, CHAT_DONE_MAX_NUDGES: "1" } });
  g.note("write_file", { path: path.join(d, "a.js") }, "ok");
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  assert.ok(await g.nextStep("x"));
  g.note("write_file", { path: path.join(proj(), "b.py") }, "ok");
  assert.equal(await g.nextStep("x"), null, "limit reached");
  assert.match(g.closingNote(), /NOT VERIFIED/);
  const off = createDoneGate({ env: { CHAT_DONE_GATE: "0" } });
  off.note("write_file", { path: path.join(d, "a.js") }, "ok");
  assert.equal(await off.nextStep("x"), null);
  assert.equal(off.closingNote(), "");
});

test("the Inspector runs once when the evidence is in: a C is handed back once with its points, a later B goes in the note; a grader failure is 'not graded', never a pass", async () => {
  const d = proj();
  const seen = [];
  let grade = "C";
  const inspector = async (x) => { seen.push(x); return { grade, pass: grade === "A" || grade === "B", summary: "half done", wrong: ["index.html: the Save button does nothing"], fix: ["wire the button"] }; };
  const g = createDoneGate({ env: {}, inspector });
  g.note("write_file", { path: path.join(d, "a.js") }, "ok");
  g.note("run_tests", { folder: d }, "TESTS PASSED (node --test; 2 passed, 0 failed; exit 0; 0.2s).");
  const n = await g.nextStep("build a thing");
  assert.match(n.message, /graded it C/); assert.match(n.message, /Save button does nothing/); assert.match(n.message, /If a point is wrong, say why/);
  assert.equal(seen.length, 1); assert.equal(seen[0].request, "build a thing"); assert.match(seen[0].evidence[0], /tests: passed/);
  grade = "B";
  assert.equal(await g.nextStep("build a thing"), null);
  assert.equal(seen.length, 2, "graded again after the fix round, for the note");
  assert.match(g.closingNote(), /tests passed · Inspector B\.$/);
  const broken = createDoneGate({ env: {}, inspector: async () => { throw new Error("no claude"); } });
  broken.note("write_file", { path: path.join(d, "a.js") }, "ok");
  broken.note("run_tests", { folder: d }, "TESTS PASSED (x).");
  assert.equal(await broken.nextStep("x"), null);
  assert.match(broken.closingNote(), /Inspector: the Inspector failed: no claude/);
});

test("chatInspectionPrompt holds the request, evidence and file bodies inside job_data; claudeChatInspector maps the grader's answer through parseVerdict", async () => {
  const d = proj();
  fs.writeFileSync(path.join(d, "a.js"), "export const a = 1;\n");
  const p = chatInspectionPrompt({ request: "make a", files: [path.join(d, "a.js"), path.join(d, "missing.js")], evidence: ["x: tests: passed"] });
  assert.match(p, /<job_data>[\s\S]*REQUEST FROM MICHAEL:\nmake a[\s\S]*tests: passed[\s\S]*export const a = 1;[\s\S]*\(could not read\)[\s\S]*<\/job_data>/);
  const insp = claudeChatInspector({ grader: async ({ prompt, cwd }) => ({ ok: true, text: `sure {"grade":"B","summary":"fine","wrong":[],"fix":[]} ${cwd.length > 0 && prompt.length > 0}` }), parseVerdict: (t) => { const m = /"grade":"(\w)"/.exec(t); return m ? { grade: m[1], pass: m[1] === "B", summary: "", wrong: [], fix: [] } : null; } });
  assert.equal((await insp({ request: "r", files: [path.join(d, "a.js")], evidence: [] })).grade, "B");
  const down = claudeChatInspector({ grader: async () => ({ ok: false, reason: "not_installed", detail: "no claude" }), parseVerdict: () => null });
  assert.match((await down({ request: "r", files: [], evidence: [] })).notGraded, /not_installed/);
  assert.equal(projectOf(path.join(d, "deep", "x.js")), d);
});
