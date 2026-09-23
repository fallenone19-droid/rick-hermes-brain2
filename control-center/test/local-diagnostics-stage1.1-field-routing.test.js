/**
 * Stage 1.1 — structured tool routing + manifest field access via Chat.
 * Proves field-aware multi-tool composition without new authority.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  invokeLocalDiagnosticTool,
  ARBITRARY_SHELL_AVAILABLE,
  WRITE_TOOLS_AVAILABLE,
  buildPathConfig,
  readDiagnosticAuditTail,
} from "../lib/local-diagnostics/index.js";
import { resetConcurrencyForTests } from "../lib/local-diagnostics/limits.js";
import {
  tryLocalDiagnosticChatAnswer,
  isLocalDiagnosticIntent,
  planLocalDiagnosticProbes,
  runStructuredFieldDiagnostic,
  selectStructuredFieldKeys,
} from "../lib/local-diagnostics/chat.js";
import { DIAGNOSTICIAN_WRITE_ACCESS } from "../lib/local-diagnostics/diagnostician.js";
import { CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL } from "../lib/rick-chat.js";

const FIXTURE_COMMIT = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
let FIXTURE;
let AUDIT_FILE;
let PATH_CFG;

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

function validManifest(commit, overrides = {}) {
  return {
    schemaVersion: 2,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
    syncedAt: "2026-09-23T20:00:00.000Z",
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
    ...overrides,
  };
}

const ACCEPTANCE_REQUEST = `Use your LOCAL READ-ONLY DIAGNOSTIC TOOLS.

Report:

BRANCH =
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

PROBE_EVIDENCE =`;

before(() => {
  resetConcurrencyForTests();
  FIXTURE = fs.mkdtempSync(path.join(os.tmpdir(), "ldiag11-"));
  AUDIT_FILE = path.join(FIXTURE, "audit.jsonl");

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

  fs.writeFileSync(
    path.join(winRuntime, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify(validManifest(FIXTURE_COMMIT), null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(hermes, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify(validManifest(FIXTURE_COMMIT), null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(runtime, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify(validManifest(FIXTURE_COMMIT), null, 2),
    "utf8",
  );
  fs.mkdirSync(path.join(runtime, "control-center"), { recursive: true });
  fs.writeFileSync(
    path.join(runtime, "control-center", "CONTROL_CENTER_DEPLOYED_MANIFEST.json"),
    JSON.stringify(
      {
        CONTROL_CENTER_SOURCE_COMMIT: FIXTURE_COMMIT,
        payloadHash: "abc123",
      },
      null,
      2,
    ),
    "utf8",
  );
  fs.writeFileSync(
    path.join(canonical, ".env"),
    "OPENAI_API_KEY=sk-secretvalue1234567890abcdef\n",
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
});

function chatOpts() {
  return {
    pathConfig: PATH_CFG,
    auditFile: AUDIT_FILE,
    chatSessionId: "stage11_chat",
  };
}

describe("stage1.1 planner routing", () => {
  it("detects acceptance case as diagnostic intent", () => {
    assert.equal(isLocalDiagnosticIntent(ACCEPTANCE_REQUEST), true);
  });

  it("plans git.branch + runtime.manifests for multi-field request", () => {
    const plan = planLocalDiagnosticProbes(ACCEPTANCE_REQUEST);
    assert.equal(plan.fieldReport, true);
    assert.equal(plan.genericAcceptance, false);
    assert.equal(plan.gitBranch, true);
    assert.equal(plan.runtimeManifests, true);
    assert.ok(plan.tools.includes("git.branch"));
    assert.ok(plan.tools.includes("runtime.manifests"));
    assert.ok(plan.tools.length >= 2);
  });

  it("branch-only request plans git.branch", () => {
    const plan = planLocalDiagnosticProbes(
      "Use local diagnostic tools. What is my current BRANCH via git.branch?",
    );
    assert.equal(plan.fieldReport, true);
    assert.equal(plan.gitBranch, true);
    assert.ok(plan.tools.includes("git.branch"));
  });
});

describe("stage1.1 field routing via Chat", () => {
  it("1. branch request invokes git.branch and returns OBSERVED branch", async () => {
    const before = readDiagnosticAuditTail(500, { auditFile: AUDIT_FILE }).length;
    const answer = await tryLocalDiagnosticChatAnswer(
      "LOCAL READ-ONLY DIAGNOSTIC: report BRANCH via git.branch",
      chatOpts(),
    );
    assert.ok(answer);
    assert.match(answer, /OBSERVED BRANCH = main/);
    assert.match(answer, /git\.branch/);
    assert.doesNotMatch(answer, /freshness=UNKNOWN/);
    const after = readDiagnosticAuditTail(500, { auditFile: AUDIT_FILE });
    const newEntries = after.slice(before);
    assert.ok(
      newEntries.some((e) => e.toolName === "git.branch"),
      "expected git.branch audit entry",
    );
  });

  it("2. manifest canonicalCommit can be returned", async () => {
    const answer = await tryLocalDiagnosticChatAnswer(
      "LOCAL READ-ONLY DIAGNOSTIC: report WINDOWS_MANIFEST_COMMIT = and HERMES_MANIFEST_COMMIT = and WSL_MANIFEST_COMMIT =",
      chatOpts(),
    );
    assert.match(answer, new RegExp(`OBSERVED WINDOWS_MANIFEST_COMMIT = ${FIXTURE_COMMIT}`));
    assert.match(answer, new RegExp(`OBSERVED HERMES_MANIFEST_COMMIT = ${FIXTURE_COMMIT}`));
    assert.match(answer, new RegExp(`OBSERVED WSL_MANIFEST_COMMIT = ${FIXTURE_COMMIT}`));
  });

  it("3. windowsRuntimeStatus.current can be returned", async () => {
    const answer = await tryLocalDiagnosticChatAnswer(
      "LOCAL READ-ONLY DIAGNOSTIC: actual windowsRuntimeStatus.current as WINDOWS_RUNTIME_CURRENT =",
      chatOpts(),
    );
    assert.match(answer, /OBSERVED WINDOWS_RUNTIME_CURRENT = YES/);
  });

  it("4. hermesStatus.current can be returned", async () => {
    const answer = await tryLocalDiagnosticChatAnswer(
      "LOCAL READ-ONLY DIAGNOSTIC: actual hermesStatus.current as HERMES_CURRENT =",
      chatOpts(),
    );
    assert.match(answer, /OBSERVED HERMES_CURRENT = YES/);
  });

  it("5. controlCenterStatus.current can be returned", async () => {
    const answer = await tryLocalDiagnosticChatAnswer(
      "LOCAL READ-ONLY DIAGNOSTIC: actual controlCenterStatus.current as WSL_CONTROL_CENTER_CURRENT =",
      chatOpts(),
    );
    assert.match(answer, /OBSERVED WSL_CONTROL_CENTER_CURRENT = YES/);
  });

  it("6. deployed Control Center source commit can be returned", async () => {
    const answer = await tryLocalDiagnosticChatAnswer(
      "LOCAL READ-ONLY DIAGNOSTIC: DEPLOYED_CONTROL_CENTER_COMMIT = CONTROL_CENTER_SOURCE_COMMIT",
      chatOpts(),
    );
    assert.match(
      answer,
      new RegExp(`OBSERVED DEPLOYED_CONTROL_CENTER_COMMIT = ${FIXTURE_COMMIT}`),
    );
  });

  it("7. multi-tool request invokes multiple structured probes", async () => {
    const before = readDiagnosticAuditTail(500, { auditFile: AUDIT_FILE }).length;
    const answer = await tryLocalDiagnosticChatAnswer(ACCEPTANCE_REQUEST, chatOpts());
    assert.ok(answer);
    assert.match(answer, /Tools invoked:.*git\.branch/);
    assert.match(answer, /Tools invoked:.*runtime\.manifests/);
    assert.match(answer, /OBSERVED BRANCH = main/);
    assert.match(answer, new RegExp(`OBSERVED WINDOWS_MANIFEST_COMMIT = ${FIXTURE_COMMIT}`));
    assert.match(answer, /OBSERVED WINDOWS_RUNTIME_CURRENT = YES/);
    assert.match(answer, new RegExp(`OBSERVED HERMES_MANIFEST_COMMIT = ${FIXTURE_COMMIT}`));
    assert.match(answer, /OBSERVED HERMES_CURRENT = YES/);
    assert.match(answer, new RegExp(`OBSERVED WSL_MANIFEST_COMMIT = ${FIXTURE_COMMIT}`));
    assert.match(answer, /OBSERVED WSL_WINDOWS_RUNTIME_CURRENT = YES/);
    assert.match(answer, /OBSERVED WSL_HERMES_CURRENT = YES/);
    assert.match(answer, /OBSERVED WSL_CONTROL_CENTER_CURRENT = YES/);
    assert.match(
      answer,
      new RegExp(`OBSERVED DEPLOYED_CONTROL_CENTER_COMMIT = ${FIXTURE_COMMIT}`),
    );
    assert.match(answer, /OBSERVED ALL_COMMITS_MATCH = YES/);
    // Must NOT collapse to Stage 1 presence/freshness-only canned summary
    assert.doesNotMatch(
      answer,
      /windows_runtime_manifest: present=YES freshness=UNKNOWN/,
    );
    const after = readDiagnosticAuditTail(500, { auditFile: AUDIT_FILE });
    const newEntries = after.slice(before);
    const tools = new Set(newEntries.map((e) => e.toolName));
    assert.ok(tools.has("git.branch"));
    assert.ok(tools.has("runtime.manifests"));
    assert.ok(tools.size >= 2);
  });

  it("8. evidence IDs returned", async () => {
    const answer = await tryLocalDiagnosticChatAnswer(ACCEPTANCE_REQUEST, chatOpts());
    assert.match(answer, /PROBE_EVIDENCE = .*git\.branch=ldiag_/);
    assert.match(answer, /runtime\.manifests=ldiag_/);
  });

  it("9. missing field becomes UNKNOWN/BLOCKED, not invented", async () => {
    // Remove windows manifest so WINDOWS_* fields cannot be OBSERVED
    const winPath = path.join(
      PATH_CFG.aliases.windows_runtime,
      "RICK_RUNTIME_SYNC_MANIFEST.json",
    );
    const backup = fs.readFileSync(winPath, "utf8");
    fs.unlinkSync(winPath);
    try {
      const answer = await tryLocalDiagnosticChatAnswer(
        "LOCAL READ-ONLY DIAGNOSTIC TOOLS. WINDOWS_MANIFEST_COMMIT = WINDOWS_RUNTIME_CURRENT =",
        chatOpts(),
      );
      assert.match(answer, /UNKNOWN WINDOWS_MANIFEST_COMMIT = UNKNOWN/);
      assert.match(answer, /UNKNOWN WINDOWS_RUNTIME_CURRENT = UNKNOWN/);
      assert.doesNotMatch(answer, new RegExp(`WINDOWS_MANIFEST_COMMIT = ${FIXTURE_COMMIT}`));
      assert.doesNotMatch(answer, /OBSERVED WINDOWS_MANIFEST_COMMIT/);
    } finally {
      fs.writeFileSync(winPath, backup, "utf8");
    }
  });

  it("10. .env still denied", async () => {
    const r = await invokeLocalDiagnosticTool({
      tool: "filesystem.read_text",
      input: { target: "canonical_repo", relative: ".env" },
      pathConfig: PATH_CFG,
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "SECRET_FILE_DENIED");
    assert.equal(JSON.stringify(r).includes("sk-secretvalue"), false);
  });

  it("11. arbitrary shell still denied", async () => {
    const r = await invokeLocalDiagnosticTool({
      tool: "shell",
      input: { command: "ls -la" },
      pathConfig: PATH_CFG,
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(ARBITRARY_SHELL_AVAILABLE, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(WRITE_TOOLS_AVAILABLE, false);
    assert.equal(DIAGNOSTICIAN_WRITE_ACCESS, false);
  });

  it("12. path traversal still denied", async () => {
    const r = await invokeLocalDiagnosticTool({
      tool: "filesystem.read_text",
      input: {
        target: "canonical_repo",
        relative: "../outside_docs/personal.txt",
      },
      pathConfig: PATH_CFG,
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "PATH_TRAVERSAL_DENIED");
  });
});

describe("stage1.1 structured diagnostic unit helpers", () => {
  it("selectStructuredFieldKeys covers acceptance labels", () => {
    const keys = selectStructuredFieldKeys(ACCEPTANCE_REQUEST);
    assert.ok(keys.includes("BRANCH"));
    assert.ok(keys.includes("WINDOWS_MANIFEST_COMMIT"));
    assert.ok(keys.includes("DEPLOYED_CONTROL_CENTER_COMMIT"));
    assert.ok(keys.includes("ALL_COMMITS_MATCH"));
  });

  it("runStructuredFieldDiagnostic binds evidence per tool", async () => {
    const plan = planLocalDiagnosticProbes(ACCEPTANCE_REQUEST);
    const report = await runStructuredFieldDiagnostic(plan, chatOpts());
    assert.ok(report.invokedTools.includes("git.branch"));
    assert.ok(report.invokedTools.includes("runtime.manifests"));
    assert.equal(report.fields.BRANCH.kind, "OBSERVED");
    assert.equal(report.fields.BRANCH.value, "main");
    assert.equal(report.fields.WINDOWS_MANIFEST_COMMIT.value, FIXTURE_COMMIT);
    assert.equal(report.fields.ALL_COMMITS_MATCH.value, "YES");
    assert.match(report.evidence["git.branch"], /^ldiag_/);
    assert.match(report.evidence["runtime.manifests"], /^ldiag_/);
  });
});
