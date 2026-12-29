/**
 * Fine-tuning data collection (lib/design-training.js): every delivery appends one labelled JSON line with the
 * request, choices, concepts, grades, lint facts and the app's files (capped, no secrets); off with DESIGN_TRAINING=0.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildRecord, collectFiles, recordTrainingExample, trainingFile, trainingStats } from "../lib/design-training.js";
import { writeDesignSystem } from "../lib/design-system.js";

const VERIFIED = "tests passed · page looked at, no problems · design B vs Business application (CRM) · 3 concepts tried (a B, b C, c B) · Inspector B";

test("collectFiles: the app's own pages, styles, scripts and tests, capped, never .env or design/", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "tr-"));
  fs.writeFileSync(path.join(d, "index.html"), "<html></html>");
  fs.writeFileSync(path.join(d, "app.js"), "x".repeat(50_000));
  fs.writeFileSync(path.join(d, ".env"), "SECRET=1");
  fs.writeFileSync(path.join(d, "notes.txt"), "no");
  fs.mkdirSync(path.join(d, "design")); fs.writeFileSync(path.join(d, "design", "tokens.css"), ":root{}");
  fs.mkdirSync(path.join(d, "test")); fs.writeFileSync(path.join(d, "test", "api.test.js"), "t");
  const f = collectFiles(d);
  assert.deepEqual(Object.keys(f).sort(), ["app.js", "index.html", "test/api.test.js"]);
  assert.match(f["app.js"], /truncated \(50000 chars\)/);
  assert.ok(f["app.js"].length < 40_200);
});

test("buildRecord + recordTrainingExample: a labelled line per delivery; accepted follows the grades; stats; off", () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "tr-data-"));
  const env = { CONTROL_CENTER_DATA_DIR: data };
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "tr-proj-"));
  writeDesignSystem(d, { name: "Groom", category: "business-app", mood: "warm", hue: "teal" });
  writeDesignSystem(path.join(d, "concepts", "a"), { name: "Groom", mood: "warm", hue: "teal", category: "business-app" });
  fs.writeFileSync(path.join(d, "concepts", "a", "index.html"), "<html>concept a</html>");
  fs.writeFileSync(path.join(d, "index.html"), '<link rel="stylesheet" href="design/tokens.css"><link rel="stylesheet" href="design/components.css"><div class="topbar"></div><table class="tbl"></table>');
  fs.writeFileSync(path.join(d, "styles.css"), ".x{color:#123}");
  const rec = buildRecord({ folder: d, title: "Groom Book", userText: "Build me an appointments app for my dog grooming salon", verified: VERIFIED, who: "morty", now: new Date("2026-12-29T15:00:00Z") });
  assert.equal(rec.at, "2026-12-29T15:00:00.000Z");
  assert.deepEqual(rec.label, { design: "B", reference: "Business application (CRM)", inspector: "B", tests: true, accepted: true });
  assert.deepEqual(rec.system, { category: "business-app", mood: "warm", theme: "light", density: "comfortable", hue: 175 });
  assert.equal(rec.winner, "a");
  assert.equal(rec.concepts.length, 3);
  assert.equal(rec.concepts[0].html, "<html>concept a</html>");
  assert.equal(rec.concepts[1].choices, null);
  assert.equal(rec.shape, "top bar + page (.topbar/.page), table that becomes cards on phones (.tbl)");
  assert.deepEqual(rec.lint.rawColours, [{ file: "styles.css", n: 1 }]);
  assert.deepEqual(Object.keys(rec.files).sort(), ["index.html", "styles.css"]);
  const r1 = recordTrainingExample({ folder: d, title: "Groom Book", userText: "x", verified: VERIFIED }, { env });
  assert.equal(r1.saved, true);
  assert.equal(r1.accepted, true);
  assert.equal(r1.file, trainingFile(env));
  const r2 = recordTrainingExample({ folder: d, title: "Groom Book", userText: "x", verified: VERIFIED.replace("Inspector B", "Inspector C") }, { env });
  assert.equal(r2.accepted, false, "an Inspector C is a negative example");
  const r3 = recordTrainingExample({ folder: d, title: "Groom Book", userText: "x", verified: "design D vs Business application (CRM)" }, { env });
  assert.equal(r3.accepted, false);
  assert.deepEqual(trainingStats(env), { total: 3, accepted: 1 });
  const lines = fs.readFileSync(trainingFile(env), "utf8").trim().split("\n");
  assert.equal(lines.length, 3);
  for (const l of lines) assert.doesNotThrow(() => JSON.parse(l));
  assert.deepEqual(recordTrainingExample({ folder: d, verified: VERIFIED }, { env: { ...env, DESIGN_TRAINING: "0" } }), { saved: false, why: "off" });
  assert.deepEqual(recordTrainingExample({ verified: VERIFIED }, { env }), { saved: false, why: "no folder" });
  assert.deepEqual(trainingStats({ CONTROL_CENTER_DATA_DIR: path.join(data, "nope") }), { total: 0, accepted: 0 });
});
