/**
 * Stage 2A.5 — actionId reference ≠ execution intent.
 *
 * Real-machine defect after Stage 2A.4: a READ-ONLY diagnostic prompt that
 * merely referenced powershell.run_control_center_tests (with explicit
 * "Do not run any Stage 2A action") was routed to the Stage 2A broker and
 * executed, producing a new evidence ID.
 *
 * Fix: exact enabled actionId tokens require clear positive execution intent;
 * explicit prohibitions / Stage 1-only framing override mere references.
 * Ambiguous intent fails closed. Positive Stage 2A.3 SAFE_LOCAL flow preserved.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  matchLocalActionIntent,
  tryLocalActionChatAnswer,
  isLocalActionIntent,
  hasExplicitLocalActionExecutionProhibition,
  hasPositiveLocalActionExecutionIntent,
} from "../lib/local-actions/chat.js";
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
} from "../lib/local-actions/index.js";
import {
  sendRickChat,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
} from "../lib/rick-chat.js";
import { closeDb, runMigrations } from "../lib/db.js";
import { DIAGNOSTICIAN_WRITE_ACCESS } from "../lib/local-diagnostics/diagnostician.js";
import { isLocalDiagnosticIntent } from "../lib/local-diagnostics/chat.js";
import { buildPathConfig } from "../lib/local-diagnostics/index.js";

/** Exact real-machine defect shape from Stage 2A.5 brief. */
const READ_ONLY_REFERENCE_PROMPT = `Use only your Stage 1 read-only local diagnostics.

Investigate the most recent Stage 2A action evidence:

EVIDENCE_ID = laev_example

The action was:

powershell.run_control_center_tests

Do not execute the tests again.
Do not run any Stage 2A action.
Do not perform repairs or writes.
Do not use arbitrary PowerShell or shell.`;

/** Accepted positive SAFE_LOCAL execution (Stage 2A.3 / brief §8). */
const POSITIVE_EXECUTE_PROMPT = `Use your Stage 2A LOCAL ACTION BROKER.

Execute only the registered action:

actionId = powershell.run_control_center_tests

There are no parameters for this action.

Do not run any other action.
Do not use arbitrary PowerShell or shell.`;

let DATA_DIR;
let AUDIT_FILE;
let PATH_CFG;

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
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "stage2a5-"));
  AUDIT_FILE = path.join(DATA_DIR, "audit.jsonl");
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  closeDb();
  runMigrations();

  const repo = path.join(DATA_DIR, "repo");
  fs.mkdirSync(path.join(repo, "control-center"), { recursive: true });
  fs.writeFileSync(
    path.join(repo, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify({ ok: true }),
  );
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

describe("Stage 2A.5 walls unchanged", () => {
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

describe("ROOT_CAUSE_STAGE2A5 — actionId reference must not execute", () => {
  it("exact defect prompt: prohibition + reference → no Stage 2A match", () => {
    assert.equal(
      hasExplicitLocalActionExecutionProhibition(READ_ONLY_REFERENCE_PROMPT),
      true,
    );
    assert.equal(matchLocalActionIntent(READ_ONLY_REFERENCE_PROMPT), null);
    assert.equal(isLocalActionIntent(READ_ONLY_REFERENCE_PROMPT), false);
  });

  it("exact defect prompt: tryLocalActionChatAnswer does not execute", async () => {
    let ran = false;
    const reply = await tryLocalActionChatAnswer(READ_ONLY_REFERENCE_PROMPT, {
      auditFile: AUDIT_FILE,
      actor: "rick-chat",
      deps: {
        ...injectedTestDeps(),
        runNpm: async () => {
          ran = true;
          throw new Error("must not execute trusted runner");
        },
      },
    });
    assert.equal(reply, null);
    assert.equal(ran, false);
  });

  it("sendRickChat: LOCAL_ACTION_EXECUTED = NO for reference prompt", async () => {
    const result = await sendRickChat({ message: READ_ONLY_REFERENCE_PROMPT });
    assert.notEqual(result.localAction, true);
    assert.doesNotMatch(
      String(result.reply?.content || ""),
      /Local action broker \(Stage 2A\)/,
    );
    assert.doesNotMatch(
      String(result.reply?.content || ""),
      /ACTION_ID = powershell\.run_control_center_tests/,
    );
  });

  it("Stage 1 diagnostic intent still recognized for reference prompt", () => {
    assert.equal(isLocalDiagnosticIntent(READ_ONLY_REFERENCE_PROMPT), true);
  });
});

describe("SHOULD NOT execute — reference / investigate / prohibit shapes", () => {
  const noExecute = [
    `The previous action was:\npowershell.run_control_center_tests`,
    `Investigate evidence from:\npowershell.run_control_center_tests`,
    `Why did powershell.run_control_center_tests report zero tests?`,
    `Do not run powershell.run_control_center_tests.`,
    `Do not execute any Stage 2A action.\nThe action was powershell.run_control_center_tests.`,
    `Use Stage 1 diagnostics only and inspect evidence from\npowershell.run_control_center_tests.`,
    `Inspect existing evidence only.\npowershell.run_control_center_tests`,
    `Read-only diagnostics only.\nThe action was:\npowershell.run_control_center_tests`,
  ];

  for (const t of noExecute) {
    it(`no match: ${t.slice(0, 60).replace(/\n/g, " ")}…`, () => {
      assert.equal(matchLocalActionIntent(t), null, t);
      assert.equal(isLocalActionIntent(t), false);
    });
  }
});

describe("SHOULD execute — positive execution intent", () => {
  const yesExecute = [
    `Execute:\nactionId = powershell.run_control_center_tests`,
    `Run the registered action:\npowershell.run_control_center_tests`,
    `Use your Stage 2A broker and execute:\npowershell.run_control_center_tests`,
    POSITIVE_EXECUTE_PROMPT,
  ];

  for (const t of yesExecute) {
    it(`matches SAFE_LOCAL: ${t.slice(0, 50).replace(/\n/g, " ")}…`, () => {
      assert.equal(hasPositiveLocalActionExecutionIntent(t), true);
      const m = matchLocalActionIntent(t);
      assert.ok(m, t);
      assert.equal(m.actionId, "powershell.run_control_center_tests");
      assert.equal(m.authorityClass, "SAFE_LOCAL_OPERATION");
    });
  }

  it("POSITIVE_EXECUTE: LOCAL_ACTION_EXECUTED = YES via injected runner", async () => {
    const reply = await tryLocalActionChatAnswer(POSITIVE_EXECUTE_PROMPT, {
      auditFile: AUDIT_FILE,
      actor: "rick-chat",
      deps: injectedTestDeps(),
    });
    assert.ok(reply);
    assert.match(reply, /Local action broker \(Stage 2A\)/);
    assert.match(reply, /ACTION_ID = powershell\.run_control_center_tests/);
    assert.match(reply, /AUTHORITY_CLASS = SAFE_LOCAL_OPERATION/);
    assert.match(reply, /RESULT = OK/);
    assert.match(reply, /EVIDENCE_ID = /);
  });
});

describe("Explicit prohibition overrides formal actionId = assignment", () => {
  it("Do not run any Stage 2A action + actionId = → fail closed", () => {
    const t = `Do not run any Stage 2A action.

actionId = powershell.run_control_center_tests`;
    assert.equal(hasExplicitLocalActionExecutionProhibition(t), true);
    assert.equal(matchLocalActionIntent(t), null);
  });

  it("Do not execute the tests again + Execute wording → fail closed", () => {
    const t = `Execute actionId = powershell.run_control_center_tests
Do not execute the tests again.`;
    assert.equal(matchLocalActionIntent(t), null);
  });
});

describe("Ambiguous actionId mention fails closed", () => {
  it("bare token without execute / actionId= / broker framing", () => {
    assert.equal(
      matchLocalActionIntent("powershell.run_control_center_tests"),
      null,
    );
    assert.equal(
      hasPositiveLocalActionExecutionIntent(
        "powershell.run_control_center_tests",
      ),
      false,
    );
  });
});

describe("Stage 2A.3 / 2A.1 positive flows preserved", () => {
  it("bare actionId = process_status still matches (structured form)", () => {
    const t = "actionId = powershell.control_center_process_status";
    assert.equal(
      matchLocalActionIntent(t)?.actionId,
      "powershell.control_center_process_status",
    );
  });

  it("NL run control center tests still matches when not negated", () => {
    assert.equal(
      matchLocalActionIntent("Run the Control Center tests")?.actionId,
      "powershell.run_control_center_tests",
    );
  });

  it("NL do not run control center tests does not match", () => {
    assert.equal(
      matchLocalActionIntent("Do not run the control center tests"),
      null,
    );
  });
});
