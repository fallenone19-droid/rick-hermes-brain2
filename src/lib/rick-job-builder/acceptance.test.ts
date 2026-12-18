import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildAcceptanceRepairText, describeAcceptance, readAcceptanceSpec, runAcceptance, type AcceptanceResult } from "./acceptance";
import { buildTaskText, runBuildTurnWithRepair, STANDING_ACCEPTANCE_DIRECTIVE, type BuildTurnResult, type RunBuildTurnOpts } from "./builder";
import { appendBuildScore, scoreOf, summarizeScores } from "./scores";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-accept-test-"));
const hasBrowser = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"].some((p) => fs.existsSync(p)) || !!process.env.RICK_LOOK_BROWSER;
const write = (dir: string, name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);

const CALC_HTML = `<!doctype html><html><head><title>calc</title></head><body><div id="display">0</div>
<button>1</button><button>2</button><button>3</button><button>+</button><button>=</button><button id="clear">C</button>
<input id="name" placeholder="name"><div id="hello"></div>
<select id="op"><option>add</option><option>sub</option></select><div id="opshown">add</div>
<script src="calc.js"></script></body></html>`;
const CALC_JS = `var acc=0,cur="",pending=null,show=function(v){document.getElementById("display").textContent=String(v);};
document.querySelectorAll("button").forEach(function(b){b.addEventListener("click",function(){var t=b.textContent;
 if(/^[0-9]$/.test(t)){cur+=t;show(cur);} else if(t==="+"){acc=Number(cur||0);cur="";pending="+";}
 else if(t==="="){var r=pending==="+"?acc+Number(cur||0):Number(cur);show(r);cur=String(r);} else if(t==="C"){acc=0;cur="";pending=null;show(0);}});});
document.getElementById("name").addEventListener("input",function(e){document.getElementById("hello").textContent="Hi "+e.target.value;});
document.getElementById("op").addEventListener("change",function(e){document.getElementById("opshown").textContent=e.target.value;});`;
const project = (spec: unknown, js = CALC_JS) => {
  const d = tmp();
  write(d, "index.html", CALC_HTML);
  write(d, "calc.js", js);
  if (spec !== undefined) write(d, "acceptance.json", typeof spec === "string" ? spec : JSON.stringify(spec));
  return d;
};

test("the spec reader: missing file is 'none', broken or empty or never-checking specs are 'could not run' with a plain reason, caps apply", () => {
  const none = readAcceptanceSpec(tmp());
  assert.deepEqual([none.ok, !none.ok && none.status], [false, "none"]);
  const bad = readAcceptanceSpec(project("{not json"));
  assert.equal(!bad.ok && bad.status, "could_not_run");
  assert.match(!bad.ok ? bad.reason : "", /not valid JSON/);
  assert.match((readAcceptanceSpec(project({ cases: [] })) as { reason: string }).reason, /no "cases"/);
  assert.match((readAcceptanceSpec(project({ cases: [{ name: "x", steps: [{ click: "1" }] }] })) as { reason: string }).reason, /never checks anything/);
  assert.match((readAcceptanceSpec(project({ cases: [{ name: "x", steps: [{ bogus: 1 }, { expect: "a" }] }] })) as { reason: string }).reason, /not click, type, select/);
  const many = readAcceptanceSpec(project({ cases: Array.from({ length: 9 }, (_, i) => ({ name: `c${i}`, steps: [{ expect: "0" }] })) }));
  assert.equal(many.ok && many.cases.length, 4);
});

test("the instruction every build gets now asks for acceptance.json, with the format and an example", () => {
  const t = buildTaskText("Build a calculator");
  assert.ok(t.includes(STANDING_ACCEPTANCE_DIRECTIVE));
  assert.match(t, /acceptance\.json/);
  assert.match(t, /"expect":"5"/);
});

test("real browser: right answers pass, wrong answers fail with what the page actually showed, each case on a fresh page", { skip: !hasBrowser }, () => {
  const good = runAcceptance(project({ cases: [
    { name: "adds", steps: [{ click: "1" }, { click: "+" }, { click: "2" }, { click: "=" }, { expect: "3", in: "#display", exact: true }] },
    { name: "fresh page starts at zero", steps: [{ expect: "0", in: "#display", exact: true }] },
    { name: "typing", steps: [{ type: "Ann", into: "#name" }, { expect: "Hi Ann", in: "#hello" }] },
    { name: "dropdown and not", steps: [{ select: "sub", in: "#op" }, { expect: "sub", in: "#opshown" }, { expectNot: "NaN" }] },
  ] })) as Extract<AcceptanceResult, { cases: unknown[] }>;
  assert.equal(good.status, "passed", JSON.stringify(good));
  assert.equal(good.cases.length, 4);

  const bad = runAcceptance(project({ cases: [
    { name: "wrong sum", steps: [{ click: "1" }, { click: "+" }, { click: "2" }, { click: "=" }, { expect: "4", in: "#display" }] },
    { name: "missing button", steps: [{ click: "Square root" }, { expect: "x" }] },
    { name: "wrong place", steps: [{ expect: "anything", in: "#nope" }] },
  ] })) as Extract<AcceptanceResult, { cases: Array<{ failures: string[] }> }>;
  assert.equal(bad.status, "failed");
  assert.match(bad.cases[0]!.failures[0]!, /expected "4" but saw "3"/);
  assert.match(bad.cases[1]!.failures[0]!, /no button, link or element with that text/);
  assert.match(bad.cases[2]!.failures[0]!, /no element found for "in"/);
  assert.match(describeAcceptance(bad), /only 0 of 3 real-use cases passed/);
  assert.match(buildAcceptanceRepairText(bad), /expected "4" but saw "3"/);
});

test("real browser: an app that gives the wrong answer is caught by a case the model wrote correctly", { skip: !hasBrowser }, () => {
  const brokenJs = CALC_JS.replace("acc+Number(cur||0)", "acc-Number(cur||0)");
  const r = runAcceptance(project({ cases: [{ name: "adds", steps: [{ click: "1" }, { click: "+" }, { click: "2" }, { click: "=" }, { expect: "3", in: "#display", exact: true }] }] }, brokenJs));
  assert.equal(r.status, "failed");
});

test("no browser path: an unreadable spec never reaches the browser and says why", () => {
  const r = runAcceptance(project("{oops"));
  assert.equal(r.status, "could_not_run");
  assert.match(describeAcceptance(r), /could not run the answer checks/);
  assert.match(describeAcceptance(runAcceptance(tmp())), /did not check that the answers are right/);
  assert.equal(describeAcceptance(undefined), "");
});

// ---- the repair loop ----
const okTurn = (over: Partial<Extract<BuildTurnResult, { ok: true }>> = {}): BuildTurnResult => ({ ok: true, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "index.html" }], addedLines: 5, tail: "", commitSha: "a", testCmd: "npm test", testsPassed: true, testTail: null, ...over });
const failedAcc: AcceptanceResult = { status: "failed", cases: [{ name: "adds", passed: false, failures: ['step 5 {"expect":"3"}: expected "3" but saw "-1"'] }] };
const passedAcc: AcceptanceResult = { status: "passed", cases: [{ name: "adds", passed: true, failures: [] }] };
const opts: RunBuildTurnOpts = { repoPath: "/x/repo", jobsRepoRoot: "/x", instruction: "build" };

test("repair loop: failing answer checks hand their failures back as a repair turn, even when the tests pass, and the final result carries the new status", async () => {
  const seen: string[] = [];
  const accs = [failedAcc, passedAcc];
  const r = await runBuildTurnWithRepair(opts, async (o) => (seen.push(o.instruction), okTurn()), () => accs.shift()!);
  assert.equal(seen.length, 2);
  assert.match(seen[1]!, /replayed in a browser by clicking the page, fail/);
  assert.match(seen[1]!, /expected "3" but saw "-1"/);
  assert.doesNotMatch(seen[1]!, /automated tests for this project fail/);
  assert.equal(r.ok && r.repairTurns, 1);
  assert.equal(r.ok && r.acceptance?.status, "passed");
});

test("repair loop: failing tests and failing answers are fixed in one turn, with both texts", async () => {
  const seen: string[] = [];
  const turns = [okTurn({ testsPassed: false, testTail: "1 failing" }), okTurn()];
  const accs = [failedAcc, passedAcc];
  await runBuildTurnWithRepair(opts, async (o) => (seen.push(o.instruction), turns.shift()!), () => accs.shift()!);
  assert.match(seen[1]!, /automated tests for this project fail/);
  assert.match(seen[1]!, /replayed in a browser/);
});

test("repair loop: stops after the cap and reports the answers as still failing; deleting acceptance.json is not a fix", async () => {
  let turns = 0;
  const r = await runBuildTurnWithRepair(opts, async () => (turns++, okTurn()), () => failedAcc);
  assert.equal(turns, 3);
  assert.equal(r.ok && r.acceptance?.status, "failed");
  const seq: AcceptanceResult[] = [failedAcc, { status: "none", reason: "no acceptance.json" }, { status: "none", reason: "no acceptance.json" }];
  const r2 = await runBuildTurnWithRepair(opts, async () => okTurn(), () => seq.shift()!);
  assert.equal(r2.ok && r2.acceptance?.status, "failed", "the earlier failures stand");
  const seq2: AcceptanceResult[] = [failedAcc, { status: "could_not_run", reason: "acceptance.json is not valid JSON" }, { status: "could_not_run", reason: "case 1 never checks anything" }];
  const r3 = await runBuildTurnWithRepair(opts, async () => okTurn(), () => seq2.shift()!);
  assert.equal(r3.ok && r3.acceptance?.status, "failed", "breaking the file is not a fix either");
  const seq3: AcceptanceResult[] = [failedAcc, { status: "could_not_run", reason: "broken" }, passedAcc];
  const r4 = await runBuildTurnWithRepair(opts, async () => okTurn(), () => seq3.shift()!);
  assert.equal(r4.ok && r4.acceptance?.status, "passed", "a later real pass still counts");
});

test("repair loop: unchanged without the check (no acceptance field), and a passing check costs no extra turn", async () => {
  let turns = 0;
  const r = await runBuildTurnWithRepair(opts, async () => (turns++, okTurn()));
  assert.equal(turns, 1);
  assert.equal(r.ok && "acceptance" in r, false);
  const r2 = await runBuildTurnWithRepair(opts, async () => (turns++, okTurn()), () => passedAcc);
  assert.equal(turns, 2);
  assert.equal(r2.ok && r2.repairTurns, 0);
});

test("score line and the chat sentence carry the answer-check result", () => {
  const file = path.join(tmp(), "s.jsonl");
  const res = okTurn({ acceptance: passedAcc, repairTurns: 1 }) as Extract<BuildTurnResult, { ok: true }>;
  appendBuildScore(file, scoreOf("j", res, undefined));
  appendBuildScore(file, scoreOf("k", okTurn({ acceptance: failedAcc }), undefined));
  appendBuildScore(file, scoreOf("l", okTurn({ acceptance: { status: "none", reason: "x" } }), undefined));
  assert.deepEqual(summarizeScores(file), { builds: 3, wroteCode: 3, testsPassed: 3, viewable: 0, checkedInBrowser: 0, answersChecked: 2, answersRight: 1 });
  assert.match(describeAcceptance(passedAcc), /1 of 1 real-use cases passed \(adds\)/);
});
