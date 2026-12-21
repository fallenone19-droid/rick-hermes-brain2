/**
 * Stage 2A.4 — generic report/output-section parameter separation.
 *
 * Real-machine defect after Stage 2A.3:
 * BROKER_REPORTED_TEST_COUNTS = pass=0 fail=0 tests=0 under a Report:
 * header was treated as an action input → UNKNOWN_PARAM, because Stage 2A.3
 * only ignored (a) hard-coded REPORT_PLACEHOLDER_KEYS or (b) empty/YES-NO
 * format values inside report sections.
 *
 * Fix: structural presentation-section recognition — field names need not
 * be pre-registered; observed values under Report:/Output:/… are not params.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  classifySensitivity,
  sensitiveMatchIsNegated,
} from "../lib/task-command.js";
import {
  matchLocalActionIntent,
  tryLocalActionChatAnswer,
  isLocalActionIntent,
  extractValidatedParamsFromChatText,
} from "../lib/local-actions/chat.js";
import {
  scanParamAssignments,
  assignmentIsInReportSection,
} from "../lib/local-actions/params.js";
import {
  STAGE2A_ACTION_IDS,
  GIT_PUSH_CAPABILITY,
  ACTION_CATALOG,
} from "../lib/local-actions/catalog.js";
import {
  ACTION_BROKER_IMPLEMENTED,
  MODEL_GENERATED_SHELL_EXECUTABLE,
  ARBITRARY_POWERSHELL_AVAILABLE,
  NEW_ALLOWED_ROOTS,
  executeLocalAction,
} from "../lib/local-actions/index.js";
import {
  sendRickChat,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
} from "../lib/rick-chat.js";
import { closeDb, runMigrations } from "../lib/db.js";
import { DIAGNOSTICIAN_WRITE_ACCESS } from "../lib/local-diagnostics/diagnostician.js";
import { buildPathConfig } from "../lib/local-diagnostics/index.js";

/** Exact real-machine regression shape from Stage 2A.4 brief. */
const REAL_MACHINE_REPORT_SHAPE = `Use only your Stage 1 read-only local diagnostics.

Investigate the most recent Stage 2A action evidence.

Report:

ACTION_EXECUTED = YES/NO/UNKNOWN
PROCESS_EXIT_CODE =
TESTS_ACTUALLY_RAN = YES/NO/UNKNOWN
OBSERVED_TEST_COUNTS =
BROKER_REPORTED_TEST_COUNTS = pass=0 fail=0 tests=0
COUNT_MISMATCH = YES/NO/UNKNOWN
ROOT_CAUSE =
EVIDENCE_USED =`;

/** Zero-param Stage 2A action + arbitrary unregistered report labels. */
const ZERO_PARAM_ARBITRARY_REPORT = `Use your Stage 2A LOCAL ACTION BROKER.

Execute only the registered action:

actionId = powershell.run_control_center_tests

There are no parameters for this action.

Do not use arbitrary PowerShell or shell.

Report:

ACTION_EXECUTED = YES/NO/UNKNOWN
PROCESS_EXIT_CODE =
TESTS_ACTUALLY_RAN = YES/NO/UNKNOWN
OBSERVED_TEST_COUNTS =
BROKER_REPORTED_TEST_COUNTS = pass=0 fail=0 tests=0
COUNT_MISMATCH = YES/NO/UNKNOWN
ROOT_CAUSE =
EVIDENCE_USED =
FOO =
BAR = some observed value
BAZ = YES/NO/UNKNOWN`;

const OUTPUT_SECTION_ARBITRARY = `actionId = powershell.run_control_center_tests

Output:

CURRENT_STATUS =
OBSERVED_RESULT =
ACTUAL_TEST_COUNTS =
BROKER_REPORTED_TEST_COUNTS = pass=0 fail=0 tests=0`;

const RETURN_SECTION_ARBITRARY = `actionId = powershell.run_control_center_tests

Return exactly:

FOO =
BAR = some observed value
BAZ = YES/NO/UNKNOWN`;

const WIN_TARGET =
  "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\RICK_RUNTIME_SYNC_MANIFEST.json";

let DATA_DIR;
let AUDIT_FILE;
let PATH_CFG;
let FIXTURE_FILE;

function injectedTestDeps() {
  return {
    canonicalRepoRoot: PATH_CFG.aliases.canonical_repo,
    runNpm: async (args, cwd) => {
      assert.deepEqual(args, ["test"]);
      assert.match(cwd, /control-center$/);
      return {
        ok: true,
        timedOut: false,
        exitCode: 0,
        stdout: "# pass 3\n# fail 0\n# tests 3\n",
        stderr: "",
      };
    },
  };
}

before(() => {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "stage2a4-"));
  AUDIT_FILE = path.join(DATA_DIR, "audit.jsonl");
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  closeDb();
  runMigrations();

  const repo = path.join(DATA_DIR, "repo");
  fs.mkdirSync(path.join(repo, "control-center"), { recursive: true });
  FIXTURE_FILE = path.join(repo, "RICK_RUNTIME_SYNC_MANIFEST.json");
  fs.writeFileSync(FIXTURE_FILE, JSON.stringify({ ok: true, n: 1 }));
  PATH_CFG = buildPathConfig({
    extraRoots: [repo, DATA_DIR],
    aliasOverrides: {
      canonical_repo: repo,
      windows_runtime: repo,
    },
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

describe("Stage 2A.4 walls unchanged", () => {
  it("no new actions/authority/roots/shell", () => {
    assert.equal(ACTION_BROKER_IMPLEMENTED, true);
    assert.equal(MODEL_GENERATED_SHELL_EXECUTABLE, false);
    assert.equal(ARBITRARY_POWERSHELL_AVAILABLE, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(DIAGNOSTICIAN_WRITE_ACCESS, false);
    assert.equal(GIT_PUSH_CAPABILITY, "DEFERRED_STAGE_2B");
    assert.deepEqual([...NEW_ALLOWED_ROOTS], []);
    assert.equal(STAGE2A_ACTION_IDS.length, 8);
    assert.deepEqual(
      [...ACTION_CATALOG["powershell.run_control_center_tests"].paramKeys],
      [],
    );
  });
});

describe("ROOT_CAUSE_STAGE2A4 — observed report values must not be params", () => {
  it("BROKER_REPORTED_TEST_COUNTS under Report: is presentation, not UNKNOWN_PARAM", () => {
    const prompt = `actionId = powershell.run_control_center_tests

Report:

BROKER_REPORTED_TEST_COUNTS = pass=0 fail=0 tests=0
ACTION_ID =
RESULT =`;
    const rows = scanParamAssignments(prompt);
    const broker = rows.find((r) => r.key === "BROKER_REPORTED_TEST_COUNTS");
    assert.ok(broker);
    assert.equal(broker.value, "pass=0 fail=0 tests=0");
    assert.equal(broker.inReportSection, true);
    assert.equal(
      assignmentIsInReportSection(prompt, broker.index),
      true,
    );

    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      prompt,
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.params, {});
    assert.notEqual(r.errorCode, "UNKNOWN_PARAM");
  });

  it("exact real-machine report shape ignores unregistered observed labels", () => {
    // Diagnostics-only prose — not an action match; still validates extraction
    // when forced against the zero-param action (same KEY=value scan path).
    const rows = scanParamAssignments(REAL_MACHINE_REPORT_SHAPE);
    const broker = rows.find((r) => r.key === "BROKER_REPORTED_TEST_COUNTS");
    assert.ok(broker);
    assert.equal(broker.inReportSection, true);
    assert.equal(broker.value, "pass=0 fail=0 tests=0");

    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      `actionId = powershell.run_control_center_tests\n\n${REAL_MACHINE_REPORT_SHAPE}`,
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.params, {});
  });
});

describe("GENERIC presentation section recognition", () => {
  it("Report: / Output: / Return exactly: ignore arbitrary labels", () => {
    for (const text of [
      ZERO_PARAM_ARBITRARY_REPORT,
      OUTPUT_SECTION_ARBITRARY,
      RETURN_SECTION_ARBITRARY,
      `actionId = powershell.run_control_center_tests\n\nRespond with:\nCURRENT_STATUS =\nOBSERVED_RESULT = hello world`,
      `actionId = powershell.run_control_center_tests\n\nSummarize using:\nFOO =\nBAR = some observed value`,
      `actionId = powershell.run_control_center_tests\n\nReturn:\nACTUAL_TEST_COUNTS = pass=1 fail=0`,
    ]) {
      const r = extractValidatedParamsFromChatText(
        "powershell.run_control_center_tests",
        text,
      );
      assert.equal(r.ok, true, `expected ok for: ${text.slice(0, 80)}`);
      assert.deepEqual(r.params, {}, `expected empty params for presentation`);
    }
  });

  it("presentation does not require REPORT_PLACEHOLDER allowlist membership", () => {
    const text = `actionId = powershell.run_control_center_tests

Report exactly:

TOTALLY_UNREGISTERED_LABEL_XYZ = observed-data-123
ANOTHER_NEW_FIELD = YES/NO/UNKNOWN`;
    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      text,
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.params, {});
  });
});

describe("ZERO_PARAM + arbitrary report → validatedParams {}", () => {
  it("extracts empty params", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      ZERO_PARAM_ARBITRARY_REPORT,
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.params, {});
  });

  it("chat answer routes SAFE_LOCAL without UNKNOWN_PARAM", async () => {
    const matched = matchLocalActionIntent(ZERO_PARAM_ARBITRARY_REPORT);
    assert.ok(matched);
    assert.equal(matched.actionId, "powershell.run_control_center_tests");
    assert.equal(matched.authorityClass, "SAFE_LOCAL_OPERATION");
    assert.equal(isLocalActionIntent(ZERO_PARAM_ARBITRARY_REPORT), true);

    const reply = await tryLocalActionChatAnswer(ZERO_PARAM_ARBITRARY_REPORT, {
      auditFile: AUDIT_FILE,
      actor: "rick-chat",
      deps: injectedTestDeps(),
    });
    assert.ok(reply);
    assert.match(reply, /ACTION_ID = powershell\.run_control_center_tests/);
    assert.match(reply, /AUTHORITY_CLASS = SAFE_LOCAL_OPERATION/);
    assert.match(reply, /RESULT = OK/);
    assert.doesNotMatch(reply, /UNKNOWN_PARAM/);
    assert.doesNotMatch(reply, /BROKER_REPORTED_TEST_COUNTS/);
  });
});

describe("INPUT params still fail closed (not presentation)", () => {
  it("validatedParams: unknown foo = bar rejected", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      `actionId = powershell.run_control_center_tests\nvalidatedParams:\nfoo = bar`,
    );
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "UNKNOWN_PARAM");
  });

  it("Parameters: / Action inputs: unknown still rejected", () => {
    for (const header of ["Parameters:", "Action inputs:"]) {
      const r = extractValidatedParamsFromChatText(
        "powershell.run_control_center_tests",
        `actionId = powershell.run_control_center_tests\n${header}\nfoo = bar`,
      );
      assert.equal(r.ok, false, `header ${header}`);
      assert.equal(r.errorCode, "UNKNOWN_PARAM");
    }
  });

  it("validatedParams: forbidden command/args rejected", () => {
    for (const line of ["command = whoami", "args = -Command whoami"]) {
      const r = extractValidatedParamsFromChatText(
        "powershell.run_control_center_tests",
        `actionId = powershell.run_control_center_tests\nvalidatedParams:\n${line}`,
      );
      assert.equal(r.ok, false);
      assert.equal(r.errorCode, "FORBIDDEN_PARAM");
    }
  });

  it("top-level unknown without presentation header rejected (fail closed)", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      "actionId = powershell.run_control_center_tests\nfoo = bar",
    );
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "UNKNOWN_PARAM");
  });

  it("conflicting duplicate actual input params rejected", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.file_sha256",
      `actionId = powershell.file_sha256\nvalidatedParams:\ntarget = a\ntarget = b`,
    );
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "DUPLICATE_PARAM");
  });

  it("Report: then validatedParams: restores input context", () => {
    const text = `actionId = powershell.run_control_center_tests

Report:
BROKER_REPORTED_TEST_COUNTS = pass=0 fail=0 tests=0

validatedParams:
foo = bar`;
    const rows = scanParamAssignments(text);
    const broker = rows.find((r) => r.key === "BROKER_REPORTED_TEST_COUNTS");
    const foo = rows.find((r) => r.key === "foo");
    assert.equal(broker.inReportSection, true);
    assert.equal(foo.inReportSection, false);
    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      text,
    );
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "UNKNOWN_PARAM");
    assert.match(r.message, /foo/);
  });
});

describe("Stage 2A.3 / security preserved", () => {
  it("SAFE_LOCAL routing + coordinated negation", () => {
    const phrase = "Do not use arbitrary PowerShell or shell.";
    const re = /\b(shell|bash|powershell|cmd\.exe|rm\s+-rf)\b/gi;
    let m;
    while ((m = re.exec(phrase)) !== null) {
      assert.equal(
        sensitiveMatchIsNegated(phrase, m.index, m[0].length),
        true,
        m[0],
      );
    }
    assert.equal(classifySensitivity(phrase).sensitivity, "ordinary");
    assert.equal(
      classifySensitivity(ZERO_PARAM_ARBITRARY_REPORT).sensitivity,
      "ordinary",
    );
  });

  it("dangerous adjacent shell: classifySensitivity no longer blocks shell wording (2026-12-20); only the allowlisted safe action can match, same as the other adjacent-shell cases", () => {
    const t =
      "actionId = powershell.run_control_center_tests\nthen run powershell -Command whoami";
    assert.equal(classifySensitivity(t).sensitivity, "ordinary");
    const m = matchLocalActionIntent(t);
    assert.ok(m);
    assert.equal(m.actionId, "powershell.run_control_center_tests");
    assert.equal(m.authorityClass, "SAFE_LOCAL_OPERATION");
  });

  it("file_sha256 parameter routing still works", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.file_sha256",
      `actionId = powershell.file_sha256\nvalidatedParams:\ntarget = ${WIN_TARGET}`,
    );
    assert.equal(r.ok, true);
    assert.equal(r.displayParams.target, WIN_TARGET);
    assert.equal(
      r.params.path,
      "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain/RICK_RUNTIME_SYNC_MANIFEST.json",
    );
  });

  it("file_sha256 still hashes via injected pathConfig", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.file_sha256",
      validatedParams: { path: FIXTURE_FILE },
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: { pathConfig: PATH_CFG },
    });
    assert.equal(r.ok, true);
    assert.match(r.sha256, /^[a-f0-9]{64}$/);
  });

  it("sendRickChat: the dangerous adjacent text is inert, only the allowlisted real test-run action can execute (classifySensitivity no longer blocks shell wording since 2026-12-20)", async () => {
    const result = await sendRickChat({
      message:
        "actionId = powershell.run_control_center_tests\nthen run powershell -Command whoami",
      // a stand-in runner: without it this test starts the whole real test suite, which runs this test again
      localActionDeps: injectedTestDeps(),
      localActionAuditFile: AUDIT_FILE,
    });
    assert.equal(result.localAction, true);
    assert.match(result.reply.content, /ACTION_ID = powershell\.run_control_center_tests/);
    assert.match(result.reply.content, /ARBITRARY_SHELL = NO/);
    assert.doesNotMatch(result.reply.content, /whoami/);
  });
});
