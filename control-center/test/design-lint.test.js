/**
 * The deterministic design lint (lib/design-lint.js): the findings from measured data, the disk checks beside a
 * generated design system, the three modes, and, with a browser, a real page with planted faults and a clean one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LINT_MUST_RE, formatDesignLint, lintFindings, lintMode, lintSources } from "../lib/design-lint.js";
import { writeDesignSystem } from "../lib/design-system.js";
import { candidateBrowsers, lookAndDescribe } from "../lib/page-eyes.js";

const haveBrowser = candidateBrowsers().length > 0;

test("lintFindings: must vs should from measured data", () => {
  const R = { contrast: [{ t: "Faint", r: 2.1, need: 4.5, fg: "rgb(187,187,187)", bg: "rgb(255,255,255)" }], targets: [{ t: "x", w: 18, h: 18, need: 24 }], smallTargets: ["Delete 60x30"], fontSizes: { 11: 1, 12: 1, 13: 1, 14: 1, 15: 1, 16: 1, 18: 1, 20: 1, 24: 1 }, radii: { 4: 1, 8: 1, 12: 1, 999: 1 }, accents: { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1 }, h1: 2, noAlt: 1, unlabeled: 2, defaultFont: true, dupDots: 3, textEls: 20, smallText: ["tiny (9px)"] };
  const f = lintFindings(R, null, { device: "phone" });
  assert.equal(f.must.length, 4, f.must.join("\n"));
  assert.match(f.must[0], /contrast 2\.1:1 for "Faint"/);
  assert.match(f.must[1], /18x18px tap target "x" \(needs 24px\)/);
  assert.match(f.must[2], /browser-default serif/);
  assert.match(f.must[3], /3 pill\(s\) with a typed "•"/);
  assert.equal(f.should.length, 8, f.should.join("\n"));
  assert.match(f.should.join("\n"), /2 h1 elements/);
  assert.match(f.should.join("\n"), /9 distinct font sizes/);
  assert.match(f.should.join("\n"), /4 different button radii/);
  assert.match(f.should.join("\n"), /6 competing accent colours/);
  assert.match(f.should.join("\n"), /controls under 36px on a phone/);
  // a clean page
  const clean = lintFindings({ contrast: [], targets: [], smallTargets: [], fontSizes: { 14: 3, 20: 1 }, radii: { 8: 2 }, accents: { a: 1 }, h1: 1, noAlt: 0, unlabeled: 0, defaultFont: false, dupDots: 0, textEls: 9, smallText: [] }, { system: null, rawColours: [], redefined: [], notLinked: [], inlineColours: 0 });
  assert.deepEqual(clean, { must: [], should: [] });
  // no h1 only matters on a page with text
  assert.deepEqual(lintFindings({ textEls: 2, h1: 0 }, null), { must: [], should: [] });
});

test("lintSources: beside a design system, raw colours, redefined classes and unlinked pages are must-fix; without one only inline colours are noted", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "lint-"));
  fs.writeFileSync(path.join(d, "index.html"), '<html><head><link rel="stylesheet" href="styles.css"></head><body style="color:#333"><div style="background:#fff"></div></body></html>');
  fs.writeFileSync(path.join(d, "styles.css"), "/* #abc in a comment is fine */ .detail{color:var(--text)} .shell{display:block} .nav a{color:#123456} .my-btn{background:rgba(0,0,0,.1)} @media (max-width:640px){.shell>.top{flex-direction:column}.kpi .value{font-size:var(--fs-xl)}} .btn.primary:hover{opacity:.9} #detail .pill{margin:0}");
  const plain = lintSources(d);
  assert.equal(plain.system, null);
  assert.deepEqual(plain.rawColours, []);
  assert.equal(plain.inlineColours, 2);
  assert.deepEqual(lintFindings({}, plain), { must: [], should: [] }, "2 inline colours are under the should threshold");
  writeDesignSystem(d, { name: "T" });
  const sys = lintSources(d);
  assert.equal(sys.system, path.join(d, "design"));
  assert.deepEqual(sys.rawColours, [{ file: "styles.css", n: 2 }], "var(…) and comments do not count; #123456 and rgba( do");
  assert.deepEqual(sys.redefined, [{ file: "styles.css", classes: [".shell", ".btn"] }], "bare .shell and compound .btn.primary:hover are redefinitions; .nav a, .shell>.top, .kpi .value and #detail .pill reach inside or are scoped and are fine");
  assert.deepEqual(sys.notLinked, ["index.html"]);
  const f = lintFindings({}, sys);
  assert.equal(f.must.length, 3, f.must.join("\n"));
  assert.match(f.must[0], /2 raw colour\(s\) in styles\.css/);
  assert.match(f.must[1], /styles\.css redefines design-system classes \.shell \.btn — a bare rule .*\(\.shell>\.top\{…\} and #detail \.btn\{…\} are fine/);
  assert.match(f.must[2], /index\.html does not link/);
  // the system's own files and the concepts folder are not scanned
  fs.mkdirSync(path.join(d, "concepts", "a"), { recursive: true });
  fs.writeFileSync(path.join(d, "concepts", "a", "index.html"), "<style>.btn{color:#fff}</style>");
  assert.equal(lintSources(d).rawColours.length, 1);
});

test("formatDesignLint: on / advise / off, and the gate's regex", () => {
  const f = { must: ["m1"], should: ["s1"] };
  const on = formatDesignLint(f, { env: {} });
  assert.match(on, /^DESIGN LINT \(1 must-fix, 1 should-fix; measured, not guessed\):/);
  assert.match(on, /MUST FIX[^\n]*\n- m1/);
  assert.match(on, /SHOULD FIX[^\n]*\n- s1/);
  assert.ok(LINT_MUST_RE.test(on));
  const advise = formatDesignLint(f, { env: { CHAT_DESIGN_LINT: "advise" } });
  assert.match(advise, /^DESIGN LINT \(0 must-fix, 2 should-fix/);
  assert.ok(!LINT_MUST_RE.test(advise));
  assert.equal(formatDesignLint(f, { env: { CHAT_DESIGN_LINT: "0" } }), "");
  assert.equal(formatDesignLint({ must: [], should: [] }, { env: {} }), "DESIGN LINT (0 must-fix, 0 should-fix; measured, not guessed): clean.");
  assert.equal(lintMode({ CHAT_DESIGN_LINT: "off" }), "off");
  assert.equal(lintMode({}), "on");
});

test("with a browser: planted faults are measured, a page built on the design system is clean, and must-fix makes the look unfinished", { skip: !haveBrowser }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "lint-b-"));
  fs.writeFileSync(path.join(d, "index.html"), '<html><body><h1>Shop</h1><p style="color:#bbb">Faint grey text on white</p><button style="width:18px;height:18px;padding:0;border:0">x</button><style>.pill::before{content:"";display:inline-block;width:7px;height:7px;background:green}</style><span class="pill">• Active</span></body></html>');
  const bad = await lookAndDescribe({ target: d, device: "desktop" }, { vision: null, design: null });
  assert.match(bad, /DESIGN LINT \(4 must-fix/, bad);
  assert.match(bad, /contrast 1\.9\d:1 for "Faint grey text on white"/);
  assert.match(bad, /18x18px tap target "x"/);
  assert.match(bad, /browser-default serif font/);
  assert.match(bad, /1 pill\(s\) with a typed "•"/);
  assert.match(bad, /must-fix design lint is not finished/);
  const g = fs.mkdtempSync(path.join(os.tmpdir(), "lint-g-"));
  writeDesignSystem(g, { name: "Good", category: "business-app" });
  fs.writeFileSync(path.join(g, "index.html"), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="design/tokens.css"><link rel="stylesheet" href="design/components.css"></head><body><div class="topbar"><span class="brand"><i></i>Good</span><button class="btn primary">New</button></div><main class="page"><div class="page-head"><h1>Customers</h1></div><div class="kpis"><div class="kpi"><div class="label">Active</div><div class="value">12</div></div></div><div class="card"><span class="pill ok">Active</span> <span class="muted">Renewed yesterday</span></div></main></body></html>');
  const good = await lookAndDescribe({ target: g, device: "phone" }, { vision: null, design: null });
  assert.match(good, /DESIGN LINT \(0 must-fix, 0 should-fix[^\n]*: clean\./, good);
  assert.match(good, /LAYOUT PROBLEMS \(0\)/);
});
