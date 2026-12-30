/**
 * The design system generator (lib/design-system.js): choices resolve with sensible defaults per category; every text
 * pair the system uses passes 4.5:1 for all moods, hues and themes; the output is deterministic; hue accepts names,
 * numbers and hex; the files are written under <folder>/design/ and the tool answers with the choices, the contrast
 * count and what to do next; the preview links the two CSS files and uses the component classes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MAKE_DESIGN_SYSTEM_TOOL, MOODS, contrast, contrastReport, generateDesignSystem, makeDesignSystem, parseHue, resolveChoices, writeDesignSystem } from "../lib/design-system.js";

test("resolveChoices: defaults follow the category; bad values fall back", () => {
  assert.deepEqual(resolveChoices({ name: "X", category: "ai-command-center" }), { name: "X", category: "ai-command-center", mood: "technical", theme: "dark", density: "comfortable", hue: 215, font: "system" });
  assert.equal(resolveChoices({ category: "mobile-app" }).density, "airy");
  assert.equal(resolveChoices({ category: "site" }).mood, "warm");
  assert.equal(resolveChoices({ category: "nonsense", mood: "loud", theme: "neon", density: "huge" }).category, "other");
  assert.equal(resolveChoices({ name: "<b>Evil</b>" }).name, "bEvil/b");
  assert.equal(resolveChoices({ name: "Lawn & Co */" }).name, "Lawn & Co");
});

test("parseHue: names, numbers, hex, fallback", () => {
  assert.equal(parseHue("green", 0), 145);
  assert.equal(parseHue("370", 0), 10);
  assert.equal(parseHue(-30, 0), 330);
  assert.equal(parseHue("#2563eb", 0), 221);
  assert.equal(parseHue("", 99), 99);
  assert.equal(parseHue("mauve", 99), 99);
});

test("contrast: the WCAG formula, and every pair the system uses passes 4.5:1 across moods, hues and themes", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.ok(Math.abs(contrast("#767676", "#ffffff") - 4.54) < 0.05);
  let pairs = 0;
  for (const mood of Object.keys(MOODS)) for (const hue of [0, 24, 48, 90, 145, 190, 215, 262, 330]) for (const theme of ["light", "dark"]) {
    for (const r of contrastReport({ mood, hue, theme })) { pairs++; assert.ok(r.pass, `${mood} hue ${hue} ${theme}: ${r.what} = ${r.ratio}`); }
  }
  assert.ok(pairs > 800, `checked ${pairs} pairs`);
});

test("deterministic output; dark theme has no light block; auto has both plus data-theme overrides", () => {
  const a = generateDesignSystem({ name: "Z", hue: 30, theme: "dark" }).files, b = generateDesignSystem({ name: "Z", hue: 30, theme: "dark" }).files;
  assert.equal(a["tokens.css"], b["tokens.css"]);
  assert.equal(a["components.css"], b["components.css"]);
  assert.match(a["tokens.css"], /color-scheme:dark/);
  assert.doesNotMatch(a["tokens.css"], /prefers-color-scheme/);
  const auto = generateDesignSystem({ name: "Z", theme: "auto" }).files["tokens.css"];
  assert.match(auto, /prefers-color-scheme:dark/);
  assert.match(auto, /data-theme="dark"/);
  assert.match(auto, /--fs-body:14px/);
  assert.match(generateDesignSystem({ density: "dense" }).files["tokens.css"], /--fs-body:13px/);
  assert.match(generateDesignSystem({ mood: "technical" }).files["tokens.css"], /--r:4px;--r-lg:8px/);
});

test("the preview links both CSS files and shows the component classes; components only use variables for colour", () => {
  const g = generateDesignSystem({ name: "Acme" });
  const p = g.files["preview.html"];
  assert.match(p, /href="tokens\.css"/);
  assert.match(p, /href="components\.css"/);
  for (const cls of ["shell", "kpi", "card", "btn primary", "pill ok", "field err", "tbl", "toolbar", "seg", "list", "empty", "alert warn", "sk"]) assert.ok(p.includes(`class="${cls}`) || p.includes(` ${cls}"`) || p.includes(`class="${cls} `) || p.includes(cls), cls);
  const comp = g.files["components.css"];
  assert.match(comp, /\.tbl td\.email\{min-width:14em;overflow-wrap:normal;word-break:keep-all\}/, "email cells break only at the @");
  assert.match(comp, /@media \(max-width:900px\)\{\.wide-only\{display:none!important\}/, "the nav's New link hides on phones through the design system, which a model does not rewrite");
  const rawColours = comp.replace(/#0b0f14|#d6dde6|#7c8794|#f87171|#1b222b|#9cc7ff|#fff\b/g, "").match(/#[0-9a-f]{3,6}\b/gi) || [];
  assert.deepEqual(rawColours, [], "components take colours from tokens (the dark log feed and toast are the allowed exceptions)");
});

test("writeDesignSystem + the tool: files under <folder>/design, README with the contrast list, tool text says what next; errors are plain", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "ds-"));
  const r = writeDesignSystem(d, { name: "Lawn & Co", category: "site", hue: "green" });
  assert.equal(r.dir, path.join(d, "design"));
  for (const f of ["tokens.css", "components.css", "preview.html", "README.md"]) assert.ok(fs.existsSync(path.join(d, "design", f)), f);
  assert.match(fs.readFileSync(path.join(d, "design", "README.md"), "utf8"), /All text pairs pass/);
  const changed = [];
  const out = makeDesignSystem({ folder: d, name: "Lawn & Co", category: "site", mood: "bold", hue: "green" }, { onFileChange: (c) => changed.push(c.file) });
  assert.match(out, /^DESIGN SYSTEM WRITTEN to .*\/design: tokens\.css, components\.css, preview\.html, README\.md\./);
  assert.match(out, /Choices: site · mood bold · theme light · density airy · hue 145/);
  assert.match(out, /Contrast: 14\/14 text pairs pass/);
  assert.match(out, /look_at_page .*preview\.html/);
  assert.equal(changed.length, 4);
  assert.match(makeDesignSystem({}), /folder is required/);
  const notADir = path.join(d, "file.txt"); fs.writeFileSync(notADir, "x");
  assert.match(makeDesignSystem({ folder: notADir, name: "x" }), /could not write/);
  assert.equal(MAKE_DESIGN_SYSTEM_TOOL.function.name, "make_design_system");
});
