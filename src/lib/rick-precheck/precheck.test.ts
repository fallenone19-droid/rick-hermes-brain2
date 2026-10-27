import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { addedLines, checkAsciiPs1, checkBody, checkCannotFail, cannotFailFindings, checkClaims, checkDiffSize, checkForbidden, checkHeadings, checkScope, checkSecrets, checkTests, parseFilesTable, parseTap } from "./checks";
import { fileURLToPath } from "node:url";
import { renderPrecheck, runPrecheck } from "./run";

const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const FAKE_KEY = ["sk", "abcdefghijklmnop123456"].join("-"); // built at run time so no key-shaped text sits in this file
const BODY = (rows: string[], extra = "") => `## Files in this PR\n| Path | Why it is part of the task |\n|---|---|\n${rows.map((r) => `| \`${r}\` | because |`).join("\n")}\n\n## Why\nTesting.\n${extra}`;

describe("the PR text", () => {
  it("reads the Files table: paths in backticks, a reason in the next cell", () => {
    const t = parseFilesTable(BODY(["a.ts", "dir/b.ts"]));
    assert.equal(t.found, true);
    assert.deepEqual(t.rows.map((r) => r.path), ["a.ts", "dir/b.ts"]);
    assert.equal(parseFilesTable("no table here").found, false);
  });
  it("fails a missing table, a row with no reason, a duplicate row, the words 'shut down' and a very long text; warns on a long one", () => {
    assert.equal(checkBody("hello").status, "FAIL");
    assert.equal(checkBody("## Files in this PR\n| Path | Why |\n|---|---|\n| `a.ts` |  |\n").status, "FAIL");
    assert.equal(checkBody(BODY(["a.ts", "a.ts"])).status, "FAIL");
    const shut = checkBody(BODY(["a.ts"], "The phone is shut down after each run."));
    assert.equal(shut.status, "FAIL");
    assert.match(shut.details!.join(" "), /shut down/);
    assert.equal(checkBody(BODY(["a.ts"], "x".repeat(4100))).status, "FAIL");
    assert.equal(checkBody(BODY(["a.ts"], "x".repeat(2600))).status, "WARN");
    assert.equal(checkBody(BODY(["a.ts"])).status, "PASS");
    assert.equal(checkBody(null).status, "WARN", "no PR text is a visible warning, never a silent skip");
    assert.equal(checkScope(["a.ts"], null).status, "WARN");
    assert.equal(checkClaims(null, "").status, "WARN");
  });
  it("scope: every changed file in the table and every row a changed file; a folder row covers the folder", () => {
    assert.equal(checkScope(["a.ts", "b.ts"], BODY(["a.ts", "b.ts"])).status, "PASS");
    const missing = checkScope(["a.ts", "b.ts"], BODY(["a.ts"]));
    assert.equal(missing.status, "FAIL");
    assert.match(missing.details!.join(" "), /changed but not in the Files table: b\.ts/);
    const extra = checkScope(["a.ts"], BODY(["a.ts", "c.ts"]));
    assert.match(extra.details!.join(" "), /in the Files table but not changed: c\.ts/);
    assert.equal(checkScope(["dir/x.ts", "dir/y.ts"], BODY(["dir/"])).status, "PASS");
  });
});

describe("paths, size and the diff", () => {
  it("loop files are refused unless the item is named loop-, and a local worker also keeps away from the Inspector and instructions", () => {
    assert.equal(checkForbidden(["src/lib/rick-loop-doctor/decide.ts"], "claude-code", "income-x").status, "FAIL");
    assert.equal(checkForbidden(["src/lib/rick-loop-doctor/decide.ts"], "claude-code", "loop-fix-x").status, "SKIP");
    assert.equal(checkForbidden(["src/lib/rick-loop-doctor/decide.ts"], "local", "loop-fix-x").status, "FAIL", "a local worker may never change loop files, whatever the item is called");
    assert.equal(checkForbidden(["src/lib/rick-inspector/store.ts"], "local", "income-x").status, "FAIL");
    assert.equal(checkForbidden(["AGENTS.md"], "local", "income-x").status, "FAIL");
    assert.equal(checkForbidden(["sites/demo/index.html"], "local", "income-x").status, "PASS");
  });
  it("finds added lines with their file and line number", () => {
    const diff = "diff --git a/x.ts b/x.ts\n--- a/x.ts\n+++ b/x.ts\n@@ -1,0 +5,2 @@\n+one\n+two\n";
    assert.deepEqual(addedLines(diff), [{ file: "x.ts", line: 5, text: "one" }, { file: "x.ts", line: 6, text: "two" }]);
  });
  it("flags a secret-looking added line by file and line without ever printing it", () => {
    const diff = `+++ b/a.ts\n@@ -0,0 +1,1 @@\n+const k = "${FAKE_KEY}";\n`;
    const r = checkSecrets(diff);
    assert.equal(r.status, "FAIL");
    assert.match(r.details![0]!, /a\.ts:1 looks like an API key/);
    assert.ok(!JSON.stringify(r).includes("abcdefghijklmnop"), "the secret text must not be in the report");
    assert.equal(checkSecrets("+++ b/a.ts\n@@ -0,0 +1,1 @@\n+const k = 1;\n").status, "PASS");
    assert.equal(checkSecrets(`+++ b/a.ts\n@@ -0,0 +1,1 @@\n+path = '${["", "mnt", "c", "Users", "someoneelse", "x"].join("/")}'\n`).status, "FAIL");
    assert.equal(checkSecrets("+++ b/a.ts\n@@ -0,0 +1,1 @@\n+path = '/mnt/c/Users/falle/x'\n").status, "PASS");
  });
  it("the local worker has a 400-line cap; others only get a warning when it is huge", () => {
    assert.equal(checkDiffSize(401, "local").status, "FAIL");
    assert.equal(checkDiffSize(400, "local").status, "PASS");
    assert.equal(checkDiffSize(2000, "claude-code").status, "WARN");
  });
  it(".ps1 files must be ASCII", () => {
    assert.equal(checkAsciiPs1([{ path: "a.ps1", content: "Write-Host 'ok'\n" }]).status, "PASS");
    const bad = checkAsciiPs1([{ path: "a.ps1", content: "ok\nWrite-Host 'café'\n" }]);
    assert.equal(bad.status, "FAIL");
    assert.match(bad.details![0]!, /a\.ps1:2/);
    assert.equal(checkAsciiPs1([]).status, "SKIP");
  });
  it("a markdown heading removed or reworded is a failure; moved or kept is fine", () => {
    const removed = "+++ b/doc.md\n@@ -1,3 +1,2 @@\n-## Rules\n-text\n+text\n";
    assert.equal(checkHeadings(removed).status, "FAIL");
    assert.equal(checkHeadings("+++ b/doc.md\n@@ -1,1 +1,1 @@\n-## Rules\n+## Rules\n").status, "PASS");
    assert.equal(checkHeadings("+++ b/code.ts\n@@ -1,1 +0,0 @@\n-## not a heading in code\n").status, "PASS");
  });
  it("PR text that claims a stop-switch change with nothing in the diff is a failure (L-025)", () => {
    const body = "This makes the stop switch halt every worker faster.";
    assert.equal(checkClaims(body, "+++ b/docs/x.md\n@@ -0,0 +1,1 @@\n+hello\n").status, "FAIL");
    assert.equal(checkClaims("Adds a note to the docs.", "+++ b/docs/x.md\n@@ -0,0 +1,1 @@\n+hello\n").status, "PASS");
  });
  it("reads the test summary, and a skipped or failing test is not a clean pass", () => {
    const tap = parseTap("# tests 10\n# suites 0\n# pass 8\n# fail 0\n# cancelled 0\n# skipped 2\n");
    assert.deepEqual(tap, { tests: 10, pass: 8, fail: 0, skipped: 2 });
    assert.equal(checkTests(["a.test.ts"], tap, 0).status, "WARN");
    assert.equal(checkTests(["a.test.ts"], { tests: 3, pass: 2, fail: 1, skipped: 0 }, 1).status, "FAIL");
    assert.equal(checkTests(["a.test.ts"], { tests: 3, pass: 3, fail: 0, skipped: 0 }, 0).status, "PASS");
    assert.equal(checkTests([], null, null).status, "FAIL");
    assert.equal(checkTests(["a.test.ts"], null, 1).status, "FAIL");
    assert.equal(parseTap("garbage"), null);
  });
});

/* ---------- the whole thing on a throwaway git repo ---------- */

function sh(cwd: string, ...args: string[]) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}
function repoWith(base: Record<string, string>, feature: Record<string, string>): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "precheck-repo-"));
  made.push(d);
  sh(d, "init", "-q", "-b", "main");
  sh(d, "config", "user.email", "t@example.com");
  sh(d, "config", "user.name", "t");
  const write = (files: Record<string, string>) => { for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), c, "utf8"); } };
  write({ "README.md": "# repo\n", ...base });
  sh(d, "add", "-A"); sh(d, "commit", "-q", "-m", "base");
  sh(d, "checkout", "-q", "-b", "feature");
  write(feature);
  sh(d, "add", "-A"); sh(d, "commit", "-q", "-m", "feature");
  return d;
}
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TSX = path.resolve(HERE, "../../../node_modules/tsx/dist/cli.mjs");
const run = (repo: string, over: Partial<Parameters<typeof runPrecheck>[0]> = {}) => runPrecheck({ repo, base: "main", lane: "claude-code", item: "income-x", body: null, tsx: TSX, ...over });
const byName = (r: ReturnType<typeof run>, n: string) => r.checks.find((c) => c.name === n)!;
const SRC_V1 = "export const f = (): number => 1;\n";
const SRC_V2 = "export const f = (): number => 2;\n";
const GOOD_TEST = 'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { f } from "./f";\ntest("f returns 2", () => { assert.equal(f(), 2); });\n';
const WEAK_TEST = ['import assert from "node:assert/strict";', 'import test from "node:test";', 'import "./f";', 'test("always true", () => { assert.equal(' + "1, 1" + "); });", ""].join("\n");

describe("the whole pre-check on a throwaway repo", () => {
  it("a real change with a real test passes every check, including the break test", () => {
    const repo = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": GOOD_TEST });
    const r = run(repo, { body: BODY(["src/f.ts", "src/f.test.ts"]) });
    assert.equal(r.status, "PASS", renderPrecheck(r));
    assert.equal(byName(r, "tests").status, "PASS");
    assert.equal(byName(r, "break-test").status, "PASS");
    assert.match(byName(r, "break-test").reason, /put back the old version of 1 changed source file/);
  });
  it("a test that can never fail is caught by the break test", () => {
    const repo = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": WEAK_TEST });
    const r = run(repo, { body: BODY(["src/f.ts", "src/f.test.ts"]) });
    assert.equal(r.status, "FAIL");
    assert.equal(byName(r, "tests").status, "PASS");
    assert.equal(byName(r, "break-test").status, "FAIL");
    assert.match(byName(r, "break-test").reason, /every test still passes/);
  });
  it("a failing test, a missing test, a scope mismatch and a secret each fail on their own", () => {
    const failing = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": GOOD_TEST.replace("f(), 2", "f(), 3") });
    assert.equal(byName(run(failing), "tests").status, "FAIL");
    const untested = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2 });
    assert.equal(byName(run(untested), "tests").status, "FAIL");
    const scope = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": GOOD_TEST });
    assert.equal(byName(run(scope, { body: BODY(["src/f.ts"]) }), "scope").status, "FAIL");
    const leaky = repoWith({}, { "notes.txt": `key = "${FAKE_KEY}"\n` });
    const lr = run(leaky);
    assert.equal(byName(lr, "secrets-and-private-paths").status, "FAIL");
    assert.ok(!renderPrecheck(lr).includes("abcdefghijklmnop"), "the printed report never contains the secret");
  });
  it("loop files in an ordinary task, a non-ASCII .ps1, a removed heading and bad JSON each fail", () => {
    const repo = repoWith({ "docs/a.md": "# A\n## Rules\ntext\n" }, {
      "src/lib/rick-loop-doctor/x.txt": "hi\n", "scripts/t.ps1": "Write-Host 'café'\n", "docs/a.md": "# A\ntext\n", "data/b.json": "{ not json",
    });
    const r = run(repo);
    assert.equal(byName(r, "forbidden-paths").status, "FAIL");
    assert.equal(byName(r, "ascii-ps1").status, "FAIL");
    assert.equal(byName(r, "doc-headings").status, "FAIL");
    assert.equal(byName(r, "parse").status, "FAIL");
    assert.equal(r.status, "FAIL");
    assert.equal(byName(run(repo, { item: "loop-fix", lane: "claude-code" }), "forbidden-paths").status, "SKIP");
  });
  it("code with no test file fails fast WITHOUT starting a whole-repo test run (an unrelated test in the repo must not run)", () => {
    const marker = path.join(os.tmpdir(), `precheck-marker-${process.pid}-${Date.now()}`);
    made.push(marker);
    const other = `import fs from "node:fs";\nimport test from "node:test";\ntest("unrelated test that leaves a marker", () => { fs.writeFileSync(${JSON.stringify(marker)}, "ran"); });\n`;
    const repo = repoWith({ "src/f.ts": SRC_V1, "src/other.test.ts": other }, { "src/f.ts": SRC_V2 });
    const r = run(repo, { body: BODY(["src/f.ts"]) });
    assert.equal(byName(r, "tests").status, "FAIL");
    assert.match(byName(r, "tests").reason, /no test file was found/);
    assert.equal(fs.existsSync(marker), false, "node --test must not have been started with no files (it would run every test in the repo)");
  });
  it("a docs-only change has nothing to break and no tests to run, and the report names what it does not cover", () => {
    const repo = repoWith({}, { "docs/new.md": "# New\ntext\n" });
    const r = run(repo, { body: BODY(["docs/new.md"]) });
    assert.equal(r.status, "PASS", renderPrecheck(r));
    assert.equal(byName(r, "tests").status, "SKIP");
    assert.equal(byName(r, "break-test").status, "SKIP");
    assert.match(renderPrecheck(r), /Not covered by this tool: install lists/);
  });
  it("no difference from the base is a failure, not a silent pass", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "precheck-same-"));
    made.push(d);
    sh(d, "init", "-q", "-b", "main"); sh(d, "config", "user.email", "t@example.com"); sh(d, "config", "user.name", "t");
    fs.writeFileSync(path.join(d, "a.txt"), "a\n"); sh(d, "add", "-A"); sh(d, "commit", "-q", "-m", "base");
    assert.equal(run(d).status, "FAIL");
  });
});

describe("the command", () => {
  const script = path.resolve(HERE, "../../../scripts/rick-precheck.mts");
  const cli = (args: string[]) => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    return spawnSync(process.execPath, [TSX, script, ...args], { encoding: "utf8", env });
  };
  it("exits 0 on a pass, 1 on a fail, 2 when it cannot run, and prints PRECHECK=PASS or FAIL", () => {
    const good = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": GOOD_TEST });
    const bodyFile = path.join(good, "..", `body-${path.basename(good)}.md`);
    fs.writeFileSync(bodyFile, BODY(["src/f.ts", "src/f.test.ts"]), "utf8");
    made.push(bodyFile);
    const ok = cli(["--repo", good, "--base", "main", "--pr-body", bodyFile]);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /PRECHECK=PASS/);
    const touchesInspector = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": GOOD_TEST, "src/lib/rick-inspector/x.ts": "export const x = 1;\n" });
    const localBody = path.join(touchesInspector, "..", `body-${path.basename(touchesInspector)}.md`);
    fs.writeFileSync(localBody, BODY(["src/f.ts", "src/f.test.ts", "src/lib/rick-inspector/x.ts"]), "utf8");
    made.push(localBody);
    const bad = cli(["--repo", touchesInspector, "--base", "main", "--pr-body", localBody, "--lane", "local", "--item", "income-x", "--skip-tests"]);
    assert.equal(bad.status, 1, bad.stdout);
    assert.match(bad.stdout, /PRECHECK forbidden-paths FAIL/);
    assert.equal(cli(["--repo", good, "--lane", "local"]).status, 2, "the local lane needs --pr-body");
    const noBody = cli(["--repo", good, "--base", "main"]);
    assert.match(noBody.stdout, /PRECHECK pr-text WARN/);
    assert.match(noBody.stdout, /PRECHECK scope WARN/);
    const weak = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": WEAK_TEST });
    const fail = cli(["--repo", weak, "--base", "main"]);
    assert.equal(fail.status, 1);
    assert.match(fail.stdout, /PRECHECK=FAIL/);
    assert.equal(cli(["--repo", good, "--lane", "robot"]).status, 2);
    assert.equal(cli(["--repo", good, "--pr-body", "/no/such/file.md"]).status, 2);
  });
});

describe("tests that cannot fail", () => {
  const A = "ass" + "ert";
  const T = `import test from "node:test";\nimport ${A} from "node:${A}/strict";\n`;
  it("flags a fixed true assertion, a value compared with itself, an empty test, and no assertion at all", () => {
    assert.match(cannotFailFindings("a.test.ts", `${T}test("c", () => { ${A}.ok(true); });\n`).join("|"), /fixed true value/);
    assert.match(cannotFailFindings("a.test.ts", `${T}test("c", () => { ${A}.equal(x, x); });\n`).join("|"), /with itself/);
    assert.match(cannotFailFindings("a.test.ts", `${T}test("c", () => { ${A}.ok("yes"); });\n`).join("|"), /fixed true value/);
    assert.match(cannotFailFindings("a.test.ts", `${T}test("c", () => ` + "{" + "}" + `);\n`).join("|"), /empty body|no assertion/);
    assert.match(cannotFailFindings("a.test.ts", `${T}test("c", () => { const a = 1; });\n`).join("|"), /no assertion at all/);
  });
  it("local lane: flags assertions outside every test() block, also next to a real test (the barber and plumber pilot files)", () => {
    const local = { requireTestBlocks: true };
    assert.match(cannotFailFindings("a.test.ts", `import ${A} from "node:${A}/strict";\n${A}.equal(f(), 2);\n`, local).join("|"), /outside any test/);
    const mixed = `${T}test("c", () => { ${A}.equal(f(), 2); });\n${A}.equal(g(), 3);\n`;
    assert.match(cannotFailFindings("a.test.ts", mixed, local).join("|"), /top level of the file/);
    assert.deepEqual(cannotFailFindings("a.test.ts", mixed), [], "other lanes allow script-style files");
  });
  it("flags an empty test body split over lines, and an assertion behind a condition that is never true", () => {
    assert.match(cannotFailFindings("a.test.ts", `${T}test("c", () => ` + "{\n}" + `);\n${A}.ok(f());\n`).join("|"), /empty body/);
    assert.match(cannotFailFindings("a.test.ts", `${T}test("c", () => { if (` + "false" + `) { ${A}.equal(f(), 2); } });\n`).join("|"), /never true/);
  });
  it("the pre-check itself runs the check: a pull request with a test that cannot fail is refused", () => {
    const repo = repoWith({ "src/f.ts": SRC_V1 }, { "src/f.ts": SRC_V2, "src/f.test.ts": WEAK_TEST });
    const r = runPrecheck({ repo, base: "main", lane: "claude-code", item: "x", body: BODY(["src/f.ts", "src/f.test.ts"]) });
    const c = r.checks.find((x) => x.name === "cannot-fail");
    assert.equal(c?.status, "FAIL");
  });
  it("passes honest tests, and a comment that names a weak assertion is not a finding", () => {
    assert.deepEqual(cannotFailFindings("a.test.ts", `${T}// ${A}.ok(true) would be wrong here\ntest("c", () => { ${A}.equal(f(), 2); ${A}.ok(/x/.test(g())); });\nit("d", async () => { await ${A}.rejects(h()); });\n`), []);
  });
  it("the check fails on any finding, passes clean files and skips when no test file changed", () => {
    assert.equal(checkCannotFail([]).status, "SKIP");
    assert.equal(checkCannotFail([{ path: "a.test.ts", content: `${T}test("c", () => { ${A}.equal(f(), 2); });\n` }]).status, "PASS");
    const bad = checkCannotFail([{ path: "a.test.ts", content: `${T}test("c", () => { ${A}.ok(true); });\n` }]);
    assert.equal(bad.status, "FAIL");
    assert.match(bad.details?.[0] ?? "", /a\.test\.ts:3/);
  });
});
