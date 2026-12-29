/**
 * The design knowledge base (lib/design-kb.js): the notes parse into entries with tags and kinds; BM25 retrieval puts
 * the right entry first for the usual requests; the build block is bounded and switched off by DESIGN_KB=0; pattern
 * hints map a DESIGN CHECK gap to its pattern; the design_lookup tool answers, filters by kind and says when nothing
 * matches; the build-skills block carries the retrieved knowledge; the DESIGN CHECK block carries the hints.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BLOCK_MAX_CHARS, DESIGN_LOOKUP_TOOL, KB_DIR, designKbBlock, designLookup, loadEntries, parseEntries, patternHints, searchDesignKb } from "../lib/design-kb.js";
import { buildSkillsBlock } from "../lib/build-skills.js";
import { REFERENCES, formatDesignCheck } from "../lib/design-compare.js";

test("the knowledge base parses: every entry has a title, tags and a body; patterns carry code", () => {
  const es = loadEntries();
  assert.ok(es.length >= 80, `entries: ${es.length}`);
  for (const e of es) {
    assert.ok(e.title && e.tags.length && e.body.length > 80, e.id);
    if (e.kind === "pattern") assert.match(e.body, /```/, `${e.id} has a snippet`);
  }
  assert.ok(es.filter((e) => e.kind === "pattern").length >= 25);
  assert.equal(new Set(es.map((e) => e.id)).size, es.length, "ids are unique");
});

test("parseEntries: sections, tags line, kind by file name or tag", () => {
  const es = parseEntries("# Title\n\n## One\ntags: a, b\nBody one.\n\n## Two\nBody two without tags.", "patterns-x.md");
  assert.equal(es.length, 2);
  assert.deepEqual(es[0].tags, ["a", "b"]);
  assert.equal(es[0].body, "Body one.");
  assert.equal(es[1].kind, "pattern");
  assert.equal(parseEntries("## P\ntags: pattern\nx", "notes.md")[0].kind, "pattern");
  assert.equal(parseEntries("## P\ntags: q\nx", "notes.md")[0].kind, "principle");
});

test("retrieval: the usual requests find the right entry first", () => {
  const first = (q, opts) => searchDesignKb(q, { limit: 1, ...opts })[0]?.entry.title || "";
  assert.match(first("build me a sales dashboard with revenue metrics"), /Dashboards answer a question/);
  assert.match(first("data table on a phone"), /Data table .* cards/);
  assert.match(first("form validation errors"), /Validation/);
  assert.match(first("empty state"), /Empty state/);
  assert.match(first("dark mode colours"), /Dark mode/);
  assert.match(first("bottom tab bar", { kind: "pattern" }), /Bottom tab bar/);
  assert.match(first("a page to watch my agents and jobs on the gpu"), /Live and monitoring|Log \/ live feed|Progress bar/);
  assert.match(first("how should I structure the database and api"), /API design|Database schema|Module boundaries/);
  assert.deepEqual(searchDesignKb("zzqx qqq"), []);
  assert.deepEqual(searchDesignKb(""), []);
});

test("designKbBlock: bounded, relevant, off with DESIGN_KB=0, empty for nonsense", () => {
  const b = designKbBlock("build me a sales dashboard with revenue metrics");
  assert.match(b, /^DESIGN KNOWLEDGE \(retrieved/);
  assert.match(b, /KPI tile/);
  assert.ok(b.length <= BLOCK_MAX_CHARS + 200, `block ${b.length}`);
  assert.equal(designKbBlock("build me a dashboard", { env: { DESIGN_KB: "0" } }), "");
  assert.equal(designKbBlock("zzqx"), "");
  const small = designKbBlock("build me a sales dashboard", { maxChars: 900 });
  assert.ok(small.length < 1300 && small.includes("###"), "a small budget still carries one trimmed entry");
});

test("patternHints: one hint per gap, no repeats, nothing for nonsense", () => {
  const h = patternHints(["KPI tiles are different heights", "Status column uses color alone", "qqq zzz"]);
  assert.equal(h.length, 2);
  assert.match(h[0], /KPI tile.*design_lookup/);
  assert.match(h[1], /Status pill/);
  assert.deepEqual(patternHints([], {}), []);
  assert.deepEqual(patternHints(["KPI tiles"], { env: { DESIGN_KB: "0" } }), []);
});

test("design_lookup tool: answers with entries, filters by kind, explains a miss, validates input", () => {
  assert.equal(DESIGN_LOOKUP_TOOL.function.name, "design_lookup");
  const out = designLookup({ query: "bottom tab bar", kind: "pattern" });
  assert.match(out, /^DESIGN LOOKUP for "bottom tab bar" \(\d of \d+ entries\)/);
  assert.match(out, /Bottom tab bar \(phone\) \(pattern/);
  assert.match(out, /env\(safe-area-inset-bottom\)/, "the snippet is included");
  assert.doesNotMatch(designLookup({ query: "navigation", kind: "pattern" }), /\(principle/);
  assert.match(designLookup({ query: "zzqx" }), /nothing in the knowledge base matches/);
  assert.match(designLookup({}), /query is required/);
});

test("the build-skills block carries the retrieved knowledge; the DESIGN CHECK block carries pattern hints", () => {
  const b = buildSkillsBlock("build me a sales dashboard with revenue charts");
  assert.match(b, /BUILD SKILLS/);
  assert.match(b, /DESIGN KNOWLEDGE \(retrieved/);
  assert.match(b, /Dashboards answer a question/);
  assert.doesNotMatch(buildSkillsBlock("build me a sales dashboard", { env: { DESIGN_KB: "0" } }), /DESIGN KNOWLEDGE/);
  const d = formatDesignCheck({ id: "saas-dashboard", ...REFERENCES["saas-dashboard"] }, { grade: "C", matches: [], gaps: ["KPI tiles are different heights"] });
  assert.match(d, /Patterns that address them \(design knowledge base\): KPI tiles? — design_lookup "KPI tiles?"/);
});

test("a new note counts without a restart (the index follows the files)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kb-"));
  fs.writeFileSync(path.join(dir, "a.md"), "## Purple widgets\ntags: purple\nPurple widgets are rare and must glow.");
  assert.equal(searchDesignKb("purple widgets", { dir })[0].entry.title, "Purple widgets");
  fs.writeFileSync(path.join(dir, "b.md"), "## Green widgets\ntags: green\nGreen widgets hum quietly at night.");
  const t = Date.now() + 1500; fs.utimesSync(path.join(dir, "b.md"), new Date(t), new Date(t));
  assert.equal(searchDesignKb("green widgets", { dir })[0].entry.title, "Green widgets");
  assert.ok(fs.existsSync(KB_DIR));
});
