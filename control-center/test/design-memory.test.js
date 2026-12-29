/**
 * Design memory (lib/design-memory.js): the verified line is parsed, the winning concept found by its design system,
 * an A/B delivery becomes a learned entry under the data dir that the design knowledge base retrieves, a re-delivery
 * of the same folder replaces its entry, C/D deliveries and Android are not remembered, DESIGN_MEMORY=0 is off.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildEntry, learnedCount, learnedFile, memoryTags, pageShape, parseVerified, readSystemChoices, recordDesignMemory, winningConcept } from "../lib/design-memory.js";
import { writeDesignSystem } from "../lib/design-system.js";
import { designKbBlock, designLookup, kbDirs, searchDesignKb } from "../lib/design-kb.js";

const VERIFIED = "tests passed · page looked at, no problems · design B vs Business application (CRM) · 3 concepts tried (a B, b C, c B) · Inspector A";

test("parseVerified reads grade, reference, concepts, Inspector and tests", () => {
  assert.deepEqual(parseVerified(VERIFIED), { grade: "B", ref: "Business application (CRM)", inspector: "A", tests: true, concepts: [{ name: "a", grade: "B" }, { name: "b", grade: "C" }, { name: "c", grade: "B" }] });
  assert.deepEqual(parseVerified("the delivery gate is off"), { grade: "", ref: "", inspector: "", tests: false, concepts: [] });
});

test("readSystemChoices, winningConcept (by matching system, else best grade) and pageShape", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "dm-"));
  writeDesignSystem(d, { name: "X", category: "business-app", mood: "warm", theme: "light", density: "airy", hue: "teal" });
  writeDesignSystem(path.join(d, "concepts", "a"), { name: "X", mood: "calm", hue: "blue" });
  writeDesignSystem(path.join(d, "concepts", "b"), { name: "X", category: "business-app", mood: "warm", theme: "light", density: "airy", hue: "teal" });
  assert.deepEqual(readSystemChoices(d), { category: "business-app", mood: "warm", theme: "light", density: "airy", hue: 175 });
  assert.equal(readSystemChoices(path.join(d, "nowhere")), null);
  const concepts = [{ name: "a", grade: "A" }, { name: "b", grade: "B" }];
  assert.equal(winningConcept(d, concepts, readSystemChoices(d)), "b", "the app's system matches b even though a graded higher");
  assert.equal(winningConcept(d, [{ name: "c", grade: "C" }, { name: "a", grade: "A" }], null), "a", "no match: best grade");
  fs.writeFileSync(path.join(d, "index.html"), '<div class="shell"><div class="kpis"></div><div class="toolbar"></div><table class="tbl"></table><dialog class="dlg"></dialog><div class="empty"></div></div>');
  assert.equal(pageShape(d), "sidebar shell (.shell), KPI tiles, table that becomes cards on phones (.tbl), search + filter toolbar, dialog form, empty state");
  assert.ok(memoryTags("Build me a web app to track work orders for my HVAC repair shop", "HVAC Orders", readSystemChoices(d)).includes("hvac"));
});

test("recordDesignMemory: A/B web deliveries are remembered under the data dir, retrievable by the knowledge base; re-delivery replaces; C, Android and off are skipped", () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "dm-data-"));
  const env = { CONTROL_CENTER_DATA_DIR: data };
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "dm-proj-"));
  writeDesignSystem(d, { name: "Clean CRM", category: "business-app", mood: "calm", theme: "light", hue: "blue" });
  writeDesignSystem(path.join(d, "concepts", "c"), { name: "Clean CRM", category: "business-app", mood: "calm", theme: "light", hue: "blue" });
  fs.writeFileSync(path.join(d, "index.html"), '<div class="shell"><table class="tbl"></table></div>');
  const req = "Build me a web app to manage my customers for my small cleaning business, with a customer list and a detail view";
  const r = recordDesignMemory({ folder: d, title: "Clean CRM", userText: req, verified: VERIFIED, kind: "web" }, { env, now: () => new Date("2026-12-29T12:00:00Z") });
  assert.equal(r.saved, true, JSON.stringify(r));
  assert.equal(r.won, "c");
  assert.equal(learnedFile(env), path.join(data, "design-memory", "learned.md"));
  const text = fs.readFileSync(learnedFile(env), "utf8");
  assert.match(text, /^## Learned: Clean CRM — design B vs Business application \(CRM\) \(2026-12-29\)$/m);
  assert.match(text, /^tags: learned, delivery, .*cleaning.*business-app, calm, light, comfortable$/m);
  assert.match(text, /Design system that worked: business-app · calm · light · comfortable · hue 215/);
  assert.match(text, /Concepts tried: a B, b C, c B → built from c\./);
  assert.match(text, /Screen shape: sidebar shell \(\.shell\), table that becomes cards on phones \(\.tbl\)\./);
  assert.match(text, /Grades: design B, Inspector A, tests passed\./);
  assert.equal(learnedCount(env), 1);
  // the knowledge base sees it (its own dirs: the shipped KB plus this data dir's memory folder)
  const dirs = kbDirs(env);
  assert.equal(dirs[1], path.join(data, "design-memory"));
  const hits = searchDesignKb("cleaning business customers app", { dir: dirs, limit: 3 });
  assert.ok(hits.some((h) => h.entry.kind === "learned" && /Clean CRM/.test(h.entry.title)), hits.map((h) => h.entry.title).join(" | "));
  assert.match(designKbBlock("a customer app for my cleaning business", { dir: dirs, env }), /Learned: Clean CRM/);
  assert.match(designLookup({ query: "cleaning business", kind: "learned" }, { dir: dirs }), /Clean CRM/);
  // deliver the same folder again (a new version): one entry, not two
  const again = recordDesignMemory({ folder: d, title: "Clean CRM v2", userText: req, verified: VERIFIED.replace("design B", "design A") }, { env });
  assert.equal(again.saved, true);
  assert.equal(learnedCount(env), 1);
  assert.match(fs.readFileSync(learnedFile(env), "utf8"), /Clean CRM v2 — design A/);
  // not remembered
  assert.deepEqual(recordDesignMemory({ folder: d, title: "x", userText: req, verified: VERIFIED.replace("design B", "design C") }, { env }), { saved: false, why: "design C" });
  assert.deepEqual(recordDesignMemory({ folder: d, title: "x", userText: req, verified: "the delivery gate is off" }, { env }), { saved: false, why: "no design grade" });
  assert.deepEqual(recordDesignMemory({ folder: d, title: "x", userText: req, verified: VERIFIED, kind: "android" }, { env }), { saved: false, why: "kind android" });
  assert.deepEqual(recordDesignMemory({ folder: d, title: "x", userText: req, verified: VERIFIED }, { env: { ...env, DESIGN_MEMORY: "0" } }), { saved: false, why: "off" });
  assert.equal(learnedCount(env), 1);
  // delivered from a follow-up message: the plan's request is used, the concepts come from disk
  fs.mkdirSync(path.join(data, "plans"), { recursive: true });
  fs.writeFileSync(path.join(data, "plans", "pl_test1.json"), JSON.stringify({ id: "pl_test1", title: "Clean CRM", request: "Web app to manage customers for a cleaning business", folder: d, created: "2026-12-29T10:00:00.000Z" }));
  fs.writeFileSync(path.join(data, "plans", "pl_test0.json"), JSON.stringify({ id: "pl_test0", title: "Older", request: "an older plan for the same folder", folder: d, created: "2026-12-28T10:00:00.000Z" }));
  fs.mkdirSync(path.join(d, "concepts", "a"), { recursive: true }); fs.writeFileSync(path.join(d, "concepts", "a", "index.html"), "<html></html>");
  fs.writeFileSync(path.join(d, "concepts", "c", "index.html"), "<html></html>");
  const fu = recordDesignMemory({ folder: d, title: "Clean CRM v3", userText: "keep going: fix the bug then deliver", verified: "tests passed · design B vs Business application (CRM) · Inspector B" }, { env });
  assert.equal(fu.saved, true);
  const t2 = fs.readFileSync(learnedFile(env), "utf8");
  assert.match(t2, /Request: "Clean CRM: Web app to manage customers for a cleaning business"/, "the newest plan's request, not the follow-up");
  assert.doesNotMatch(t2, /keep going/);
  assert.match(t2, /Concepts tried: a, c → built from c\./, "concepts from disk; the winner by its matching design system");
  assert.equal(learnedCount(env), 1);
  // a folder that cannot be read still gives an entry (nothing to say about its system), never a throw
  const e = buildEntry({ folder: path.join(d, "missing"), title: "Ghost", userText: "x", verified: VERIFIED });
  assert.match(e.text, /^## Learned: Ghost — design B/);
  assert.equal(e.choices, null);
});
