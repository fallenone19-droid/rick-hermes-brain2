/**
 * Application scaffolds (lib/scaffold.js): field specs parse, sample data is deterministic and complete, the three
 * layouts (and the API variant) generate, their own node tests pass as written, a scaffold refuses a used folder,
 * the tool answers with what to do next; with a browser, the pages have 0 errors, 0 layout problems, 0 must-fix lint.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCAFFOLD_TOOL, generateScaffold, parseField, resolveScaffold, sampleRows, scaffoldApp, writeScaffold } from "../lib/scaffold.js";
import { candidateBrowsers, lookAndDescribe } from "../lib/page-eyes.js";
import { lintSources } from "../lib/design-lint.js";

const haveBrowser = candidateBrowsers().length > 0;
const HVAC = { name: "HVAC Orders", entity: "work order", fields: ["customer", "address", "issue:text", "technician", "priority:low|normal|urgent", "status:open|scheduled|done", "scheduled:date", "price:money"], layout: "sidebar", hue: "blue" };
// a nested `node --test` must not think it is one of this runner's children (NODE_TEST_CONTEXT), or it prints nothing readable
const nodeTest = (cwd, files) => { const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; return execFileSync(process.execPath, ["--test", "--test-reporter=tap", ...files], { cwd, env, encoding: "utf8", timeout: 60_000 }); };

test("parseField: enums, typed fields, guessed types, bad input", () => {
  assert.deepEqual(parseField("status:open|scheduled|done"), { key: "status", label: "Status", type: "enum", options: ["open", "scheduled", "done"] });
  assert.deepEqual(parseField("follow up:date"), { key: "followUp", label: "Follow Up", type: "date", options: [] });
  assert.equal(parseField("price").type, "money");
  assert.equal(parseField("scheduled").type, "date");
  assert.equal(parseField("phone").type, "phone");
  assert.equal(parseField("customer").type, "text");
  assert.equal(parseField(""), null);
  const r = resolveScaffold({ name: "X", entity: "Work Order!", fields: "name, status:a|b, when:date", layout: "weird" });
  assert.equal(r.entity, "work order");
  assert.equal(r.entities, "work orders");
  assert.equal(r.layout, "sidebar");
  assert.equal(r.fields.length, 3);
  assert.equal(resolveScaffold({ fields: ["status:a|b"] }).fields[0].key, "name", "a title field is added when the first field is not text");
});

test("sampleRows: deterministic, every field filled, dates valid, money numeric", () => {
  const f = resolveScaffold(HVAC).fields;
  const a = sampleRows(f, 10), b = sampleRows(f, 10);
  assert.deepEqual(a, b);
  assert.equal(a.length, 10);
  for (const row of a) { for (const x of f) assert.ok(row[x.key] !== undefined && row[x.key] !== "", x.key); assert.match(row.scheduled, /^\d{4}-\d{2}-\d{2}$/); assert.equal(typeof row.price, "number"); }
  assert.equal(new Set(a.map((r) => r.customer)).size, 10);
});

test("generateScaffold: three layouts and the API variant; the static one has no server, the API one serves public/", () => {
  const side = generateScaffold(HVAC);
  assert.deepEqual(Object.keys(side.files), ["index.html", "styles.css", "app.js", "app.test.js", "package.json", "README.md"]);
  assert.match(side.files["index.html"], /class="shell"/);
  assert.match(side.files["index.html"], /design\/tokens\.css/);
  assert.match(side.files["index.html"], /<th class="num" data-sort="price">Price<\/th>/);
  assert.match(side.files["index.html"], /<select id="f_priority" name="priority"><option value="low">Low<\/option>/);
  assert.doesNotMatch(side.files["styles.css"], /^\.(shell|nav|kpis|btn|pill|tbl)\b/m, "the app css never starts a rule with a system class");
  const phone = generateScaffold({ ...HVAC, layout: "phone" });
  assert.match(phone.files["index.html"], /class="tabs"/);
  assert.match(phone.files["index.html"], /class="page has-tabs"/);
  const top = generateScaffold({ ...HVAC, layout: "topbar", api: true });
  assert.deepEqual(Object.keys(top.files).sort(), ["README.md", "package.json", "public/app.js", "public/app.test.js", "public/index.html", "public/sample.json", "public/styles.css", "server.js", "test/api.test.js"]);
  assert.match(top.files["public/app.js"], /var API = "\/api\/items"/);
  assert.match(side.files["app.js"], /var API = null/);
});

test("writeScaffold: files + design system on disk; the generated tests pass as written; a used folder is refused; the tool text says what next", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "scaf-"));
  const r = writeScaffold(path.join(d, "side"), HVAC);
  assert.equal(r.ok, true);
  assert.ok(fs.existsSync(path.join(d, "side", "design", "tokens.css")));
  assert.equal(lintSources(path.join(d, "side")).redefined.length, 0);
  assert.equal(lintSources(path.join(d, "side")).rawColours.length, 0);
  assert.match(nodeTest(path.join(d, "side"), ["app.test.js"]), /^# pass 6$/m);
  const p = writeScaffold(path.join(d, "phone"), { name: "Pocket Leads", entity: "lead", fields: ["name", "phone:phone", "stage:new|contacted|won|lost", "value:money", "follow up:date"], layout: "phone", mood: "warm", hue: "violet" });
  assert.equal(p.ok, true);
  assert.match(nodeTest(path.join(d, "phone"), ["app.test.js"]), /^# pass 6$/m);
  const a = writeScaffold(path.join(d, "api"), { name: "Invoices", entity: "invoice", fields: ["client", "email:email", "status:draft|sent|paid", "due:date", "amount:money", "notes:text"], layout: "topbar", api: true, hue: "green" });
  assert.equal(a.ok, true);
  assert.equal(a.appFolder, path.join(d, "api", "public"));
  assert.match(nodeTest(path.join(d, "api"), ["test/api.test.js", "public/app.test.js"]), /^# pass 7$/m);
  // refuse to overwrite
  assert.match(writeScaffold(path.join(d, "side"), HVAC).reason, /already has index\.html/);
  assert.match(scaffoldApp({ folder: path.join(d, "api"), name: "x", entity: "x", fields: ["name"] }), /^error: .*already has/);
  const out = scaffoldApp({ ...HVAC, folder: path.join(d, "tool") }, { onFileChange: () => {} });
  assert.match(out, /^SCAFFOLD WRITTEN to .*\/tool \(sidebar layout, static\): index\.html, styles\.css, app\.js, app\.test\.js, package\.json, README\.md \+ design\/ \(calm · light · comfortable · hue 215\)\./);
  assert.match(out, /Entity: work order with fields customer:text, address:text, issue:text, technician:text, priority:enum\(low\|normal\|urgent\)/);
  assert.match(out, /Next: run_tests .*look_at_page .*deliver/);
  assert.match(scaffoldApp({}), /folder is required/);
  assert.equal(SCAFFOLD_TOOL.function.name, "scaffold_app");
});

test("with a browser: every layout renders with 0 errors, 0 layout problems and 0 must-fix lint, desktop and phone", { skip: !haveBrowser }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "scaf-b-"));
  writeScaffold(path.join(d, "side"), HVAC);
  writeScaffold(path.join(d, "phone"), { name: "Pocket Leads", entity: "lead", fields: ["name", "phone:phone", "stage:new|contacted|won|lost", "value:money", "follow up:date"], layout: "phone", mood: "warm", theme: "dark", hue: "violet" });
  writeScaffold(path.join(d, "api"), { name: "Invoices", entity: "invoice", fields: ["client", "email:email", "status:draft|sent|paid", "due:date", "amount:money"], layout: "topbar", api: true, hue: "green" });
  for (const [t, device] of [["side", "desktop"], ["side", "phone"], ["phone", "phone"], ["api/public", "desktop"], ["api/public", "phone"]]) {
    const out = await lookAndDescribe({ target: path.join(d, t), device }, { vision: null, design: null });
    assert.match(out, /PAGE ERRORS \(0\)/, `${t} ${device}: ${out.slice(0, 600)}`);
    assert.match(out, /LAYOUT PROBLEMS \(0\)/, `${t} ${device}: ${out.slice(0, 900)}`);
    assert.match(out, /DESIGN LINT \(0 must-fix/, `${t} ${device}: ${out.slice(out.indexOf("DESIGN LINT"), out.indexOf("DESIGN LINT") + 500)}`);
    assert.match(out, /10 of 10/, "the sample rows rendered");
  }
  // the detail route and the dialog work too (steps)
  const out = await lookAndDescribe({ target: path.join(d, "side"), device: "desktop", steps: ["click + New work order", "wait 300"] }, { vision: null, design: null });
  assert.match(out, /PAGE ERRORS \(0\)/);
  assert.match(out, /LAYOUT PROBLEMS \(0\)/);
  assert.match(out, /DESIGN LINT \(0 must-fix/, out.slice(out.indexOf("DESIGN LINT"), out.indexOf("DESIGN LINT") + 500));
});
