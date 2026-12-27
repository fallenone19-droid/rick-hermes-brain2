/**
 * Control Center zero-test / fail-closed verdict repair.
 *
 * Matrix:
 *   A. process success + tests>0 + fail=0 -> PASS
 *   B. process success + tests=0 -> NO_TESTS_RAN
 *   C. process success + missing tests count -> COUNTS_MISSING
 *   D. process success + malformed counts -> COUNTS_UNPARSEABLE
 *   E. process failure -> FAIL
 *   F. fail>0 -> FAIL
 *   G. pass>0, fail=0, tests consistent -> PASS
 *   H. inconsistent totals -> INCONSISTENT_COUNTS
 *   I. zero-test output must not become green/PASS downstream
 *   J. legitimate Control Center test-run behavior preserved
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  parseNodeTestCounts,
  classifyControlCenterTestVerdict,
  isTruthfulActionSuccess,
} from "../lib/local-actions/test-verdict.js";
import { executeLocalAction } from "../lib/local-actions/index.js";
import {
  formatLocalActionReply,
  tryLocalActionChatAnswer,
} from "../lib/local-actions/chat.js";
import { buildPathConfig } from "../lib/local-diagnostics/aliases.js";
import { closeDb, runMigrations } from "../lib/db.js";
import { resetActionConcurrencyForTests } from "../lib/local-actions/limits.js";

let DATA_DIR;
let AUDIT_FILE;
let PATH_CFG;

function tapLines({ pass, fail, tests }) {
  const parts = [];
  if (pass != null) parts.push(`# pass ${pass}`);
  if (fail != null) parts.push(`# fail ${fail}`);
  if (tests != null) parts.push(`# tests ${tests}`);
  return parts.join("\n") + "\n";
}

function npmStub(stdout, { ok = true, exitCode = ok ? 0 : 1, errorCode } = {}) {
  return async (args, cwd) => {
    assert.deepEqual(args, ["test"]);
    assert.match(cwd, /control-center$/);
    return {
      ok,
      timedOut: false,
      exitCode,
      stdout,
      stderr: ok ? "" : "runner failed",
      ...(errorCode ? { errorCode } : {}),
    };
  };
}

async function runCcTests(stdout, opts = {}) {
  resetActionConcurrencyForTests();
  return executeLocalAction({
    actionId: "powershell.run_control_center_tests",
    validatedParams: {},
    actor: "rick",
    auditFile: AUDIT_FILE,
    deps: {
      canonicalRepoRoot: PATH_CFG.aliases.canonical_repo,
      runNpm: npmStub(stdout, opts),
    },
  });
}

before(() => {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-verdict-"));
  AUDIT_FILE = path.join(DATA_DIR, "audit.jsonl");
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  closeDb();
  runMigrations();
  const repo = path.join(DATA_DIR, "repo");
  fs.mkdirSync(path.join(repo, "control-center"), { recursive: true });
  PATH_CFG = buildPathConfig({
    extraRoots: [repo, DATA_DIR],
    aliasOverrides: { canonical_repo: repo, windows_runtime: repo },
    includeRickRoot: false,
  });
});

after(() => {
  closeDb();
  try {
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  } catch {
    /* */
  }
});

describe("parseNodeTestCounts", () => {
  it("parses standard node:test summary lines", () => {
    const c = parseNodeTestCounts(
      "ok 1\n# pass 3\n# fail 0\n# skipped 0\n# tests 3\n",
    );
    assert.equal(c.pass, 3);
    assert.equal(c.fail, 0);
    assert.equal(c.tests, 3);
    assert.equal(c.malformed, false);
  });

  it("marks malformed count lines", () => {
    const c = parseNodeTestCounts("# pass yes\n# fail 0\n# tests 1\n");
    assert.equal(c.malformed, true);
    assert.equal(c.pass, null);
  });

  it("returns nulls when counts absent", () => {
    const c = parseNodeTestCounts("built ok\nexit 0\n");
    assert.equal(c.pass, null);
    assert.equal(c.fail, null);
    assert.equal(c.tests, null);
  });
});

describe("classifyControlCenterTestVerdict — matrix A–H", () => {
  it("A. process success + tests>0 + fail=0 -> PASS", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: 4, fail: 0, tests: 4, malformed: false },
    });
    assert.equal(r.verdict, "PASS");
    assert.equal(r.ok, true);
    assert.equal(r.status, "OK");
  });

  it("B. process success + tests=0 -> NO_TESTS_RAN", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: 0, fail: 0, tests: 0, malformed: false },
    });
    assert.equal(r.verdict, "NO_TESTS_RAN");
    assert.equal(r.ok, false);
    assert.notEqual(r.status, "OK");
  });

  it("C. process success + missing tests count -> COUNTS_MISSING", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: 2, fail: 0, tests: null, malformed: false },
    });
    assert.equal(r.verdict, "COUNTS_MISSING");
    assert.equal(r.ok, false);
  });

  it("C2. missing pass or fail also COUNTS_MISSING", () => {
    assert.equal(
      classifyControlCenterTestVerdict({
        processOk: true,
        counts: { pass: null, fail: 0, tests: 1, malformed: false },
      }).verdict,
      "COUNTS_MISSING",
    );
    assert.equal(
      classifyControlCenterTestVerdict({
        processOk: true,
        counts: { pass: 1, fail: null, tests: 1, malformed: false },
      }).verdict,
      "COUNTS_MISSING",
    );
  });

  it("D. process success + malformed counts -> COUNTS_UNPARSEABLE", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: null, fail: 0, tests: 1, malformed: true },
    });
    assert.equal(r.verdict, "COUNTS_UNPARSEABLE");
    assert.equal(r.ok, false);
  });

  it("E. process failure -> FAIL (exit alone does not PASS)", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: false,
      counts: { pass: 5, fail: 0, tests: 5, malformed: false },
    });
    assert.equal(r.verdict, "FAIL");
    assert.equal(r.ok, false);
  });

  it("F. fail>0 -> FAIL", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: 2, fail: 1, tests: 3, malformed: false },
    });
    assert.equal(r.verdict, "FAIL");
    assert.equal(r.ok, false);
  });

  it("G. pass>0, fail=0, tests consistent -> PASS", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: 7, fail: 0, tests: 7, malformed: false },
    });
    assert.equal(r.verdict, "PASS");
    assert.equal(r.ok, true);
  });

  it("H. inconsistent totals -> INCONSISTENT_COUNTS", () => {
    assert.equal(
      classifyControlCenterTestVerdict({
        processOk: true,
        counts: { pass: 5, fail: 0, tests: 3, malformed: false },
      }).verdict,
      "INCONSISTENT_COUNTS",
    );
    assert.equal(
      classifyControlCenterTestVerdict({
        processOk: true,
        counts: { pass: 1, fail: 0, tests: 5, malformed: false },
      }).verdict,
      "INCONSISTENT_COUNTS",
    );
  });

  it("legacy bug: fail=null must not PASS on process success", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: null, fail: null, tests: null, malformed: false },
    });
    assert.notEqual(r.verdict, "PASS");
    assert.equal(r.ok, false);
  });
});

describe("actionRunControlCenterTests via broker — matrix A–J", () => {
  it("A/G. nonzero success still PASS + OK", async () => {
    const r = await runCcTests(tapLines({ pass: 3, fail: 0, tests: 3 }));
    assert.equal(r.ok, true);
    assert.equal(r.status, "OK");
    assert.equal(r.verdict, "PASS");
    assert.deepEqual(r.counts, { pass: 3, fail: 0, tests: 3 });
  });

  it("B. tests=0 is NO_TESTS_RAN not PASS", async () => {
    const r = await runCcTests(tapLines({ pass: 0, fail: 0, tests: 0 }));
    assert.equal(r.verdict, "NO_TESTS_RAN");
    assert.equal(r.ok, false);
    assert.notEqual(r.status, "OK");
    assert.deepEqual(r.counts, { pass: 0, fail: 0, tests: 0 });
  });

  it("C. missing tests count fail-closed", async () => {
    const r = await runCcTests("# pass 2\n# fail 0\n");
    assert.equal(r.verdict, "COUNTS_MISSING");
    assert.equal(r.ok, false);
    assert.notEqual(r.verdict, "PASS");
  });

  it("C3. empty runner output fail-closed (not silent PASS)", async () => {
    const r = await runCcTests("");
    assert.equal(r.verdict, "COUNTS_MISSING");
    assert.equal(r.ok, false);
  });

  it("D. malformed counts fail-closed", async () => {
    const r = await runCcTests("# pass nope\n# fail 0\n# tests 1\n");
    assert.equal(r.verdict, "COUNTS_UNPARSEABLE");
    assert.equal(r.ok, false);
  });

  it("E. process failure -> FAIL", async () => {
    const r = await runCcTests(tapLines({ pass: 0, fail: 1, tests: 1 }), {
      ok: false,
      exitCode: 1,
    });
    assert.equal(r.verdict, "FAIL");
    assert.equal(r.ok, false);
    assert.equal(r.status, "FAILED");
  });

  it("E2. process failure with empty counts still FAIL not PASS", async () => {
    const r = await runCcTests("boom\n", { ok: false, exitCode: 1 });
    assert.equal(r.verdict, "FAIL");
    assert.equal(r.ok, false);
  });

  it("F. fail>0 -> FAIL even when process ok", async () => {
    const r = await runCcTests(tapLines({ pass: 1, fail: 2, tests: 3 }));
    assert.equal(r.verdict, "FAIL");
    assert.equal(r.ok, false);
  });

  it("H. inconsistent totals fail-closed", async () => {
    const r = await runCcTests(tapLines({ pass: 4, fail: 0, tests: 2 }));
    assert.equal(r.verdict, "INCONSISTENT_COUNTS");
    assert.equal(r.ok, false);
  });

  it("I. zero-test must not present green RESULT/STATUS downstream", async () => {
    const r = await runCcTests(tapLines({ pass: 0, fail: 0, tests: 0 }));
    const reply = formatLocalActionReply(
      "powershell.run_control_center_tests",
      r,
    );
    assert.match(reply, /VERDICT = NO_TESTS_RAN/);
    assert.match(reply, /TEST_COUNTS = pass=0 fail=0 tests=0/);
    assert.doesNotMatch(reply, /RESULT = OK/);
    assert.doesNotMatch(reply, /STATUS = OK/);
    assert.doesNotMatch(reply, /VERDICT = PASS/);
    assert.equal(isTruthfulActionSuccess(r), false);
  });

  it("I2. defense-in-depth: forged ok=true + NO_TESTS_RAN still not green", () => {
    const reply = formatLocalActionReply(
      "powershell.run_control_center_tests",
      {
        ok: true,
        status: "OK",
        verdict: "NO_TESTS_RAN",
        counts: { pass: 0, fail: 0, tests: 0 },
        epistemology: "OBSERVED",
      },
    );
    assert.match(reply, /VERDICT = NO_TESTS_RAN/);
    assert.doesNotMatch(reply, /RESULT = OK/);
    assert.doesNotMatch(reply, /STATUS = OK/);
    assert.equal(
      isTruthfulActionSuccess({
        ok: true,
        verdict: "NO_TESTS_RAN",
      }),
      false,
    );
  });

  it("J. chat path preserves PASS for real nonzero success", async () => {
    resetActionConcurrencyForTests();
    const reply = await tryLocalActionChatAnswer(
      "actionId = powershell.run_control_center_tests",
      {
        auditFile: AUDIT_FILE,
        deps: {
          canonicalRepoRoot: PATH_CFG.aliases.canonical_repo,
          runNpm: npmStub(tapLines({ pass: 5, fail: 0, tests: 5 })),
        },
      },
    );
    assert.ok(reply);
    assert.match(reply, /VERDICT = PASS/);
    assert.match(reply, /RESULT = OK/);
    assert.match(reply, /TEST_COUNTS = pass=5 fail=0 tests=5/);
  });

  it("J2. chat path preserves NO_TESTS_RAN (not green)", async () => {
    resetActionConcurrencyForTests();
    const reply = await tryLocalActionChatAnswer(
      "actionId = powershell.run_control_center_tests",
      {
        auditFile: AUDIT_FILE,
        deps: {
          canonicalRepoRoot: PATH_CFG.aliases.canonical_repo,
          runNpm: npmStub(tapLines({ pass: 0, fail: 0, tests: 0 })),
        },
      },
    );
    assert.ok(reply);
    assert.match(reply, /VERDICT = NO_TESTS_RAN/);
    assert.doesNotMatch(reply, /RESULT = OK/);
    assert.doesNotMatch(reply, /VERDICT = PASS/);
  });
});

// 2026-12-27: Inspector verdict extraction must survive prose/fences/extra braces around the JSON,
// so a good grade never becomes "unreadable". Empty/garbage/non-A-F still yields null (not graded, never a pass).
import { parseVerdict as parseInspectorVerdict } from "../lib/job-inspector.js";
describe("inspector parseVerdict extraction is robust", () => {
  const V = (g) => `{"grade":"${g}","summary":"two sentences here. it is fine.","wrong":["x.js has a bug"],"fix":["fix x.js"]}`;
  it("parses clean JSON", () => assert.equal(parseInspectorVerdict(V("B")).grade, "B"));
  it("parses JSON wrapped in prose with a stray brace before it", () =>
    assert.equal(parseInspectorVerdict("I read the files. Note: use ${x} here.\nVerdict:\n" + V("C") + "\nThanks!").grade, "C"));
  it("parses JSON inside a ```json fence", () =>
    assert.equal(parseInspectorVerdict("```json\n" + V("A") + "\n```").grade, "A"));
  it("parses the verdict even when a second object trails it", () =>
    assert.equal(parseInspectorVerdict(V("D") + "\n\n{\"note\":\"ignore\"}").grade, "D"));
  it("returns null for empty / no-JSON / non-A-F so it is never a silent pass", () => {
    assert.equal(parseInspectorVerdict(""), null);
    assert.equal(parseInspectorVerdict("no json here"), null);
    assert.equal(parseInspectorVerdict(V("N/A")), null);
  });
});
