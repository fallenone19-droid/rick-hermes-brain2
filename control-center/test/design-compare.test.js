/**
 * The design check (lib/design-compare.js): the reference is picked from the request (Android = mobile, no match =
 * general six layers), each gallery page yields its "Why this works" notes, the vision verdict is read out of messy
 * text, the DESIGN CHECK block says what to fix and a D/F says it blocks delivery, the block parses back, the check
 * never throws and is off with CHAT_DESIGN_CHECK=0; the done gate refuses to deliver a D after the last change,
 * accepts a B, and shows the grade in the evidence and closing note.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GALLERY_DIR, REFERENCES, designCheck, formatDesignCheck, measuredFacts, parseDesignCheck, parseDesignVerdict, pickReference, reconcile, referenceNotes } from "../lib/design-compare.js";
import { createDoneGate } from "../lib/done-gate.js";

test("pickReference: request words choose the category; Android is always mobile; nothing matched = generic", () => {
  assert.equal(pickReference({ userText: "build me a dashboard with revenue and conversion metrics" }).id, "saas-dashboard");
  assert.equal(pickReference({ userText: "a CRM to track my leads and customers" }).id, "business-app");
  assert.equal(pickReference({ userText: "an app for my phone that tracks workouts" }).id, "mobile-app");
  assert.equal(pickReference({ userText: "a page to watch my agents and jobs on the gpu" }).id, "ai-command-center");
  assert.equal(pickReference({ userText: "a dashboard", android: true }).id, "mobile-app");
  assert.equal(pickReference({ userText: "a lawn care website" }).id, "generic");
  assert.equal(pickReference({ userText: "something", pageText: "Total revenue · Active users · Conversion rate" }).id, "saas-dashboard", "the page's own text counts when the request says nothing");
});

test("referenceNotes: every gallery page gives its 7 why-notes as plain text; generic gives the six-layers list", () => {
  for (const id of Object.keys(REFERENCES)) {
    assert.ok(fs.existsSync(path.join(GALLERY_DIR, REFERENCES[id].file)), `${id} page exists`);
    const n = referenceNotes(id);
    assert.equal(n.length, 7, id);
    assert.ok(n.every((x) => !/<[a-z]/i.test(x) && x.length > 20), `${id} notes are plain sentences`);
  }
  assert.ok(referenceNotes("generic").length >= 5);
  assert.ok(referenceNotes("saas-dashboard", "/nonexistent").length >= 5, "a missing gallery falls back to the generic notes");
});

test("parseDesignVerdict: fences, prose and bad grades", () => {
  assert.deepEqual(parseDesignVerdict('Sure! ```json\n{"grade":"b","matches":["clear hierarchy"],"gaps":["tiles differ in height - fix: one inner grid"]}\n```'), { grade: "B", matches: ["clear hierarchy"], gaps: ["tiles differ in height - fix: one inner grid"], defaultStyling: false });
  const capped = parseDesignVerdict('{"grade":"C","default_styling":true,"matches":["order"],"gaps":["no cards"]}');
  assert.equal(capped.grade, "D", "browser-default styling caps the grade at D");
  assert.match(capped.gaps[0], /browser-default styling/);
  assert.equal(parseDesignVerdict('{"grade":"F","default_styling":true,"matches":[],"gaps":[]}').grade, "F", "a worse grade stays");
  assert.equal(parseDesignVerdict('{"grade":"Z"}'), null);
  assert.equal(parseDesignVerdict("I cannot see the image"), null);
  assert.equal(parseDesignVerdict('{"foo":1} then {"grade":"A"}').grade, "A");
});

test("formatDesignCheck + parseDesignCheck round-trip; D says it blocks delivery and points at the reference", () => {
  const ref = { id: "saas-dashboard", ...REFERENCES["saas-dashboard"] };
  const d = formatDesignCheck(ref, { grade: "D", matches: [], gaps: ["default serif font everywhere", "no spacing between cards"] }, { model: "qwen3-vl" });
  assert.match(d, /^DESIGN CHECK vs reference "SaaS dashboard" \(qwen3-vl\): grade D/);
  assert.match(d, /blocks delivery/);
  assert.match(d, /look_at_page .*saas-dashboard\.html/);
  assert.deepEqual(parseDesignCheck(`LOOK OK\nstuff\n${d}`), { ref: "SaaS dashboard", grade: "D", gaps: ["default serif font everywhere", "no spacing between cards"] });
  const b = formatDesignCheck(ref, { grade: "B", matches: ["hierarchy", "spacing"], gaps: ["legend text is small"] });
  assert.doesNotMatch(b, /blocks delivery/);
  assert.equal(parseDesignCheck(b).grade, "B");
  assert.match(formatDesignCheck(ref, null, { reason: "timed out" }), /not graded \(timed out\)/);
  assert.equal(parseDesignCheck(formatDesignCheck(ref, null)), null, "not graded is not a grade");
  assert.equal(parseDesignCheck("LOOK OK, no design block"), null);
});

test("designCheck: scripted vision gets the reference notes in the question; off switch; a throwing vision never throws", async () => {
  const seen = [];
  const ask = async (bytes, mime, q, vision) => { seen.push({ bytes, mime, q, vision }); return '{"grade":"C","matches":["one accent colour"],"gaps":["KPI numbers are the same size as labels - make the numbers 28px bold"]}'; };
  const out = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a sales dashboard", device: "desktop", ask });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].mime, "image/png");
  assert.match(seen[0].q, /SaaS dashboard/);
  assert.match(seen[0].q, /Hierarchy = reading order/, "the reference's own why-notes are the rubric");
  assert.match(seen[0].q, /desktop view/);
  assert.match(out, /grade C — clearly rougher/);
  assert.match(out, /make the numbers 28px bold/);
  assert.equal(await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { ask, env: { CHAT_DESIGN_CHECK: "0" } }), "");
  assert.equal(await designCheck(Buffer.from("png"), null, { ask }), "", "no vision model = no check");
  const boom = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { ask: async () => { throw new Error("socket hang up"); } });
  assert.match(boom, /not graded \(socket hang up\)/);
  const android = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a dashboard", android: true, device: "phone", ask });
  assert.match(android, /Mobile application/, "Android screens are graded against the mobile reference whatever the words");
});

const proj = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "gate-design-")); fs.writeFileSync(path.join(d, "package.json"), "{}"); return d; };
const env = { CHAT_DONE_INSPECTOR: "0" };
const look = (grade, gaps = ["cards touch the edge"]) => `LOOK OK (desktop 1100x800).\nPAGE ERRORS (0): none\nLAYOUT PROBLEMS (0): none found\n${formatDesignCheck({ id: "saas-dashboard", ...REFERENCES["saas-dashboard"] }, { grade, matches: [], gaps })}`;

test("measuredFacts + reconcile: dots and cut-off text are decided by the page, not the eyes", () => {
  const R = { pills: { n: 12, dots: 12 }, defaultFont: false, contrast: [], targets: [], smallTargets: [], fontSizes: { 13: 40, 20: 2, 28: 4 }, accents: { "rgb(0,0,255)": 1 }, clipped: [], clippedN: 0, align: { kpi: { left: 4 }, num: 10, numLeft: 0 } };
  const f = measuredFacts(R, { device: "phone" });
  assert.equal(f.measured, true);
  assert.equal(f.pillsDotted, true);
  assert.match(f.confirmed.join("|"), /every status pill \(12\) shows a coloured dot/);
  assert.match(f.confirmed.join("|"), /none under 36px/);
  assert.match(f.confirmed.join("|"), /no text is cut off/);
  const v = { grade: "B", matches: ["m"], gaps: ["Status labels use colour alone (e.g. 'Active' is orange) — should be dot + word", "Email column text truncated at edge", "New customer button — blue but no text contrast (should be white text on blue)", "KPI tiles are different heights — one fixed inner layout"], defaultStyling: false };
  const r = reconcile(v, f);
  assert.deepEqual(r.v.gaps, ["KPI tiles are different heights — one fixed inner layout"]);
  assert.equal(r.dropped.length, 3, "dots, truncation and contrast are the page's to decide");
  assert.match(f.confirmed.join("|"), /alignment is consistent: every KPI value shares one alignment, all 10 number cells are right-aligned/);
  const ra = reconcile({ grade: "B", matches: [], gaps: ["Phone column — numbers not aligned to right", "TODAY'S APPOINTMENTS: '2' is left-aligned but should be right-aligned", "the empty state copy says 'No items yet'"], defaultStyling: false }, f);
  assert.deepEqual(ra.v.gaps, ["the empty state copy says 'No items yet'"], "alignment claims are dropped when the page measured consistent alignment");
  const fa = measuredFacts({ ...R, align: { kpi: { left: 3, right: 1 }, num: 2, numLeft: 1 } });
  assert.equal(fa.alignOk, false);
  assert.equal(reconcile({ grade: "B", matches: [], gaps: ["KPI values are not aligned"], defaultStyling: false }, fa).v.gaps.length, 1, "a real mixed alignment keeps the gap");
  const rc = reconcile({ grade: "B", matches: [], gaps: ["muted label text has low contrast on the tile"], defaultStyling: false }, measuredFacts({ ...R, contrast: [{ t: "Open", r: 3.1, need: 4.5 }] }));
  assert.equal(rc.v.gaps.length, 1, "a contrast gap stays when the page measured a failing ratio");
  // measured cut-off text becomes the first gap, in the lint's own words; the model's truncation claims still go
  const f2 = measuredFacts({ ...R, pills: { n: 3, dots: 1 }, clipped: [{ t: "aisha@khanpartners", how: "edge", col: "Email" }], clippedN: 7 });
  assert.equal(f2.pillsDotted, false, "one dotted pill of three is not 'dot + word everywhere'");
  const r2 = reconcile({ grade: "B", matches: [], gaps: ["Status uses colour alone", "'Lead' pill text cut off"], defaultStyling: false }, f2);
  assert.equal(r2.v.gaps.length, 2);
  assert.match(r2.v.gaps[0], /^7 text element\(s\) cut off .* \(column Email\): "aisha@khanpartners" — measured in the page: hide a low-value column/);
  assert.match(r2.v.gaps[1], /colour alone/, "the dot gap stays when the pills are not all dotted");
  assert.deepEqual(r2.dropped, ["'Lead' pill text cut off"]);
  // nothing measured (a phone run, a live URL without the report): the verdict is untouched
  const r3 = reconcile(v, measuredFacts(null));
  assert.equal(r3.v, v); assert.deepEqual(r3.dropped, []);
  assert.deepEqual(reconcile(null, f), { v: null, dropped: [] });
});

test("designCheck: a first B whose gaps the measurements drop gets the polish pass; its A is the grade, both are logged; off switch; real gaps = no second pass", async () => {
  const facts = measuredFacts({ pills: { n: 4, dots: 4 }, defaultFont: false, contrast: [], targets: [], fontSizes: { 13: 1 }, accents: {}, clipped: [], clippedN: 0 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-polish-"));
  const env = { CONTROL_CENTER_DATA_DIR: dir };
  const qs = [];
  const ask = async (bytes, mime, q) => { qs.push(q); return qs.length === 1 ? '{"grade":"B","matches":["sidebar"],"gaps":["Status labels use colour alone — add a dot"]}' : '{"grade":"A","matches":["even spacing"],"gaps":[]}'; };
  const out = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a crm for leads", device: "desktop", ask, env, facts });
  assert.equal(qs.length, 2);
  assert.match(qs[0], /CONFIRMED BY MEASUREMENT[\s\S]*every status pill \(4\)/, "the first question states the facts");
  assert.match(qs[1], /FINAL polish review[\s\S]*Business application \(CRM\)[\s\S]*never list these as gaps/);
  assert.match(out, /^DESIGN CHECK vs reference "Business application \(CRM\)" \(v; polish pass\): grade A — matches the reference\./m);
  assert.match(out, /First pass: B with no gap left after measurement/);
  assert.match(out, /Dropped \(contradicted by the page's own measurements, not to be fixed\): Status labels use colour alone — add a dot\./);
  assert.match(out, /Already right: sidebar; even spacing\./);
  assert.equal(parseDesignCheck(out).grade, "A", "the gate reads the polish grade");
  const log = fs.readFileSync(path.join(dir, "design-checks.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(log.map((l) => [l.pass, l.grade]), [["first", "B"], ["polish", "A"]]);
  assert.equal(log[1].firstGrade, "B"); assert.equal(log[1].used, true);
  // the polish pass says B with a nameable gap: B, the gap listed, one round owed
  qs.length = 0;
  const askB = async (b, m, q) => { qs.push(q); return qs.length === 1 ? '{"grade":"B","matches":[],"gaps":["no dot on pills"]}' : '{"grade":"B","matches":[],"gaps":["KPI numbers — 20px — the label is 13px, make the number 28px bold"]}'; };
  const outB = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askB, env, facts });
  assert.match(outB, /\(v; polish pass\): grade B/);
  assert.match(outB, /asked what separates this from an A, the critic says B and names:/);
  assert.deepEqual(parseDesignCheck(outB).gaps, ["KPI numbers — 20px — the label is 13px, make the number 28px bold"]);
  assert.match(outB, /A B with gaps owes ONE polish round before delivery/);
  // the polish pass says B but names only dot gaps the measurement contradicts: nothing nameable is left, so A, and the text says why
  qs.length = 0;
  const askBlind = async (b, m, q) => { qs.push(q); return qs.length === 1 ? '{"grade":"B","matches":[],"gaps":["no dot on pills"]}' : '{"grade":"B","matches":["aligned"],"gaps":["Status pill for Diego Ramos — green but no dot before the word"]}'; };
  const outUp = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askBlind, env, facts });
  assert.match(outUp, /\(v; polish pass\): grade A/);
  assert.match(outUp, /the critic said B but every gap it named is contradicted by the page's measurements — nothing nameable is left, so A\./);
  assert.match(outUp, /Dropped .*: no dot on pills; Status pill for Diego Ramos/);
  const last = JSON.parse(fs.readFileSync(path.join(dir, "design-checks.jsonl"), "utf8").trim().split("\n").at(-1));
  assert.equal(last.said, "B"); assert.equal(last.grade, "A"); assert.equal(last.upgraded, true);
  // the polish pass says B and names nothing at all (nothing dropped either): B stays, no gap, no round
  qs.length = 0;
  const askMute = async (b, m, q) => { qs.push(q); return qs.length === 1 ? '{"grade":"B","matches":[],"gaps":["no dot on pills"]}' : '{"grade":"B","matches":[],"gaps":[]}'; };
  const outMute = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askMute, env, facts });
  assert.match(outMute, /\(v; polish pass\): grade B/); assert.doesNotMatch(outMute, /Gaps to fix|nothing nameable/);
  // switched off: one question, the reconciled first verdict stands (B, no gaps, no round owed)
  qs.length = 0;
  const outOff = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a crm", ask, env: { ...env, CHAT_POLISH_PASS: "0" }, facts });
  assert.equal(qs.length, 1);
  assert.match(outOff, /\(v\): grade B/); assert.doesNotMatch(outOff, /polish pass|Gaps to fix/);
  // a real gap survives the first pass: no second question, the gap is the work
  qs.length = 0;
  const askReal = async (b, m, q) => { qs.push(q); return '{"grade":"B","matches":[],"gaps":["the KPI row has three tiles of different heights — one fixed inner layout"]}'; };
  const outReal = await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askReal, env, facts });
  assert.equal(qs.length, 1); assert.match(outReal, /different heights/);
  // no facts (a phone run): no polish pass, nothing dropped, as before
  qs.length = 0;
  await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a crm", ask, env });
  assert.equal(qs.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("done gate: the polish round — a B with gaps owes one change-and-look before delivery, once; B without gaps and A pass at once; off switch", async () => {
  const d = proj();
  let g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: d }, look("B", ["KPI tiles are different heights — one fixed inner layout"]));
  const n = await g.nextStep("build a dashboard");
  assert.match(n.message, /one polish round is owed for .*: its last look graded B with gaps \(KPI tiles are different heights — one fixed inner layout\) — check each against the page code, fix the real ones, look again/);
  const r1 = await g.deliveryCheck(d, "build a dashboard");
  assert.equal(r1.ok, false); assert.match(r1.text, /one polish round is owed/);
  assert.match(g.evidenceLines()[0], /polish round: owed/);
  assert.equal(g.lookCap(d), "", "the owed round is not done: the next look still grades");
  // 01-01: looking again WITHOUT a change now settles the round (the model checked the gaps and found nothing real); a second gate keeps the test's change-and-look path
  g.note("look_at_page", { target: d }, look("B", ["still"]));
  assert.equal((await g.deliveryCheck(d, "build a dashboard")).ok, true, "looked again without a change: the round is done, a B is accepted");
  g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: d }, look("B", ["KPI tiles are different heights — one fixed inner layout"]));
  assert.equal((await g.deliveryCheck(d, "build a dashboard")).ok, false);
  g.note("edit_file", { path: path.join(d, "index.html") }, "ok");
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  const n2 = await g.nextStep("build a dashboard");
  assert.match(n2.message, /look_at_page/); assert.doesNotMatch(n2.message, /polish round is owed/, "after the change the look rule speaks, not the polish rule");
  g.note("look_at_page", { target: d }, look("B", ["a second opinion with yet another gap"]));
  assert.equal(await g.nextStep("build a dashboard"), null, "one round only: a second B with gaps is accepted");
  const r2 = await g.deliveryCheck(d, "build a dashboard");
  assert.equal(r2.ok, true, r2.text);
  assert.match(r2.verified, /polish round done/);
  assert.match(g.evidenceLines()[0], /polish round: done/);
  // the look cap: the round is done, so further looks skip the critic and say so
  assert.match(g.lookCap(d), /^DESIGN CHECK: skipped — the polish round for this project is done; its last grade \(B\) is accepted\. Do not look again for design: .*Deliver now\.$/);
  assert.equal(g.lookCap(path.join(d, "concepts", "a", "index.html")), "", "concepts are never capped");
  assert.equal(createDoneGate({ env: { ...env, CHAT_POLISH_ROUND: "0" } }).lookCap(d), "", "off with the polish round");
  // B without gaps (the polish pass found nothing nameable) and A: nothing owed
  for (const [grade, gaps] of [["B", []], ["A", []]]) {
    const d2 = proj(); const g2 = createDoneGate({ env });
    g2.note("write_file", { path: path.join(d2, "index.html") }, "ok");
    g2.note("run_tests", { folder: d2 }, "NO TESTS TO RUN (a page).");
    g2.note("look_at_page", { target: d2 }, look(grade, gaps));
    const r = await g2.deliveryCheck(d2, "build a dashboard");
    assert.equal(r.ok, true, r.text); assert.doesNotMatch(r.verified, /polish/);
    assert.match(g2.evidenceLines()[0], /polish round: not needed/);
  }
  // off
  const d3 = proj(); const g3 = createDoneGate({ env: { ...env, CHAT_POLISH_ROUND: "0" } });
  g3.note("write_file", { path: path.join(d3, "index.html") }, "ok");
  g3.note("run_tests", { folder: d3 }, "NO TESTS TO RUN (a page).");
  g3.note("look_at_page", { target: d3 }, look("B", ["a gap"]));
  assert.equal((await g3.deliveryCheck(d3, "build a dashboard")).ok, true);
});

test("done gate: a D design grade after the last change is missing evidence and refuses delivery; a B passes and is shown", async () => {
  const d = proj();
  const g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: d }, look("D", ["default serif font", "no spacing"]));
  const n = await g.nextStep("build a dashboard");
  assert.match(n.message, /design check graded the last look .* D against the "SaaS dashboard" reference \(default serif font; no spacing\)/);
  const r1 = await g.deliveryCheck(d, "build a dashboard");
  assert.equal(r1.ok, false);
  assert.match(r1.text, /DELIVERY REFUSED[\s\S]*graded the last look .* D/);
  assert.match(g.evidenceLines()[0], /design check: D vs "SaaS dashboard" — gaps: default serif font; no spacing/);
  assert.match(g.closingNote(), /NOT VERIFIED:[\s\S]*design check graded/);
  // fixed and looked again: B
  g.note("edit_file", { path: path.join(d, "index.html") }, "ok");
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: d }, look("B", []));
  assert.equal(await g.nextStep("build a dashboard"), null);
  const r2 = await g.deliveryCheck(d, "build a dashboard");
  assert.equal(r2.ok, true, r2.text);
  assert.match(r2.verified, /design B vs SaaS dashboard/);
  assert.match(g.closingNote(), /design B vs SaaS dashboard/);
});

test("done gate: a design grade from before the last change neither blocks nor counts; a look with no design block is as before", async () => {
  const d = proj();
  const g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  g.note("look_at_page", { target: d }, look("F"));
  g.note("edit_file", { path: path.join(d, "index.html") }, "ok");
  g.note("run_tests", { folder: d }, "NO TESTS TO RUN (a page).");
  g.note("look_at_page", { target: d }, "LOOK OK (desktop 1100x800).\nPAGE ERRORS (0): none\nLAYOUT PROBLEMS (0): none found");
  assert.equal(await g.nextStep("build a dashboard"), null, "the old F was before the fix; the new look carries no design block");
  const r = await g.deliveryCheck(d, "build a dashboard");
  assert.equal(r.ok, true, r.text);
  assert.doesNotMatch(r.verified, /design/);
  assert.doesNotMatch(g.closingNote(), /design/);
});

test("done gate: a phone run's design grade counts for an Android project", async () => {
  const d = proj();
  fs.writeFileSync(path.join(d, "build.gradle"), "");
  const g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "app/src/main/java/A.kt") }, "ok");
  g.note("build_android", { folder: d }, "ANDROID BUILD OK");
  g.note("run_android", { folder: d }, `PHONE RUN OK\n${formatDesignCheck({ id: "mobile-app", ...REFERENCES["mobile-app"] }, { grade: "F", matches: [], gaps: ["raw unstyled list"] })}`);
  const n = await g.nextStep("make the app");
  assert.match(n.message, /graded the last look .* F against the "Mobile application" reference/);
  const r = await g.deliveryCheck(d, "make the app");
  assert.equal(r.ok, false);
});

test("a look with no build still shows the design grade under the answer; every graded check is logged as one JSON line", async () => {
  const g = createDoneGate({ env });
  g.note("look_at_page", { target: path.join(GALLERY_DIR, "saas-dashboard.html") }, look("B"));
  assert.match(g.closingNote("looks fine"), /— DESIGN CHECK: design B vs SaaS dashboard\./);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "design-log-"));
  const ask = async () => '{"grade":"B","default_styling":false,"matches":["m"],"gaps":["g"]}';
  await designCheck(Buffer.from("png"), { model: "v", base: "http://127.0.0.1:9" }, { userText: "a dashboard", target: "/x/index.html", ask, env: { CONTROL_CENTER_DATA_DIR: data } });
  const lines = fs.readFileSync(path.join(data, "design-checks.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].grade, "B");
  assert.equal(lines[0].reference, "saas-dashboard");
  assert.equal(lines[0].target, "/x/index.html");
  assert.deepEqual(lines[0].gaps, ["g"]);
  assert.match(formatDesignCheck({ id: "generic", name: "x", file: "" }, { grade: "B", matches: [], gaps: ["a"] }), /state the grade and the reference by name/);
});

test("reconcile: text the page measured as cut off keeps the grade at B even when the critic said A", () => {
  const facts = measuredFacts({ pills: { n: 0, dots: 0 }, defaultFont: false, contrast: [], targets: [], smallTargets: [], fontSizes: { 13: 40 }, accents: {}, clipped: [{ t: "Open", how: "edge", col: "" }], clippedN: 10, align: { kpi: {}, num: 0, numLeft: 0 } });
  const r = reconcile({ grade: "A", matches: ["even spacing"], gaps: [], defaultStyling: false }, facts);
  assert.equal(r.v.grade, "B");
  assert.match(r.v.gaps[0], /10 text element\(s\) cut off/);
  assert.equal(reconcile({ grade: "A", matches: [], gaps: [], defaultStyling: false }, measuredFacts({ pills: { n: 0, dots: 0 }, contrast: [], targets: [], smallTargets: [], fontSizes: {}, accents: {}, clipped: [], clippedN: 0 })).v.grade, "A", "nothing cut off: the A stands");
});

test("done gate: the look cap by count — six graded looks without a polish round and the critic stops", async () => {
  const d = proj();
  const g = createDoneGate({ env });
  g.note("write_file", { path: path.join(d, "index.html") }, "ok");
  for (let i = 0; i < 5; i++) g.note("look_at_page", { target: d }, look("B", []));
  assert.equal(g.lookCap(d), "", "five graded looks: still grading");
  g.note("look_at_page", { target: d }, look("B", []));
  assert.match(g.lookCap(d), /this project has had 6 graded looks; its last grade \(B\) is accepted/);
  assert.equal(g.lookCap("http://127.0.0.1:1/nothing"), "", "an unknown target is not capped");
});

test("01-01 polish round: a second graded look with no change in between settles the owed round (the model checked the gaps and found nothing real)", async () => {
  const { createDoneGate } = await import("../lib/done-gate.js");
  const { formatDesignCheck } = await import("../lib/design-compare.js");
  const g = createDoneGate({ env: {} });
  const proj = "/w/job-repos/crm";
  const ref = { name: "Business application (CRM)", file: "" };
  const b = formatDesignCheck(ref, { grade: "B", gaps: ["Open column has no header"], matches: [] }, { model: "m" });
  g.note("write_file", { path: `${proj}/app.js`, content: "x" }, "ok");
  g.note("write_file", { path: `${proj}/app.test.js`, content: "x" }, "ok");
  g.note("run_tests", { folder: proj }, "TESTS: passed 3, failed 0");
  g.note("look_at_page", { target: `${proj}/index.html` }, `PAGE ERRORS (0)\n${b}`);
  assert.match(g.missing("build a crm").map((m) => m.text).join("\n"), /one polish round is owed/);
  g.note("look_at_page", { target: `${proj}/index.html`, device: "phone" }, `PAGE ERRORS (0)\n${b}`);
  assert.doesNotMatch(g.missing("build a crm").map((m) => m.text).join("\n"), /polish round is owed/, "looked again: the round is done");
  assert.match(g.lookCap(`${proj}/index.html`), /the polish round for this project is done/);
});
