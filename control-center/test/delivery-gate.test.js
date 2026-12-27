/**
 * The delivery gate (lib/done-gate.js deliveryCheck, 2026-12-27, chat upgrade item 6): deliver() is refused in code
 * until the folder's evidence is in for THIS message and after its last change: tests passed (a page with no runner is
 * excused), a clean look (pages / served apps), build + phone run (Android), and the Inspector's B or better (graded
 * again after a change). A grader that cannot answer lets the delivery through and says so. The refusals show in the
 * closing note; CHAT_DELIVERY_GATE=0 turns the gate off; the deliver tool itself refuses when the gate says no.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDoneGate, kindsOnDisk, sourceFilesOf } from "../lib/done-gate.js";
import { deliverProject } from "../lib/deliver.js";
import { executeRickSecurityTool } from "../lib/rick-security-tools.js";

const codeProj = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "dgate-")); fs.writeFileSync(path.join(d, "package.json"), "{}"); fs.writeFileSync(path.join(d, "sum.js"), "export const sum = (a, b) => a + b;\n"); return d; };
const pageProj = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "dgate-page-")); fs.writeFileSync(path.join(d, "index.html"), "<h1>hi</h1>"); return d; };
const PASSED = "TESTS PASSED (node --test; 2 passed, 0 failed; exit 0; 0.2s).";
const CLEAN = "LOOKED AT file:///x as desktop (1100x800).\nPAGE ERRORS (0): none\nLAYOUT PROBLEMS (0): none";
const noInspector = { CHAT_DONE_INSPECTOR: "0" };

test("code written this message: refused until run_tests passed after the last change; a change after the run refuses again; the closing note lists the refusals", async () => {
  const d = codeProj();
  const g = createDoneGate({ env: noInspector });
  g.note("write_file", { path: path.join(d, "sum.js") }, "ok");
  let v = await g.deliveryCheck(d, "make sum");
  assert.equal(v.ok, false);
  assert.match(v.text, /^DELIVERY REFUSED: not verified yet\.\n- run_tests /);
  assert.match(v.text, /then deliver again/);
  g.note("run_tests", { folder: d }, "TESTS FAILED (node --test; 1 passed, 1 failed; exit 1).\nFAILING:\n- adds");
  v = await g.deliveryCheck(d, "make sum");
  assert.match(v.text, /^DELIVERY REFUSED \(2 times this message\)/); assert.match(v.text, /FAILED: fix the code/);
  g.note("run_tests", { folder: d }, PASSED);
  v = await g.deliveryCheck(d, "make sum");
  assert.deepEqual(v, { ok: true, verified: "tests passed" });
  g.note("edit_file", { path: path.join(d, "sum.js"), old_text: "a", new_text: "b" }, "ok");
  v = await g.deliveryCheck(d, "make sum");
  assert.match(v.text, /run_tests .* again \(files changed after the last run\)/);
  assert.match(g.closingNote(), /— DELIVERY: refused once this message; the last time because: run_tests .* again/, "the two refusals before the delivery went through are history");
});

test("a page: needs a clean look after the last change; a look with problems refuses; NO TESTS TO RUN is fine for a page", async () => {
  const d = pageProj();
  const g = createDoneGate({ env: noInspector });
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (no runner found).");
  let v = await g.deliveryCheck(d, "make a page");
  assert.match(v.text, /^DELIVERY REFUSED: not verified yet\.\n- look_at_page /); assert.doesNotMatch(v.text, /run_tests/);
  g.note("look_at_page", { target: d }, "LOOKED AT file:///x as desktop (1100x800).\nPAGE ERRORS (1): \n- boom\nLAYOUT PROBLEMS (0): none");
  v = await g.deliveryCheck(d, "make a page");
  assert.match(v.text, /page errors, failed loads or layout problems .*: fix it and look again/);
  g.note("look_at_page", { target: path.join(d, "index.html") }, CLEAN);
  v = await g.deliveryCheck(d, "make a page");
  assert.deepEqual(v, { ok: true, verified: "no test runner (a page) · page looked at, no problems" });
});

test("nothing written this message (\"deliver it\" in a new chat message): the folder's kind is read from disk and fresh evidence is still required", async () => {
  const d = pageProj();
  fs.writeFileSync(path.join(d, "app.js"), "console.log(1)");
  assert.deepEqual([...kindsOnDisk(d)].sort(), ["code", "page"]);
  const g = createDoneGate({ env: noInspector });
  let v = await g.deliveryCheck(d, "deliver it");
  assert.equal(v.ok, false); assert.match(v.text, /- run_tests /); assert.match(v.text, /- look_at_page /);
  g.note("run_tests", { folder: d }, PASSED);
  g.note("look_at_page", { target: d }, CLEAN);
  v = await g.deliveryCheck(d, "deliver it");
  assert.deepEqual(v, { ok: true, verified: "tests passed · page looked at, no problems" });
  assert.equal(g.closingNote(), "", "no code written: no DONE CHECK line, and nothing was refused in the end");
});

test("android: build after the change, then a phone run; a crash refuses", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "dgate-app-"));
  fs.writeFileSync(path.join(d, "settings.gradle.kts"), "");
  const g = createDoneGate({ env: noInspector });
  g.note("write_file", { path: path.join(d, "app/src/main/java/A.kt") }, "ok");
  let v = await g.deliveryCheck(d, "app");
  assert.match(v.text, /- build_android /);
  g.note("build_android", { folder: d }, "ANDROID BUILD OK: app-debug.apk");
  v = await g.deliveryCheck(d, "app");
  assert.match(v.text, /- run_android /);
  g.note("run_android", { folder: d }, "PHONE RUN CRASHED: FATAL EXCEPTION");
  v = await g.deliveryCheck(d, "app");
  assert.match(v.text, /CRASHED on the virtual phone/);
  g.note("run_android", { folder: d }, "PHONE RUN OK: started, 3 screens looked at");
  v = await g.deliveryCheck(d, "app");
  assert.deepEqual(v, { ok: true, verified: "built and ran on the virtual phone" });
});

test("the Inspector: a C refuses with the grade and the fix list; the same version is not graded twice; a fix then B passes; a grader that cannot answer lets it through and says so", async () => {
  const d = codeProj();
  const seen = [];
  let grade = "C";
  const inspector = async (x) => { seen.push(x); return { grade, pass: grade === "A" || grade === "B", summary: "the form posts nowhere", wrong: ["index.html: the form action is an invented Formspree id"], fix: ["use a real endpoint or a mailto"] }; };
  const g = createDoneGate({ env: {}, inspector });
  g.note("write_file", { path: path.join(d, "sum.js") }, "ok");
  g.note("run_tests", { folder: d }, PASSED);
  let v = await g.deliveryCheck(d, "build the plumber site");
  assert.equal(v.ok, false);
  assert.match(v.text, /the Inspector graded this build C \(the form posts nowhere\)\. A delivery needs B or better\. It found:\n {2}- index\.html: the form action is an invented Formspree id\n {2}Fix:\n {2}- use a real endpoint/);
  assert.match(v.text, /do not argue with the grade and do not fake a check/);
  assert.equal(seen.length, 1); assert.equal(seen[0].request, "build the plumber site"); assert.deepEqual(seen[0].files, [path.join(d, "sum.js")]);
  v = await g.deliveryCheck(d, "build the plumber site");
  assert.equal(seen.length, 1, "the same version is not graded again"); assert.equal(v.ok, false);
  grade = "B";
  g.note("edit_file", { path: path.join(d, "sum.js"), old_text: "a", new_text: "b" }, "ok");
  v = await g.deliveryCheck(d, "build the plumber site");
  assert.match(v.text, /run_tests/, "a change needs its tests again before the Inspector");
  g.note("run_tests", { folder: d }, PASSED);
  v = await g.deliveryCheck(d, "build the plumber site");
  assert.equal(seen.length, 2, "graded again after the change");
  assert.deepEqual(v, { ok: true, verified: "tests passed · Inspector B" });
  assert.match(g.closingNote(), /DONE CHECK: tests passed · Inspector B\.$/, "delivered in the end: the refusals are not in the note");
  // the grader is down: through, and said so
  const down = createDoneGate({ env: {}, inspector: async () => { throw new Error("no claude"); } });
  down.note("write_file", { path: path.join(d, "sum.js") }, "ok");
  down.note("run_tests", { folder: d }, PASSED);
  v = await down.deliveryCheck(d, "x");
  assert.equal(v.ok, true); assert.match(v.verified, /^tests passed · Inspector could not grade it \(the Inspector failed: no claude\)$/);
  // nothing written this message: the Inspector reads the folder's own source files
  const fresh = createDoneGate({ env: {}, inspector });
  fresh.note("run_tests", { folder: d }, PASSED);
  v = await fresh.deliveryCheck(d, "deliver it");
  assert.equal(v.ok, true);
  assert.deepEqual(seen.at(-1).files, sourceFilesOf(d)); assert.ok(seen.at(-1).files.includes(path.join(d, "sum.js")));
  assert.match(seen.at(-1).evidence.at(-1), /delivery asked for; evidence this message: tests passed/);
});

test("review fix (12-27): a folder of notes or data (no code, page or app) needs no tests or look; the Inspector still reads it", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "dgate-docs-"));
  fs.writeFileSync(path.join(d, "plan.md"), "# Plan\n"); fs.writeFileSync(path.join(d, "numbers.csv"), "a,b\n1,2\n");
  assert.equal(kindsOnDisk(d).size, 0);
  const g = createDoneGate({ env: noInspector });
  g.note("write_file", { path: path.join(d, "plan.md") }, "ok");
  assert.deepEqual(await g.deliveryCheck(d, "write the plan"), { ok: true, verified: "notes or data, nothing to run" });
  const seen = [];
  const graded = createDoneGate({ env: {}, inspector: async (x) => { seen.push(x); return { grade: "B", pass: true, summary: "fine", wrong: [], fix: [] }; } });
  assert.deepEqual(await graded.deliveryCheck(d, "write the plan"), { ok: true, verified: "notes or data, nothing to run · Inspector B" });
  assert.ok(seen[0].files.some((f) => f.endsWith("plan.md")));
});

test("review fix (12-27): run_tests with a bare command that counts no tests is not evidence; the gate and the done check both say so", async () => {
  const { runTests, describeTests } = await import("../lib/run-harness.js");
  const d = codeProj();
  const out = describeTests(await runTests({ folder: d, command: "echo ok" }));
  assert.match(out, /^TESTS PASSED \(bash -lc echo ok; exit 0/); assert.match(out, /no tests were counted/);
  const g = createDoneGate({ env: noInspector });
  g.note("write_file", { path: path.join(d, "sum.js") }, "ok");
  g.note("run_tests", { folder: d, command: "echo ok" }, out);
  const v = await g.deliveryCheck(d, "make sum");
  assert.equal(v.ok, false); assert.match(v.text, /exited 0 but counted no tests \(a bare command is not a test run\)/);
  assert.match(g.closingNote(), /NOT VERIFIED:[\s\S]*counted no tests/);
  g.note("run_tests", { folder: d }, PASSED);
  assert.deepEqual(await g.deliveryCheck(d, "make sum"), { ok: true, verified: "tests passed" });
});

test("switches: CHAT_DELIVERY_GATE=0 or CHAT_DONE_GATE=0 lets everything through; the Sandbox refuses", async () => {
  const d = codeProj();
  assert.deepEqual(await createDoneGate({ env: { CHAT_DELIVERY_GATE: "0" } }).deliveryCheck(d), { ok: true, verified: "the delivery gate is off" });
  assert.deepEqual(await createDoneGate({ env: { CHAT_DONE_GATE: "0" } }).deliveryCheck(d), { ok: true, verified: "the delivery gate is off" });
  const v = await createDoneGate({ env: noInspector, sandboxOn: () => true }).deliveryCheck(d);
  assert.equal(v.ok, false); assert.match(v.text, /Sandbox button is on/);
});

test("the card and the record carry what the gate verified; the deliver tool returns the refusal text instead of delivering", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dgate-data-"));
  const prev = process.env.CONTROL_CENTER_DATA_DIR; process.env.CONTROL_CENTER_DATA_DIR = dir;
  try {
    const d = pageProj();
    const r = await deliverProject({ folder: d, title: "Page", tested: "looked", verified: "tests passed · Inspector B" }, {});
    assert.equal(r.ok, true); assert.match(r.card, /\nChecked by the chat system: tests passed · Inspector B\n/);
    const rec = JSON.parse(fs.readFileSync(path.join(dir, "deliveries", "index.json"), "utf8"))[0];
    assert.equal(rec.verified, "tests passed · Inspector B");
    const plain = await deliverProject({ folder: d, title: "Page", tested: "looked" }, {});
    assert.doesNotMatch(plain.card, /Checked by the chat system/);
    let asked = "";
    const out = await executeRickSecurityTool("deliver", { folder: d, title: "Page", tested: "looked" }, { tenantBindKey: "t", deliveryCheck: async (f) => { asked = f; return { ok: false, text: "DELIVERY REFUSED: not verified yet.\n- look_at_page x" }; } });
    assert.equal(asked, d); assert.match(out, /^DELIVERY REFUSED/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "deliveries", "index.json"), "utf8")).length, 2, "nothing new was delivered");
    const ok = await executeRickSecurityTool("deliver", { folder: d, title: "Page", tested: "looked" }, { tenantBindKey: "t", deliveryCheck: async () => ({ ok: true, verified: "page looked at, no problems" }) });
    assert.match(ok, /^DELIVERED \(web/); assert.match(ok, /Checked by the chat system: page looked at, no problems/);
  } finally { if (prev === undefined) delete process.env.CONTROL_CENTER_DATA_DIR; else process.env.CONTROL_CENTER_DATA_DIR = prev; }
});
