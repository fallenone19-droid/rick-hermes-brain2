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
import { GALLERY_DIR, REFERENCES, designCheck, formatDesignCheck, parseDesignCheck, parseDesignVerdict, pickReference, referenceNotes } from "../lib/design-compare.js";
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
  g.note("look_at_page", { target: d }, look("B", ["legend is small"]));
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
