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
import { KPI_RULES, SCAFFOLD_TOOL, defaultKpis, describeKpi, generateScaffold, lowPriority, parseField, parseKpi, pillMap, resolveKpis, resolveScaffold, sampleRows, scaffoldApp, statusField, writeScaffold } from "../lib/scaffold.js";
import { lookAtPage } from "../lib/page-eyes.js";
import { candidateBrowsers, lookAndDescribe } from "../lib/page-eyes.js";
import { lintSources } from "../lib/design-lint.js";

const haveBrowser = candidateBrowsers().length > 0;
const HVAC = { name: "HVAC Orders", entity: "work order", fields: ["customer", "address", "issue:text", "technician", "priority:low|normal|urgent", "status:open|scheduled|done", "scheduled:date", "price:money"], layout: "sidebar", hue: "blue" };
// a nested `node --test` must not think it is one of this runner's children (NODE_TEST_CONTEXT), or it prints nothing readable
const nodeTest = (cwd, files) => { const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; return execFileSync(process.execPath, ["--test", "--test-reporter=tap", ...files], { cwd, env, encoding: "utf8", timeout: 60_000 }); };

test("parseField: enums, typed fields, guessed types, bad input", () => {
  assert.deepEqual(parseField("status:open|scheduled|done"), { key: "status", label: "Status", type: "enum", options: ["open", "scheduled", "done"] });
  assert.deepEqual(parseField("follow up:date"), { key: "followUp", label: "Follow Up", type: "date", options: [] });
  assert.deepEqual(parseField("lastContact"), { key: "lastContact", label: "Last Contact", type: "text", options: [] }, "camelCase names split into words");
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
  // keys that would break generated JS or clash with the row id; duplicates; a zero-option enum; nine fields
  assert.equal(parseField("3rd value:money").key, "n3rdValue");
  // columns past the fourth hide under 1280px unless they are the status or the money (the table never scrolls sideways on a laptop)
  const lo = resolveScaffold({ fields: ["name", "company", "status:a|b", "last contact:date", "value:money", "email:email", "phone:phone"] });
  assert.deepEqual(lowPriority(lo.fields), [false, false, false, false, false, true, true]);
  assert.deepEqual(lo.lo, lowPriority(lo.fields));
  // whatever order the columns come in, five stay: the title, the status, the first date, the money and the next one
  assert.deepEqual(lowPriority(resolveScaffold({ fields: ["name", "company", "email:email", "phone:phone", "status:a|b", "last:date", "value:money", "notes:text"] }).fields), [false, false, true, true, false, false, false, true], "company is the next one; email, phone and notes hide; the date stays (01-01)");
  assert.deepEqual(lowPriority(resolveScaffold({ fields: ["name", "a", "b"] }).fields), [false, false, false]);
  const g = generateScaffold({ fields: ["name", "company", "status:a|b", "last contact:date", "value:money", "email:email", "phone:phone"] }).files;
  assert.match(g["index.html"], /<th class="lo" data-sort="email">Email<\/th><th class="lo" data-sort="phone">Phone<\/th>/);
  assert.match(g["app.js"], /"key":"email","label":"Email","type":"email","options":\[\],"lo":true/);
  assert.match(g["app.js"], /\(f\.lo \? " lo" : ""\)/);
  assert.equal(parseField("id").key, "idNumber");
  assert.deepEqual(parseField('sta"tus:a|b|'), { key: "status", label: "Status", type: "enum", options: ["a", "b"] });
  assert.equal(parseField("status:|").type, "text", "an enum with no options is plain text");
  assert.deepEqual(resolveScaffold({ fields: ["Last Contact", "lastContact", "name", "name"] }).fields.map((f) => f.key), ["lastContact", "name"]);
  assert.equal(resolveScaffold({ fields: ["status:a|b", "a", "b", "c", "d", "e", "f", "g"] }).fields.length, 8, "never more than 8 fields, title included");
  assert.equal(resolveScaffold({ name: "A*/b `x` \\u00zz" }).name, "Ab x u00zz");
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
  assert.match(side.files["index.html"], /<div class="nav"><a class="on" href="#\/">Work Orders<\/a><a href="#\/" id="navNew" class="wide-only">New work order<\/a><\/div>/, "only nav items that go somewhere");
  assert.doesNotMatch(side.files["index.html"], /href="#\/">(Schedule|Reports|Settings|More)</, "no placeholder nav items");
  assert.doesNotMatch(side.files["styles.css"], /#navNew/, "01-01: no stray #navNew rule; the nav link's wide-only class (design system) hides it on phones");
  assert.match(side.files["app.js"], /f\.type === "email" \? esc\(v\)\.replace\("@", "@<wbr>"\) : esc\(v\)/, "an email cell may break only after the @");
  assert.match(side.files["app.js"], /\(f\.type === "email" \? " email" : ""\)/, "email cells carry the class the design system gives room to");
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
  assert.match(nodeTest(path.join(d, "side"), ["app.test.js"]), /^# pass 7$/m);
  const p = writeScaffold(path.join(d, "phone"), { name: "Pocket Leads", entity: "lead", fields: ["name", "phone:phone", "stage:new|contacted|won|lost", "value:money", "follow up:date"], layout: "phone", mood: "warm", hue: "violet" });
  assert.equal(p.ok, true);
  assert.match(nodeTest(path.join(d, "phone"), ["app.test.js"]), /^# pass 7$/m);
  const a = writeScaffold(path.join(d, "api"), { name: "Invoices", entity: "invoice", fields: ["client", "email:email", "status:draft|sent|paid", "due:date", "amount:money", "notes:text"], layout: "topbar", api: true, hue: "green" });
  assert.equal(a.ok, true);
  assert.equal(a.appFolder, path.join(d, "api", "public"));
  assert.match(nodeTest(path.join(d, "api"), ["test/api.test.js", "public/app.test.js"]), /^# pass 8$/m);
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

test("kpis: rules parse by field key or label, bad ones are skipped with a reason, defaults stay generic, custom ones name the tiles and are tested", () => {
  const f = resolveScaffold(HVAC).fields;
  assert.deepEqual(parseKpi({ label: "Open orders", rule: "count where status=open" }, f), { key: "openOrders", label: "Open orders", kind: "where", field: "status", value: "open", fmt: "number" });
  assert.equal(parseKpi({ label: "x", rule: "Priority is Urgent" }, f).error, undefined, "a label name and ' is ' work too");
  assert.equal(parseKpi({ label: "x", rule: "priority = URGENT" }, f).value, "urgent", "option matched case-insensitively");
  assert.equal(parseKpi({ label: "Revenue", rule: "sum price" }, f).fmt, "money");
  assert.equal(parseKpi({ label: "Avg ticket", rule: "average price" }, f).kind, "average");
  assert.equal(parseKpi({ label: "This week", rule: "count this week scheduled" }, f).kind, "week");
  assert.equal(parseKpi({ label: "Today", rule: "scheduled today" }, f).kind, "today");
  assert.equal(parseKpi({ label: "Today", rule: "today" }, f).field, "scheduled", "a bare today/this week takes the date field");
  assert.match(parseKpi({ label: "Bad", rule: "median price" }, f).error, /not understood \(rules: count \| count where/);
  assert.match(parseKpi({ label: "Bad", rule: "count where status=lost" }, f).error, /"lost" is not one of status's options/);
  assert.match(parseKpi({ label: "Bad", rule: "sum customer" }, f).error, /customer is text, not money or a number/);
  assert.match(parseKpi({ label: "Bad", rule: "count this week price" }, f).error, /price is money, not a date/);
  assert.match(parseKpi({ label: "", rule: "count" }, f).error, /needs a label/);
  assert.equal(parseKpi({ label: "123 club", rule: "count" }, f).key, "n123Club", "a key never starts with a digit (it is a JS property and an html id)");
  assert.equal(parseKpi({ label: "It's <b>big</b> & \"bold\"", rule: "count" }, f).label, "Its big bold", "tags and quote characters are stripped");
  assert.equal(parseKpi({ label: "Eq", rule: "count where customer=a=b" }, f).value, "a=b");
  assert.equal(parseKpi({ label: "Tr", rule: "count where customer=İstanbul" }, f).value, "İstanbul", "a value whose lower-case form has another length");
  assert.equal(KPI_RULES.split("|").length, 6);
  assert.deepEqual(defaultKpis(f, "work orders").map(describeKpi), ["Work Orders (count)", "Open (count where status=open)", "This week (count this week scheduled)", "Price total (sum price)"]);
  const r = resolveKpis([{ label: "Open", rule: "count where status=open" }, { label: "Open", rule: "count where priority=urgent" }, { label: "Bad", rule: "median price" }], f, "work orders");
  assert.equal(r.custom, true);
  assert.deepEqual(r.kpis.map((k) => k.key), ["open", "open2"], "duplicate labels get unique keys");
  assert.equal(r.skipped.length, 1);
  assert.equal(resolveKpis(undefined, f, "work orders").custom, false);
  const kpis = [{ label: "Open orders", rule: "count where status=open" }, { label: "Urgent", rule: "count where priority=urgent" }, { label: "Scheduled this week", rule: "count this week scheduled" }, { label: "Booked revenue", rule: "sum price" }];
  const g = generateScaffold({ ...HVAC, kpis });
  assert.match(g.files["index.html"], /<div class="label">Open orders<\/div><div class="value" id="kpi_openOrders">0<\/div>/);
  assert.match(g.files["index.html"], /<div class="label">Booked revenue<\/div><div class="value" id="kpi_bookedRevenue">\$0<\/div>/);
  assert.doesNotMatch(g.files["index.html"], /Price total|class="label">Low</, "no generic tile labels (the Low filter button is fine)");
  assert.match(g.files["app.js"], /out\["openOrders"\] = items\.filter\(function \(it\) \{ return String\(it\["status"\]\) === "open"; \}\)\.length; \/\/ Open orders \(count where status=open\)/);
  assert.match(g.files["app.test.js"], /test\("kpis: open orders, urgent, scheduled this week, booked revenue; nextId/);
  assert.doesNotMatch(g.files["README.md"], /KPIs: Open orders/, "01-01: the README no longer lists fields or KPIs (it went stale when the model renamed them)");
  assert.match(g.files["README.md"], /defined once, in app\.js \(`FIELDS`, `KPIS`, `SAMPLE`\)/);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "scaf-k-"));
  const out = scaffoldApp({ ...HVAC, kpis: [...kpis, { label: "Avg ticket", rule: "average price" }], folder: path.join(d, "k") });
  assert.match(out, /KPIs: Open orders \(count where status=open\) · Urgent \(count where priority=urgent\) · Scheduled this week \(count this week scheduled\) · Booked revenue \(sum price\)\.\n- only the first 4 KPIs were read \(5 given\)/);
  assert.match(out, /ADAPT it to the request in app\.js \+ app\.test\.js/);
  assert.match(nodeTest(path.join(d, "k"), ["app.test.js"]), /^# pass 7$/m, "the generated KPI test passes for custom rules");
  const odd = scaffoldApp({ ...HVAC, name: "Odd */ one", fields: ["3rd name", 'sta"tus:open|done', "id", "2nd due:date", "a`mount:money"], kpis: [{ label: "123", rule: "count" }, { label: "constructor", rule: "sum amount" }, { label: "---", rule: "count where status=Open" }, { label: "Due", rule: "2nd due this week" }], folder: path.join(d, "odd") });
  assert.match(odd, /Entity: work order with fields n3rdName:text, status:enum\(open\|done\), idNumber:text, n2ndDue:date, amount:money\./);
  assert.match(odd, /KPIs: 123 \(count\) · constructor \(sum amount\) · --- \(count where status=open\) · Due \(count this week n2ndDue\)\./);
  assert.match(nodeTest(path.join(d, "odd"), ["app.test.js"]), /^# pass 7$/m, "odd labels still give valid JS and a passing test");
  const avg = scaffoldApp({ ...HVAC, kpis: [{ label: "Avg ticket", rule: "average price" }, { label: "Today", rule: "count today scheduled" }], folder: path.join(d, "avg") });
  assert.match(avg, /KPIs: Avg ticket \(average price\) · Today \(count today scheduled\)\./);
  assert.match(nodeTest(path.join(d, "avg"), ["app.test.js"]), /^# pass 7$/m, "average and today are tested too");
  const def = scaffoldApp({ ...HVAC, folder: path.join(d, "def") });
  assert.match(def, /KPIs \(GENERIC DEFAULTS, no kpis were given: rename them for the domain in app\.js KPIS\/kpis\(\) \+ index\.html before delivering\): Work Orders \(count\)/);
  assert.ok(SCAFFOLD_TOOL.function.parameters.properties.kpis, "the tool advertises kpis");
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

test("01-01 scaffold repairs: Actions header, meaningful status colours, a wired detail action slot, BUSINESS RULES marker, todayISO test", () => {
  const g = generateScaffold(HVAC);
  assert.match(g.files["index.html"], /<th class="actions">Actions<\/th>/);
  assert.match(g.files["index.html"], /<button class="btn primary" id="actionBtn" hidden>Action<\/button><button class="btn" id="editBtn">Edit<\/button>/);
  assert.match(g.files["app.js"], /function pillClass\(v\)\{ var m=\{"open":"info","scheduled":"warn","done":"ok"\}; return m\[v\] \|\| "plain"; \}/);
  assert.deepEqual(pillMap(["lead", "active", "churned", "vip", "beta"]), { lead: "warn", active: "ok", churned: "bad", vip: "info", beta: "accent" });
  assert.match(g.files["app.js"], /\n  var ACTION = null;\n/);
  assert.match(g.files["app.js"], /if \(ACTION && ab && \(!ACTION\.when \|\| ACTION\.when\(it\)\)\) \{ ab\.hidden = false; ab\.textContent = ACTION\.label; ab\.onclick = function \(\) \{ var patch = ACTION\.run\(it, todayISO\(\)\) \|\| \{\}; var next = Object\.assign\(\{\}, it, patch\); store\.upsert\(next\)/);
  assert.match(g.files["app.js"], /\n  \/\/ BUSINESS RULES \(adapt here\)/);
  assert.match(g.files["app.js"], /var pure = \{ FIELDS: FIELDS, KPIS: KPIS, SAMPLE: SAMPLE, ACTION: ACTION, todayISO: todayISO,/);
  assert.match(g.files["app.test.js"], /test\("todayISO gives a YYYY-MM-DD day; ACTION is either null or \{ label, run, when\? \}"/);
});

test("01-01 edit map: SCAFFOLD WRITTEN carries every adapt place with its line number and exact line, and says the files need not be read", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "scaf-map-"));
  const out = scaffoldApp({ ...HVAC, folder: path.join(d, "m") });
  const app = fs.readFileSync(path.join(d, "m", "app.js"), "utf8").split("\n");
  assert.match(out, /\nEDIT MAP — you do NOT need to read app\.js, index\.html or app\.test\.js: everything to adapt is here/);
  const m = /- app\.js L(\d+): var FIELDS = /.exec(out); assert.ok(m, "FIELDS line"); assert.match(app[Number(m[1]) - 1], /^  var FIELDS = /);
  const k = /and L(\d+): function kpis\(items, now\) \{/.exec(out); assert.ok(k); assert.match(app[Number(k[1]) - 1], /^  function kpis\(items, now\)/);
  const a = /- app\.js L(\d+): var ACTION = null; → the detail view's action/.exec(out); assert.ok(a); assert.equal(app[Number(a[1]) - 1], "  var ACTION = null;");
  const r = /- app\.js L(\d+): \/\/ BUSINESS RULES/.exec(out); assert.ok(r); assert.match(app[Number(r[1]) - 1], /^  \/\/ BUSINESS RULES/);
  const t = /- app\.test\.js ends at L(\d+): append test/.exec(out); assert.equal(Number(t[1]), fs.readFileSync(path.join(d, "m", "app.test.js"), "utf8").split("\n").length);
  assert.match(out, /index\.html: copy in the domain's words — L\d+: .*<h1>Work Orders<\/h1>/);
  assert.match(out, /a button without a handler fails the Inspector/);
  assert.ok(out.indexOf("EDIT MAP") < out.indexOf("\nNext: run_tests"), "the map comes before the Next line");
});

const GROOM = { name: "Paws", entity: "appointment", fields: ["dog name", "owner", "service:bath|puppy-cut", "groomer", "when:date", "status:scheduled|done|cancelled", "price:money", "phone:phone"] };

test("01-01 starter faults: the status (not the first list field) and the date never hide; open and done differ; appointments have a time", () => {
  const c = resolveScaffold(GROOM);
  assert.equal(statusField(c.fields).key, "status");
  const shown = c.fields.filter((_, i) => !c.lo[i]).map((f) => f.key);
  for (const k of ["dogName", "when", "status", "price"]) assert.ok(shown.includes(k), `${k} stays on a laptop`);
  assert.equal(shown.length, 5);
  assert.equal(c.fields.find((f) => f.key === "when").type, "datetime", "a plain date on an appointment gets a time");
  assert.equal(resolveScaffold({ ...GROOM, entity: "job" }).fields.find((f) => f.key === "when").type, "date", "other apps keep a plain date");
  assert.equal(resolveScaffold({ entity: "booking", fields: ["name", "birth date:date"] }).fields[1].type, "date");
  assert.equal(parseField("starts:datetime").type, "datetime");
  assert.deepEqual(pillMap(["open", "scheduled", "done"]), { open: "info", scheduled: "warn", done: "ok" });
  assert.deepEqual(pillMap(["active", "completed", "cancelled"]), { active: "info", completed: "ok", cancelled: "bad" });
  const g = generateScaffold({ ...GROOM, kpis: [{ label: "Today", rule: "count today when" }, { label: "This week", rule: "count this week when" }] });
  assert.match(g.files["index.html"], /name="when" type="datetime-local"/);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "scaf-g-"));
  for (const [f, t] of Object.entries(g.files)) fs.writeFileSync(path.join(d, f), t);
  assert.match(nodeTest(d, ["app.test.js"]), /^# pass 7$/m, "the generated tests pass with times in the dates");
});

test("01-01 starter faults, clicked through in a real browser: Undo only after a delete and only for that row; the action button only when it applies", async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "scaf-b-"));
  const r = writeScaffold(d, GROOM); assert.ok(r.ok);
  const js = path.join(d, "app.js");
  fs.writeFileSync(js, fs.readFileSync(js, "utf8").replace("var ACTION = null;", 'var ACTION = { label: "Mark done", when: function (it) { return it.status === "scheduled"; }, run: function () { return { status: "done" }; } };'));
  const probe = `<script>
window.addEventListener("load", async function () {
  var $ = function (s) { return document.querySelector(s); }, wait = function (n) { return new Promise(function (r) { setTimeout(r, n); }); };
  function ok(v, why) { if (!v) console.error("PROBE: " + why); }
  function shown(s) { return getComputedStyle($(s)).display !== "none"; }
  var items = function () { return JSON.parse(localStorage.getItem("paws:items:v1") || "[]"); };
  await wait(60);
  ["dogName", "when", "status"].forEach(function (k) { ok(shown('th[data-sort="' + k + '"]'), k + " column hidden"); });
  ok(/\\d:\\d\\d [AP]M/.test($("#rows").textContent), "no time of day in the list");
  location.hash = "#/1"; await wait(60);
  ok(!shown("#actionBtn"), "action offered on a cancelled row"); // sample row 1 is cancelled
  $("#deleteBtn").click(); await wait(60);
  ok(shown("#toastUndo"), "no Undo after a delete");
  $("#toastUndo").click(); await wait(60);
  ok(items().some(function (x) { return x.id === 1; }), "Undo did not bring the row back");
  location.hash = "#/1"; await wait(60); $("#deleteBtn").click(); await wait(60);
  var open = items().find(function (x) { return x.status === "scheduled"; });
  location.hash = "#/" + open.id; await wait(60); ok(shown("#actionBtn"), "action missing on a row it applies to"); $("#actionBtn").click(); await wait(60);
  ok(shown("#toast"), "no message after the action");
  ok(!shown("#toastUndo"), "Undo offered after the action");
  ok(!shown("#actionBtn"), "Mark done still offered on a done row");
  $("#toastUndo").click(); await wait(60);
  ok(!items().some(function (x) { return x.id === 1; }), "an old delete came back");
  document.title = "PROBE-FINISHED"; console.error("PROBE-FINISHED");
});
</script></body>`;
  const html = path.join(d, "index.html");
  fs.writeFileSync(html, fs.readFileSync(html, "utf8").replace("</body>", () => probe));
  const look = await lookAtPage({ target: d, steps: [{ wait: 1500 }] });
  if (look.status === "could_not_run") return t.skip(look.reason);
  const errors = JSON.stringify(look.errors ?? look);
  assert.match(errors, /PROBE-FINISHED/, "the probe ran to its end");
  assert.doesNotMatch(errors, /PROBE: /);
});
