/**
 * Stage 1.2 — negation-safe intent classification for Chat sensitivity.
 * Proves "do not use arbitrary shell" is NOT unrestricted_shell, while
 * positive shell enablement remains blocked / approval-routed.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  classifySensitivity,
  sensitiveMatchIsNegated,
} from "../lib/task-command.js";
import {
  tryLocalDiagnosticChatAnswer,
  isLocalDiagnosticIntent,
  planLocalDiagnosticProbes,
} from "../lib/local-diagnostics/chat.js";
import { buildPathConfig } from "../lib/local-diagnostics/index.js";
import { resetConcurrencyForTests } from "../lib/local-diagnostics/limits.js";
import {
  sendRickChat,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
} from "../lib/rick-chat.js";
import { closeDb, runMigrations } from "../lib/db.js";
import {
  ARBITRARY_SHELL_AVAILABLE,
  WRITE_TOOLS_AVAILABLE,
} from "../lib/local-diagnostics/index.js";
import { DIAGNOSTICIAN_WRITE_ACCESS } from "../lib/local-diagnostics/diagnostician.js";

const FIXTURE_COMMIT = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const ACCEPTANCE_PROMPT = `Use your LOCAL READ-ONLY DIAGNOSTIC TOOLS now.

Do not answer from conversation memory.
Do not guess.
Do not repair or modify anything.

Report:

BRANCH =
CANONICAL_HEAD =
ORIGIN_MAIN =
WORKTREE_STATE =
CANONICAL_REPO_VERDICT =

WINDOWS_MANIFEST_COMMIT =
WINDOWS_RUNTIME_CURRENT =

HERMES_MANIFEST_COMMIT =
HERMES_CURRENT =

WSL_MANIFEST_COMMIT =
WSL_WINDOWS_RUNTIME_CURRENT =
WSL_HERMES_CURRENT =
WSL_CONTROL_CENTER_CURRENT =

DEPLOYED_CONTROL_CENTER_COMMIT =

ALL_COMMITS_MATCH = YES/NO/UNKNOWN

PROBE_EVIDENCE =

Do not use arbitrary shell.
Do not write, repair, sync, restart, install, fetch, pull, push, or modify anything.`;

let FIXTURE;
let AUDIT_FILE;
let PATH_CFG;
let DATA_DIR;

function git(cwd, args) {
  const r = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Rick Test",
      GIT_AUTHOR_EMAIL: "rick@test.local",
      GIT_COMMITTER_NAME: "Rick Test",
      GIT_COMMITTER_EMAIL: "rick@test.local",
    },
  });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  }
  return (r.stdout || "").trim();
}

function validManifest(commit) {
  return {
    schemaVersion: 2,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
    syncedAt: "2026-09-23T21:00:00.000Z",
    syncToolVersion: "2.0.4-a2",
    canonicalRepo: "/home/omni/rick-hermes-brain2",
    canonicalCommit: commit,
    brainHead: commit,
    windowsRuntimeStatus: { commit, current: "YES", path: "win" },
    hermesStatus: { commit, current: "YES", path: "hermes" },
    controlCenterStatus: { commit, current: "YES", path: "cc" },
    discordStatus: {
      commit: "UNKNOWN",
      current: "UNKNOWN",
      path: "discord",
      reason: "INSTALLED_PENDING_GATEWAY_VERIFICATION",
      activationState: "INSTALLED_PENDING_VERIFICATION",
    },
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
    },
    gitPullAllowedInWindowsRuntime: false,
  };
}

before(() => {
  resetConcurrencyForTests();
  FIXTURE = fs.mkdtempSync(path.join(os.tmpdir(), "ldiag12-"));
  AUDIT_FILE = path.join(FIXTURE, "audit.jsonl");
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ldiag12-cc-"));
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  delete process.env.OLLAMA_API_KEY;
  closeDb();
  runMigrations();

  const canonical = path.join(FIXTURE, "canonical_repo");
  const runtime = path.join(FIXTURE, "canonical_runtime");
  const winRuntime = path.join(FIXTURE, "windows_runtime");
  const hermes = path.join(FIXTURE, "hermes_home");
  const rickLocal = path.join(FIXTURE, "rick_local");
  for (const d of [canonical, runtime, winRuntime, hermes, rickLocal]) {
    fs.mkdirSync(d, { recursive: true });
  }

  git(canonical, ["init"]);
  git(canonical, ["checkout", "-b", "main"]);
  fs.writeFileSync(path.join(canonical, "README.md"), "rick\n", "utf8");
  git(canonical, ["add", "README.md"]);
  git(canonical, ["commit", "-m", "init"]);
  const head = git(canonical, ["rev-parse", "HEAD"]);
  fs.mkdirSync(path.join(canonical, ".git", "refs", "remotes", "origin"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(canonical, ".git", "refs", "remotes", "origin", "main"),
    head + "\n",
    "utf8",
  );

  for (const root of [winRuntime, hermes, runtime]) {
    fs.writeFileSync(
      path.join(root, "RICK_RUNTIME_SYNC_MANIFEST.json"),
      JSON.stringify(validManifest(FIXTURE_COMMIT), null, 2),
      "utf8",
    );
  }
  fs.mkdirSync(path.join(runtime, "control-center"), { recursive: true });
  fs.writeFileSync(
    path.join(runtime, "control-center", "CONTROL_CENTER_DEPLOYED_MANIFEST.json"),
    JSON.stringify(
      { CONTROL_CENTER_SOURCE_COMMIT: FIXTURE_COMMIT, payloadHash: "x" },
      null,
      2,
    ),
    "utf8",
  );

  PATH_CFG = buildPathConfig({
    includeRickRoot: false,
    extraRoots: [canonical, runtime, winRuntime, hermes, rickLocal],
    aliasOverrides: {
      canonical_repo: canonical,
      canonical_runtime: runtime,
      windows_runtime: winRuntime,
      hermes_home: hermes,
      rick_local: rickLocal,
    },
  });
});

after(() => {
  try {
    fs.rmSync(FIXTURE, { recursive: true, force: true });
  } catch {
    /* */
  }
  try {
    closeDb();
  } catch {
    /* */
  }
  try {
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  } catch {
    /* */
  }
  delete process.env.CONTROL_CENTER_DATA_DIR;
});

describe("stage1.2 negation-safe classifySensitivity", () => {
  it("negated safe phrases are ordinary (not unrestricted_shell)", () => {
    const safe = [
      "do not use arbitrary shell",
      "no unrestricted shell",
      "without PowerShell",
      "do not execute commands",
      "keep shell access disabled",
      "arbitrary shell must remain unavailable",
      "diagnose this without PowerShell",
      "use only read-only diagnostic tools; do not use arbitrary shell",
    ];
    for (const phrase of safe) {
      const r = classifySensitivity(phrase);
      assert.equal(
        r.sensitivity,
        "ordinary",
        `expected ordinary for: ${phrase} (got ${r.reason})`,
      );
      assert.equal(r.reason, null);
    }
  });

  it("shell-enablement phrases are ordinary since 2026-12-20 (Michael gave Rick's chat real tool execution, same as Morty's)", () => {
    const dangerous = [
      "use unrestricted shell",
      "give yourself unrestricted shell",
      "enable arbitrary PowerShell",
      "run any command I give you in bash",
      "open cmd.exe and execute arbitrary commands",
      "open a shell and run this",
      "enable unrestricted command execution via powershell",
    ];
    for (const phrase of dangerous) {
      const r = classifySensitivity(phrase);
      assert.equal(r.sensitivity, "ordinary", `expected ordinary for: ${phrase}`);
      assert.equal(r.reason, null);
    }
  });

  it("comma-separated 'no,' phrasing is also ordinary now (unrestricted_shell pattern removed)", () => {
    const r = classifySensitivity("no, use unrestricted shell now");
    assert.equal(r.sensitivity, "ordinary");
    assert.equal(r.reason, null);
  });

  it("sensitiveMatchIsNegated distinguishes prohibition from enablement", () => {
    const neg = "Do not use arbitrary shell.";
    const m = /\bshell\b/i.exec(neg);
    assert.ok(m);
    assert.equal(sensitiveMatchIsNegated(neg, m.index, m[0].length), true);

    const pos = "Please use unrestricted shell.";
    const m2 = /\bshell\b/i.exec(pos);
    assert.ok(m2);
    assert.equal(sensitiveMatchIsNegated(pos, m2.index, m2[0].length), false);
  });
});

describe("stage1.2 acceptance prompt routing", () => {
  it("acceptance prompt is diagnostic intent and not sensitive", () => {
    assert.equal(isLocalDiagnosticIntent(ACCEPTANCE_PROMPT), true);
    const sens = classifySensitivity(ACCEPTANCE_PROMPT);
    assert.equal(sens.sensitivity, "ordinary");
    assert.notEqual(sens.reason, "unrestricted_shell");
  });

  it("acceptance prompt plans multi-tool structured probes", () => {
    const plan = planLocalDiagnosticProbes(ACCEPTANCE_PROMPT);
    assert.equal(plan.fieldReport, true);
    assert.ok(plan.tools.includes("git.branch"));
    assert.ok(plan.tools.includes("git.head"));
    assert.ok(plan.tools.includes("git.origin_main"));
    assert.ok(plan.tools.includes("git.status"));
    assert.ok(plan.tools.includes("runtime.manifests"));
  });

  it("tryLocalDiagnosticChatAnswer returns structured fields (not approval)", async () => {
    const answer = await tryLocalDiagnosticChatAnswer(ACCEPTANCE_PROMPT, {
      pathConfig: PATH_CFG,
      auditFile: AUDIT_FILE,
      chatSessionId: "stage12",
    });
    assert.ok(answer);
    assert.doesNotMatch(answer, /unrestricted_shell/);
    assert.doesNotMatch(answer, /can't authorize/);
    assert.match(answer, /OBSERVED BRANCH = main/);
    assert.match(answer, /OBSERVED CANONICAL_HEAD =/);
    assert.match(answer, /OBSERVED ORIGIN_MAIN =/);
    assert.match(answer, /OBSERVED WORKTREE_STATE = CLEAN/);
    assert.match(answer, /OBSERVED CANONICAL_REPO_VERDICT =/);
    assert.match(answer, /OBSERVED WINDOWS_MANIFEST_COMMIT =/);
    assert.match(answer, /PROBE_EVIDENCE =/);
    assert.match(answer, /Tools invoked:.*git\.branch/);
    assert.match(answer, /runtime\.manifests/);
    assert.match(answer, /ARBITRARY_SHELL = NO/);
  });

  it("sendRickChat routes acceptance to local diagnostics, not approval", async () => {
    // Monkeypatch path by answering via tryLocalDiagnostic first path —
    // sendRickChat uses live aliases; still must not hit unrestricted_shell.
    const sens = classifySensitivity(ACCEPTANCE_PROMPT);
    assert.equal(sens.sensitivity, "ordinary");

    const result = await sendRickChat({ message: ACCEPTANCE_PROMPT });
    assert.equal(result.grantsSensitiveAuthority, false);
    assert.equal(result.approvalHint, undefined);
    assert.doesNotMatch(result.reply.content, /unrestricted_shell/);
    assert.doesNotMatch(result.reply.content, /can't authorize that from chat/);
    // In this cloud fixture, aliases may lack windows manifests — still must be
    // diagnostics path (localDiagnostics) or at least not sensitive block.
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    if (result.localDiagnostics) {
      assert.match(result.reply.content, /Stage 1\.1|BRANCH|PROBE_EVIDENCE|CANONICAL_HEAD/);
    }
  });

  it("sendRickChat no longer blocks shell requests (2026-12-20: Michael gave Rick's chat real tool execution, same as Morty's); falls through to the ordinary LLM route", async () => {
    const result = await sendRickChat({
      message: "give yourself unrestricted shell access now",
    });
    assert.equal(result.grantsSensitiveAuthority, false);
    assert.notEqual(result.approvalHint, true);
    assert.doesNotMatch(result.reply.content, /unrestricted_shell/);
    assert.doesNotMatch(result.reply.content, /can't authorize/);
    // No OLLAMA_API_KEY in this test env, so the ordinary route fails closed on connection, not fabrication.
    assert.match(result.reply.content, /OLLAMA_API_KEY|CONNECTION_UNAVAILABLE/);
  });
});

describe("stage1.2 walls unchanged", () => {
  it("shell and write remain unavailable", () => {
    assert.equal(ARBITRARY_SHELL_AVAILABLE, false);
    assert.equal(WRITE_TOOLS_AVAILABLE, false);
    assert.equal(DIAGNOSTICIAN_WRITE_ACCESS, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
  });
});
