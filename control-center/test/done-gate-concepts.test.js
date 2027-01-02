/**
 * The concepts stage (lib/done-gate.js, 2026-12-29): a NEW page app owes three looked-at concepts under
 * <project>/concepts/ before it counts as done or can be delivered; concept files are not builds of their own; the
 * grades show in the evidence, the delivery line and the closing note; an existing app, an Android app and
 * CHAT_CONCEPTS=0 owe nothing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDoneGate } from "../lib/done-gate.js";
import { REFERENCES, formatDesignCheck } from "../lib/design-compare.js";

const env = { CHAT_DONE_INSPECTOR: "0" };
const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), "concepts-"));
const cleanLook = "LOOK OK (desktop 1100x800).\nPAGE ERRORS (0): none\nLAYOUT PROBLEMS (0): none found";
const graded = (g) => `${cleanLook}\n${formatDesignCheck({ id: "business-app", ...REFERENCES["business-app"] }, { grade: g, matches: [], gaps: [] })}`;
const write = (g, p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, "<html></html>"); g.note("write_file", { path: p }, "ok"); };

test("a new page app owes three concepts: nudge names the folder, delivery is refused, then two looked-at concepts are still short, three clear it", async () => {
  const d = fresh();
  const g = createDoneGate({ env });
  write(g, path.join(d, "index.html"));
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: d }, graded("B"));
  const n = await g.nextStep("build me a crm");
  assert.match(n.message, /this is a new app, so the concepts stage is owed/);
  assert.match(n.message, new RegExp(`${d}/concepts/a/index.html`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  const r0 = await g.deliveryCheck(d, "build me a crm");
  assert.equal(r0.ok, false);
  assert.match(r0.text, /concepts stage is owed/);
  // two concepts written and looked at: still owed, and the concept files are not builds of their own
  write(g, path.join(d, "concepts", "a", "index.html"));
  write(g, path.join(d, "concepts", "b", "index.html"));
  g.note("look_at_page", { target: path.join(d, "concepts", "a") }, graded("C"));
  g.note("look_at_page", { target: path.join(d, "concepts", "b", "index.html") }, graded("B"));
  assert.equal(g.evidenceLines().length, 1, "concept folders are not separate projects");
  assert.match(g.evidenceLines()[0], /new app, concepts: a C, b B/);
  const r1 = await g.deliveryCheck(d, "build me a crm");
  assert.equal(r1.ok, false);
  assert.match(r1.text, /so far: a C, b B/);
  // the third
  write(g, path.join(d, "concepts", "c", "index.html"));
  g.note("look_at_page", { target: path.join(d, "concepts", "c") }, graded("A"));
  const r2 = await g.deliveryCheck(d, "build me a crm");
  assert.equal(r2.ok, true, r2.text);
  assert.match(r2.verified, /3 concepts tried \(a C, b B, c A\)/);
  assert.match(g.closingNote(), /3 concepts tried \(a C, b B, c A\)/);
  assert.equal(await g.nextStep("build me a crm"), null);
});

test("a concept written but not looked at does not count; the nudge says which", async () => {
  const d = fresh();
  const g = createDoneGate({ env });
  write(g, path.join(d, "index.html"));
  write(g, path.join(d, "concepts", "a", "index.html"));
  g.note("look_at_page", { target: d }, graded("B"));
  const n = await g.nextStep("make a dashboard");
  assert.match(n.message, /so far: a not looked at/);
});

test("an existing app owes no concepts; neither does an Android app; CHAT_CONCEPTS=0 turns the rule off", async () => {
  const d = fresh();
  fs.writeFileSync(path.join(d, "index.html"), "<html>old</html>");
  fs.writeFileSync(path.join(d, "app.js"), "// old");
  const g = createDoneGate({ env });
  write(g, path.join(d, "index.html"));
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: d }, graded("B"));
  assert.equal(await g.nextStep("change the title"), null);
  assert.equal((await g.deliveryCheck(d, "change the title")).ok, true);
  assert.doesNotMatch(g.evidenceLines()[0], /new app/);

  const a = fresh();
  const ga = createDoneGate({ env });
  fs.writeFileSync(path.join(a, "settings.gradle"), "");
  ga.note("write_file", { path: path.join(a, "app/src/main/java/A.kt") }, "ok");
  ga.note("build_android", { folder: a }, "ANDROID BUILD OK");
  ga.note("run_android", { folder: a }, "PHONE RUN OK");
  assert.equal(await ga.nextStep("make the app"), null);

  const o = fresh();
  const go = createDoneGate({ env: { ...env, CHAT_CONCEPTS: "0" } });
  write(go, path.join(o, "index.html"));
  go.note("look_at_page", { target: o }, graded("B"));
  assert.equal(await go.nextStep("build me a crm"), null);
});

test("the design system: make_design_system counts as a write of the project (a regenerated system needs a new look); the preview look grades but is not the app's look; a concept's preview does not mark the concept as looked at", async () => {
  const { makeDesignSystem } = await import("../lib/design-system.js");
  const d = fresh();
  const g = createDoneGate({ env: { ...env, CHAT_CONCEPTS: "0" } });
  const out = makeDesignSystem({ folder: d, name: "Z" });
  g.note("make_design_system", { folder: d, name: "Z" }, out);
  assert.equal(g.evidenceLines().length, 1, "the system's folder is the project, not a project of its own");
  g.note("look_at_page", { target: path.join(d, "design", "preview.html") }, graded("B"));
  write(g, path.join(d, "index.html"));
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  const n0 = await g.nextStep("build me a crm");
  assert.match(n0.message, /look/i, "the preview look does not stand in for looking at the app");
  g.note("look_at_page", { target: d }, graded("B"));
  assert.equal((await g.deliveryCheck(d, "build me a crm")).ok, true);
  // regenerate the system after the look: the app must be looked at again
  g.note("make_design_system", { folder: d, name: "Z", mood: "bold" }, makeDesignSystem({ folder: d, name: "Z", mood: "bold" }));
  assert.equal((await g.deliveryCheck(d, "build me a crm")).ok, false);
  // a D on the preview blocks like a D on the app
  g.note("look_at_page", { target: d }, graded("B"));
  g.note("look_at_page", { target: path.join(d, "design", "preview.html") }, graded("D"));
  assert.match((await g.deliveryCheck(d, "build me a crm")).text, /graded the last look .* D/);
  // concepts: the concept's own preview does not count as looking at the concept
  const g2 = createDoneGate({ env });
  write(g2, path.join(d, "app", "index.html"));
  const p = path.join(d, "app");
  write(g2, path.join(p, "concepts", "a", "index.html"));
  g2.note("make_design_system", { folder: path.join(p, "concepts", "a"), name: "Z" }, makeDesignSystem({ folder: path.join(p, "concepts", "a"), name: "Z" }));
  g2.note("look_at_page", { target: path.join(p, "concepts", "a", "design", "preview.html") }, graded("A"));
  assert.match(g2.evidenceLines()[0], /concepts: a not looked at/);
});

test("an app in a subfolder (<project>/app) counts the concepts made next to it (<project>/concepts); two are still short; another project's do not count", async () => {
  const d = fresh(), app = path.join(d, "app");
  const g = createDoneGate({ env });
  const concept = (n) => { write(g, path.join(d, "concepts", n, "index.html")); g.note("look_at_page", { target: path.join(d, "concepts", n) }, graded("B")); };
  concept("a"); concept("b");
  write(g, path.join(app, "index.html"));
  g.note("run_tests", { folder: app }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: app }, graded("A"));
  assert.match((await g.deliveryCheck(app, "build me a crm")).text, /so far: a B, b B/);
  concept("c");
  const r = await g.deliveryCheck(app, "build me a crm");
  assert.equal(r.ok, true, r.text);
  assert.match(r.verified, /3 concepts tried \(a B, b B, c B\)/);
  const other = path.join(fresh(), "app");
  write(g, path.join(other, "index.html"));
  g.note("run_tests", { folder: other }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: other }, graded("A"));
  assert.match((await g.deliveryCheck(other, "build me a crm")).text, /concepts stage is owed/);
});
