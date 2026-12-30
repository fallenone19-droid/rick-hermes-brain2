/**
 * The adapt rule (lib/done-gate.js, Michael 2026-12-29: "make Morty adapt the scaffold, not just copy it"). After
 * scaffold_app wrote a PROJECT folder, deliver() is refused until app.js and app.test.js both differ from what the
 * scaffold wrote (hashes, so an edit by any tool counts) and the tests ran after the newer change. A concept folder
 * (<project>/concepts/x) is not held to it. The scaffold's files count as writes of this message; a scaffold into an
 * empty folder is a new app (concepts rule). CHAT_SCAFFOLD_ADAPT=0 turns the rule off. Messages are plain words.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDoneGate } from "../lib/done-gate.js";
import { scaffoldApp } from "../lib/scaffold.js";

const PASSED = "TESTS PASSED (node --test; 6 passed, 0 failed; exit 0; 0.4s).";
const CLEAN = "LOOKED AT file:///x as desktop (1100x800).\nPAGE ERRORS (0): none\nLAYOUT PROBLEMS (0): none\nDESIGN LINT (0 must-fix, 0 should-fix)";
const noInspector = { CHAT_DONE_INSPECTOR: "0", CHAT_CONCEPTS: "0" };
const CRM = { name: "Clean CRM", entity: "customer", fields: ["name", "company", "status:lead|active|churned", "last contact:date", "value:money"], kpis: [{ label: "Customers", rule: "count" }, { label: "Active", rule: "count where status=active" }, { label: "Pipeline", rule: "sum value" }], layout: "sidebar" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touch = (f, add) => { fs.appendFileSync(f, add); const t = new Date(); fs.utimesSync(f, t, t); };

test("a scaffolded project folder is refused until app.js AND app.test.js changed and the tests ran after the change; then it goes through", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const folder = path.join(d, "crm");
  const g = createDoneGate({ env: noInspector });
  const out = scaffoldApp({ ...CRM, folder });
  assert.match(out, /^SCAFFOLD WRITTEN to /);
  assert.match(out, /KPIs: Customers \(count\) · Active \(count where status=active\) · Pipeline \(sum value\)\./);
  assert.match(out, /A scaffold that was not adapted .* is refused at delivery/);
  g.note("scaffold_app", { ...CRM, folder }, out);
  g.note("run_tests", { folder }, PASSED);
  g.note("look_at_page", { target: folder }, CLEAN);
  let v = await g.deliveryCheck(folder, "Build me a customer management application");
  assert.equal(v.ok, false);
  assert.match(v.text, /^DELIVERY REFUSED: not verified yet\.\n- the scaffold in .*crm was not adapted: app\.js and app\.test\.js are still exactly what scaffold_app wrote\./);
  assert.match(v.text, /at least one business rule from his request as a pure function in app\.js/);
  assert.match(v.text, /a real action on the detail view/);
  assert.match(v.text, /KPI labels in the domain's words/);
  assert.match(g.evidenceLines().join("\n"), /scaffold: NOT adapted/);
  // the nudge gate asks for it too, once
  const miss = g.missing("Build me a customer management application");
  assert.deepEqual(miss.map((m) => m.kind), ["adapt"]);

  // only the code changed: the test file is still the generated one
  touch(path.join(folder, "app.js"), "\n// needsFollowUp\n");
  g.note("edit_file", { path: path.join(folder, "app.js"), old_text: "a", new_text: "b" }, "ok");
  g.note("run_tests", { folder }, PASSED);
  g.note("look_at_page", { target: folder }, CLEAN);
  v = await g.deliveryCheck(folder, "Build me a customer management application");
  assert.match(v.text, /app\.test\.js is still exactly what scaffold_app wrote \(the code changed, but no test covers the change\)/);

  // both changed, but the tests ran BEFORE the test file changed
  await sleep(20);
  touch(path.join(folder, "app.test.js"), "\n// test needsFollowUp\n");
  g.note("edit_file", { path: path.join(folder, "app.test.js"), old_text: "a", new_text: "b" }, "ok");
  g.note("look_at_page", { target: folder }, CLEAN);
  v = await g.deliveryCheck(folder, "Build me a customer management application");
  assert.match(v.text, /run_tests .*crm/, "a test run is owed after the change");
  await sleep(20);
  g.note("run_tests", { folder }, PASSED);
  v = await g.deliveryCheck(folder, "Build me a customer management application");
  assert.deepEqual(v, { ok: true, verified: "tests passed · page looked at, no problems · scaffold adapted (app.js + tests changed)" });
  assert.match(g.evidenceLines().join("\n"), /scaffold: adapted/);
});

test("a change made by any tool counts (the hash, not the tool), and a run whose tests FAILED after the change still refuses", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const folder = path.join(d, "crm");
  const g = createDoneGate({ env: noInspector });
  g.note("scaffold_app", { ...CRM, folder }, scaffoldApp({ ...CRM, folder }));
  // edited through the shell (sed -i): the gate saw no edit_file, only the files differ
  touch(path.join(folder, "app.js"), "\n// rule\n");
  touch(path.join(folder, "app.test.js"), "\n// rule test\n");
  await sleep(20);
  g.note("run_tests", { folder }, "TESTS FAILED (node --test; 6 passed, 1 failed; exit 1).\nFAILING:\n- rule");
  g.note("look_at_page", { target: folder }, CLEAN);
  let v = await g.deliveryCheck(folder, "crm");
  assert.equal(v.ok, false);
  assert.match(v.text, /FAILED: fix the code/);
  assert.doesNotMatch(v.text, /was not adapted/);
  g.note("run_tests", { folder }, PASSED);
  v = await g.deliveryCheck(folder, "crm");
  assert.equal(v.ok, true);
  assert.match(v.verified, /scaffold adapted/);
});

test("the API variant: public/app.js and public/app.test.js are the files that must change", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const folder = path.join(d, "api");
  const g = createDoneGate({ env: noInspector });
  const out = scaffoldApp({ ...CRM, folder, layout: "topbar", api: true });
  assert.match(out, /public\/app\.js, public\/app\.test\.js/);
  g.note("scaffold_app", { ...CRM, folder, api: true }, out);
  g.note("run_tests", { folder }, PASSED);
  g.note("look_at_page", { target: path.join(folder, "public") }, CLEAN);
  let v = await g.deliveryCheck(folder, "crm with api");
  assert.match(v.text, /public\/app\.js and public\/app\.test\.js are still exactly what scaffold_app wrote/);
  touch(path.join(folder, "public/app.js"), "\n// rule\n");
  touch(path.join(folder, "public/app.test.js"), "\n// rule test\n");
  await sleep(20);
  g.note("run_tests", { folder }, PASSED);
  g.note("look_at_page", { target: path.join(folder, "public") }, CLEAN);
  v = await g.deliveryCheck(folder, "crm with api");
  assert.equal(v.ok, true, v.text);
});

test("a concept folder is not held to the rule (it is marked as a written concept); the project is; a scaffold into an empty folder is a new app", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const proj = path.join(d, "crm");
  const g = createDoneGate({ env: { CHAT_DONE_INSPECTOR: "0" } }); // concepts rule ON
  for (const n of ["a", "b", "c"]) {
    const cf = path.join(proj, "concepts", n);
    g.note("scaffold_app", { ...CRM, folder: cf }, scaffoldApp({ ...CRM, folder: cf, layout: n === "c" ? "phone" : n === "b" ? "topbar" : "sidebar" }));
    g.note("look_at_page", { target: cf }, `${CLEAN}\nDESIGN CHECK vs reference "Business application (CRM)": grade B`);
  }
  g.note("scaffold_app", { ...CRM, folder: proj }, scaffoldApp({ ...CRM, folder: proj }));
  g.note("run_tests", { folder: proj }, PASSED);
  g.note("look_at_page", { target: proj }, CLEAN);
  let v = await g.deliveryCheck(proj, "Build me a customer management application");
  assert.equal(v.ok, false);
  assert.match(v.text, /was not adapted/);
  assert.doesNotMatch(v.text, /concepts stage is owed/, "three scaffolded concepts were looked at");
  assert.doesNotMatch(v.text, /concepts\/a/, "the concept folders are not projects of their own");
  assert.match(g.evidenceLines().join("\n"), /new app, concepts: a B, b B, c B/);
  touch(path.join(proj, "app.js"), "\n// rule\n");
  touch(path.join(proj, "app.test.js"), "\n// rule test\n");
  await sleep(20);
  g.note("run_tests", { folder: proj }, PASSED);
  v = await g.deliveryCheck(proj, "Build me a customer management application");
  assert.equal(v.ok, true, v.text);
  assert.match(v.verified, /3 concepts tried \(a B, b B, c B\) · scaffold adapted/);
});

test("a later chat message (\"deliver it\"): the gate has no record of its own and reads the .scaffold.json marker the scaffold left", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const folder = path.join(d, "crm");
  scaffoldApp({ ...CRM, folder }); // message 1 (another gate instance saw it)
  assert.ok(fs.existsSync(path.join(folder, ".scaffold.json")), "the marker is on disk");
  const g = createDoneGate({ env: noInspector }); // message 2
  g.note("run_tests", { folder }, PASSED);
  g.note("look_at_page", { target: folder }, CLEAN);
  let v = await g.deliveryCheck(folder, "deliver it");
  assert.equal(v.ok, false);
  assert.match(v.text, /was not adapted: app\.js and app\.test\.js are still exactly what scaffold_app wrote/);
  touch(path.join(folder, "app.js"), "\n// rule\n");
  touch(path.join(folder, "app.test.js"), "\n// rule test\n");
  await sleep(20);
  g.note("run_tests", { folder }, PASSED);
  v = await g.deliveryCheck(folder, "deliver it");
  assert.equal(v.ok, true, v.text);
  assert.match(v.verified, /scaffold adapted/);
  // a hand-built folder with no marker is not held to the rule
  const h = path.join(d, "hand"); fs.mkdirSync(h); fs.writeFileSync(path.join(h, "index.html"), "<h1>x</h1>"); fs.writeFileSync(path.join(h, "package.json"), "{}");
  const g2 = createDoneGate({ env: noInspector });
  g2.note("run_tests", { folder: h }, "NO TESTS TO RUN (no runner found).");
  g2.note("look_at_page", { target: h }, CLEAN);
  assert.equal((await g2.deliveryCheck(h, "deliver it")).ok, true);
});

test("an abandoned scaffold (app.js and app.test.js deleted, page rebuilt by hand) is not held to the rule; a corrupt marker is ignored", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const folder = path.join(d, "rebuilt");
  scaffoldApp({ ...CRM, folder });
  for (const n of ["app.js", "app.test.js", "index.html", "styles.css", "package.json"]) fs.unlinkSync(path.join(folder, n));
  fs.writeFileSync(path.join(folder, "index.html"), "<h1>hand built</h1>");
  const g = createDoneGate({ env: noInspector });
  g.note("run_tests", { folder }, "NO TESTS TO RUN (no runner found).");
  g.note("look_at_page", { target: folder }, CLEAN);
  const v = await g.deliveryCheck(folder, "deliver it");
  assert.equal(v.ok, true, v.text);
  assert.doesNotMatch(v.verified, /scaffold/);
  const c = path.join(d, "corrupt");
  scaffoldApp({ ...CRM, folder: c });
  fs.writeFileSync(path.join(c, ".scaffold.json"), "{not json");
  const g2 = createDoneGate({ env: noInspector });
  g2.note("run_tests", { folder: c }, PASSED);
  g2.note("look_at_page", { target: c }, CLEAN);
  assert.equal((await g2.deliveryCheck(c, "deliver it")).ok, true);
});

test("the test run is tied to the file versions, not to clocks: a file whose mtime is in the future still passes once the tests ran on it; a concept folder delivered on its own is not held to the rule", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const folder = path.join(d, "crm");
  const g = createDoneGate({ env: noInspector });
  g.note("scaffold_app", { ...CRM, folder }, scaffoldApp({ ...CRM, folder }));
  touch(path.join(folder, "app.js"), "\n// rule\n");
  touch(path.join(folder, "app.test.js"), "\n// rule test\n");
  const future = new Date(Date.now() + 3600_000);
  fs.utimesSync(path.join(folder, "app.js"), future, future);
  g.note("run_tests", { folder }, PASSED);
  g.note("look_at_page", { target: folder }, CLEAN);
  const v = await g.deliveryCheck(folder, "crm");
  assert.equal(v.ok, true, v.text);
  const c = path.join(d, "proj", "concepts", "b");
  fs.mkdirSync(path.join(d, "proj"), { recursive: true }); fs.writeFileSync(path.join(d, "proj", "package.json"), "{}");
  const g2 = createDoneGate({ env: noInspector });
  g2.note("scaffold_app", { ...CRM, folder: c }, scaffoldApp({ ...CRM, folder: c }));
  g2.note("run_tests", { folder: c }, PASSED);
  g2.note("look_at_page", { target: c }, CLEAN);
  const v2 = await g2.deliveryCheck(c, "concept");
  assert.doesNotMatch(v2.ok ? "" : v2.text, /was not adapted/);
});

test("CHAT_SCAFFOLD_ADAPT=0 turns the rule off; a scaffold whose output was an error records nothing", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-"));
  const folder = path.join(d, "crm");
  const g = createDoneGate({ env: { ...noInspector, CHAT_SCAFFOLD_ADAPT: "0" } });
  g.note("scaffold_app", { ...CRM, folder }, scaffoldApp({ ...CRM, folder }));
  g.note("run_tests", { folder }, PASSED);
  g.note("look_at_page", { target: folder }, CLEAN);
  const v = await g.deliveryCheck(folder, "crm");
  assert.equal(v.ok, true, v.text);
  assert.doesNotMatch(v.verified, /scaffold adapted/, "the rule is off: it does not claim anything");
  const g2 = createDoneGate({ env: noInspector });
  g2.note("scaffold_app", { ...CRM, folder }, scaffoldApp({ ...CRM, folder })); // "error: … already has index.html"
  assert.deepEqual(g2.missing("crm"), []);
  assert.deepEqual(g2.evidenceLines(), []);
});
