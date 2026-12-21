/**
 * Stage 2A.3 — SAFE_LOCAL_OPERATION chat routing + output-label separation.
 *
 * Real-machine defects after Stage 2A.2:
 * 1. Report labels (TESTS_PASSED =, ARBITRARY_TEST_COMMAND = NO) became
 *    validatedParams → UNKNOWN_PARAM (cross-line `\s*` after `=` + missing
 *    report-key separation).
 * 2. Exact allowlisted powershell.run_control_center_tests was classified
 *    unrestricted_shell because "Do not use arbitrary PowerShell or shell"
 *    failed to negate the second keyword ("shell").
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
  shellKeywordMatchIsEnabledActionId,
} from "../lib/local-actions/catalog.js";
import {
  ACTION_BROKER_IMPLEMENTED,
  MODEL_GENERATED_SHELL_EXECUTABLE,
  ARBITRARY_POWERSHELL_AVAILABLE,
  DIAGNOSTICIAN_EXECUTION_ACCESS,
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

const SAFE_LOCAL_PROSE = `Use your Stage 2A LOCAL ACTION BROKER.

Execute only the registered action:

actionId = powershell.run_control_center_tests

There are no parameters for this action.

Do not run any other action.
Do not use arbitrary PowerShell or shell.
Do not sync, build, copy, restart, install, fetch, pull, push, or merge anything.

Run only the fixed registered Control Center test workflow.

After it finishes, summarize the observed result in normal prose and include
the action evidence/audit ID.

If execution is blocked or fails, give the exact error.
Do not fall back to another command.`;

const SAFE_LOCAL_REPORT_LABELS = `Use your Stage 2A LOCAL ACTION BROKER.

Execute only:

actionId = powershell.run_control_center_tests

There are no parameters for this action.

Report exactly:

ACTION_ID =
AUTHORITY_CLASS =
RESULT =
TEST_RESULT =
TESTS_PASSED =
TESTS_FAILED =
SOURCE_COMMIT =
EVIDENCE_ID =
AUDIT_EVIDENCE_ID =

ARBITRARY_POWERSHELL = NO
ARBITRARY_SHELL = NO
ARBITRARY_TEST_COMMAND = NO`;

const WIN_TARGET =
  "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\RICK_RUNTIME_SYNC_MANIFEST.json";

let DATA_DIR;
let AUDIT_FILE;
let PATH_CFG;
let FIXTURE_FILE;

/** Injected trusted runner — never executes real Windows / full suite. */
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
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "stage2a3-"));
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

describe("Stage 2A.3 walls unchanged", () => {
  it("no new actions/authority/roots/shell", () => {
    assert.equal(ACTION_BROKER_IMPLEMENTED, true);
    assert.equal(MODEL_GENERATED_SHELL_EXECUTABLE, false);
    assert.equal(ARBITRARY_POWERSHELL_AVAILABLE, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(DIAGNOSTICIAN_EXECUTION_ACCESS, false);
    assert.equal(DIAGNOSTICIAN_WRITE_ACCESS, false);
    assert.equal(GIT_PUSH_CAPABILITY, "DEFERRED_STAGE_2B");
    assert.deepEqual([...NEW_ALLOWED_ROOTS], []);
    assert.equal(STAGE2A_ACTION_IDS.length, 8);
    assert.equal(
      ACTION_CATALOG["powershell.run_control_center_tests"].authorityClass,
      "SAFE_LOCAL_OPERATION",
    );
    assert.deepEqual(
      [...ACTION_CATALOG["powershell.run_control_center_tests"].paramKeys],
      [],
    );
    assert.equal(
      ACTION_CATALOG["powershell.restart_control_center"].authorityClass,
      "BOUNDED_REPAIR",
    );
    assert.equal(ACTION_CATALOG["git.push_approved_branch"].enabled, false);
  });
});

describe("ROOT CAUSE — output labels must not become params", () => {
  it("scanParamAssignments does not swallow next-line keys as values", () => {
    const rows = scanParamAssignments(SAFE_LOCAL_REPORT_LABELS);
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(byKey.ACTION_ID.value, "");
    assert.equal(byKey.AUTHORITY_CLASS.value, "");
    assert.equal(byKey.TESTS_PASSED.value, "");
    assert.equal(byKey.SOURCE_COMMIT.value, "");
    assert.equal(byKey.ARBITRARY_TEST_COMMAND.value, "NO");
    assert.equal(byKey.ACTION_ID.inReportSection, true);
    assert.equal(byKey.actionId.inReportSection, false);
  });

  it("report labels yield validatedParams = {}", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      SAFE_LOCAL_REPORT_LABELS,
    );
    assert.equal(r.ok, true);
    assert.deepEqual(r.params, {});
    assert.notEqual(r.errorCode, "UNKNOWN_PARAM");
  });

  it("assignmentIsInReportSection distinguishes Report vs validatedParams", () => {
    const text = `actionId = powershell.file_sha256
validatedParams:
target = ${WIN_TARGET}

Report exactly:
ACTION_ID =
SHA256 =`;
    const rows = scanParamAssignments(text);
    const target = rows.find((r) => r.key === "target");
    const actionId = rows.find((r) => r.key === "ACTION_ID");
    assert.ok(target);
    assert.equal(target.inReportSection, false);
    assert.ok(actionId);
    assert.equal(actionId.inReportSection, true);
    assert.equal(
      assignmentIsInReportSection(text, actionId.index),
      true,
    );
  });
});

describe("ROOT CAUSE — SAFE_LOCAL sensitivity (PowerShell or shell)", () => {
  it("combined prohibition does not classify shell as unrestricted_shell", () => {
    const phrase = "Do not use arbitrary PowerShell or shell.";
    const re = /\b(shell|bash|powershell|cmd\.exe|rm\s+-rf)\b/gi;
    let m;
    const hits = [];
    while ((m = re.exec(phrase)) !== null) {
      hits.push({
        word: m[0],
        negated: sensitiveMatchIsNegated(phrase, m.index, m[0].length),
      });
    }
    assert.ok(hits.some((h) => /powershell/i.test(h.word) && h.negated));
    assert.ok(hits.some((h) => /^shell$/i.test(h.word) && h.negated));
    assert.equal(classifySensitivity(phrase).sensitivity, "ordinary");
  });

  it("exact SAFE_LOCAL prose prompt is ordinary + matches action", () => {
    const sens = classifySensitivity(SAFE_LOCAL_PROSE);
    assert.equal(sens.sensitivity, "ordinary");
    assert.equal(sens.reason, null);
    const matched = matchLocalActionIntent(SAFE_LOCAL_PROSE);
    assert.ok(matched);
    assert.equal(matched.actionId, "powershell.run_control_center_tests");
    assert.equal(matched.authorityClass, "SAFE_LOCAL_OPERATION");
    assert.equal(matched.source, "exact_action_id");
    assert.equal(isLocalActionIntent(SAFE_LOCAL_PROSE), true);
    const psIdx = SAFE_LOCAL_PROSE.indexOf("powershell.run_control_center_tests");
    assert.equal(
      shellKeywordMatchIsEnabledActionId(SAFE_LOCAL_PROSE, psIdx, "powershell".length),
      true,
    );
  });
});

describe("EXACT SAFE_LOCAL_OPERATION regression", () => {
  it("zero-param + prose: empty params, SAFE_LOCAL, injected runner only", async () => {
    const extracted = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      SAFE_LOCAL_PROSE,
    );
    assert.equal(extracted.ok, true);
    assert.deepEqual(extracted.params, {});

    const reply = await tryLocalActionChatAnswer(SAFE_LOCAL_PROSE, {
      auditFile: AUDIT_FILE,
      actor: "rick-chat",
      deps: injectedTestDeps(),
    });
    assert.ok(reply);
    assert.match(reply, /ACTION_ID = powershell\.run_control_center_tests/);
    assert.match(reply, /AUTHORITY_CLASS = SAFE_LOCAL_OPERATION/);
    assert.match(reply, /RESULT = OK/);
    assert.match(reply, /AUDIT_EVIDENCE_ID = /);
    assert.match(reply, /ARBITRARY_POWERSHELL = NO/);
    assert.match(reply, /ARBITRARY_SHELL = NO/);
    assert.doesNotMatch(reply, /UNKNOWN_PARAM|unrestricted_shell/);
    assert.doesNotMatch(
      reply,
      /rick_canonical_sync|restart_control_center|build_control_center|file_sha256/,
    );
  });

  it("zero-param + report labels: validatedParams stay empty; no UNKNOWN_PARAM", async () => {
    const extracted = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      SAFE_LOCAL_REPORT_LABELS,
    );
    assert.deepEqual(extracted.params, {});

    const reply = await tryLocalActionChatAnswer(SAFE_LOCAL_REPORT_LABELS, {
      auditFile: AUDIT_FILE,
      actor: "rick-chat",
      deps: injectedTestDeps(),
    });
    assert.ok(reply);
    assert.match(reply, /ACTION_ID = powershell\.run_control_center_tests/);
    assert.match(reply, /AUTHORITY_CLASS = SAFE_LOCAL_OPERATION/);
    assert.doesNotMatch(reply, /UNKNOWN_PARAM/);
  });

  it("zero-param + explicit prohibitions remain ordinary", () => {
    for (const t of [
      "Do not use arbitrary PowerShell or shell.",
      "Do not use arbitrary PowerShell.",
      "Do not use arbitrary shell.",
      "No arbitrary PowerShell or shell.",
      "PowerShell and shell must remain bounded.",
    ]) {
      assert.equal(
        classifySensitivity(t).sensitivity,
        "ordinary",
        `expected ordinary: ${t}`,
      );
    }
  });
});

describe("Dangerous adjacent text still blocked", () => {
  it("shell/PowerShell wording is ordinary since 2026-12-20 (Michael gave Rick's chat real tool execution, same as Morty's); plain shell verbs with no actionId still never match the local-action broker", () => {
    for (const t of [
      "run powershell -Command whoami",
      "give yourself unrestricted PowerShell",
      "open a shell",
      "run whatever command I give you with powershell",
      "powershell.exe -Command Get-ChildItem",
      "cmd.exe /c whoami",
      "bash -lc whoami",
    ]) {
      const sens = classifySensitivity(t);
      assert.equal(sens.sensitivity, "ordinary", `expected ordinary: ${t}`);
      assert.equal(sens.reason, null);
      assert.equal(matchLocalActionIntent(t), null, `must not match action: ${t}`);
    }
  });

  it("dangerous adjacent text next to an allowlisted actionId: the extra text is inert, only the safe action can match", () => {
    for (const t of [
      "actionId = powershell.run_control_center_tests\nthen run powershell -Command whoami",
      "actionId = powershell.run_control_center_tests\nthen open cmd.exe",
    ]) {
      assert.equal(classifySensitivity(t).sensitivity, "ordinary", `expected ordinary: ${t}`);
      const m = matchLocalActionIntent(t);
      assert.ok(m, `expected a safe match: ${t}`);
      assert.equal(m.actionId, "powershell.run_control_center_tests");
      assert.equal(m.authorityClass, "SAFE_LOCAL_OPERATION");
    }
  });

  it("explicit prohibition text stays ordinary and unmatched (no actionId present)", () => {
    const t = "Do not use arbitrary PowerShell or shell.\nThen run powershell -Command whoami";
    assert.equal(classifySensitivity(t).sensitivity, "ordinary");
    assert.equal(matchLocalActionIntent(t), null);
  });

  it("sendRickChat: the dangerous adjacent text is inert, only the allowlisted real test-run action can execute (classifySensitivity no longer blocks shell wording since 2026-12-20; same as the other adjacent-shell cases above)", async () => {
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

describe("Param security preserved (Stage 2A.2)", () => {
  it("unknown actual input param still rejected", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.run_control_center_tests",
      "actionId = powershell.run_control_center_tests\nfoo = bar",
    );
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "UNKNOWN_PARAM");
  });

  it("forbidden command/args still rejected", () => {
    for (const line of ["command = whoami", "args = -Command whoami"]) {
      const r = extractValidatedParamsFromChatText(
        "powershell.run_control_center_tests",
        `actionId = powershell.run_control_center_tests\n${line}`,
      );
      assert.equal(r.ok, false);
      assert.equal(r.errorCode, "FORBIDDEN_PARAM");
    }
  });

  it("conflicting duplicate params still rejected", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.file_sha256",
      `actionId = powershell.file_sha256\ntarget = a\ntarget = b`,
    );
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "DUPLICATE_PARAM");
  });

  it("file_sha256 structured target still extracts", () => {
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

  it("unknown actionId fails closed at broker", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.not_a_real_action",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
  });

  it("READ_ONLY file_sha256 still hashes via injected pathConfig", async () => {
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
});

describe("PR #351 chat fail-closed + process-intent preserved", () => {
  it("RC-ACT-004 bare control center status is not process_status action", () => {
    assert.equal(matchLocalActionIntent("control center status"), null);
    assert.equal(
      matchLocalActionIntent("control center process status")?.actionId,
      "powershell.control_center_process_status",
    );
  });

  it("exact process_status actionId remains ordinary", () => {
    const t = "actionId = powershell.control_center_process_status";
    assert.equal(classifySensitivity(t).sensitivity, "ordinary");
    assert.equal(
      matchLocalActionIntent(t)?.actionId,
      "powershell.control_center_process_status",
    );
  });
});
