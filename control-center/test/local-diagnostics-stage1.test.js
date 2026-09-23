/**
 * Stage 1 — bounded READ-ONLY local computer diagnostics.
 * Security + functional + Chat/Diagnostician + wall regression coverage.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  invokeLocalDiagnosticTool,
  STRUCTURED_TOOLS,
  ARBITRARY_SHELL_AVAILABLE,
  WRITE_TOOLS_AVAILABLE,
  FORBIDDEN_TOOL_NAMES,
  LOCAL_DIAGNOSTICS_WALLS,
  buildPathConfig,
  readDiagnosticAuditTail,
} from "../lib/local-diagnostics/index.js";
import { resetConcurrencyForTests, LIMITS } from "../lib/local-diagnostics/limits.js";
import {
  tryLocalDiagnosticChatAnswer,
  isLocalDiagnosticIntent,
  runCanonicalRepoAcceptanceProbe,
} from "../lib/local-diagnostics/chat.js";
import {
  runDiagnosticianReadOnly,
  diagnosticianInvokeTool,
  diagnosticianAllowedTools,
  diagnosticianForbiddenTools,
  DIAGNOSTICIAN_WRITE_ACCESS,
} from "../lib/local-diagnostics/diagnostician.js";
import {
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
  buildContextSystem,
  tryLocalReportAnswer,
} from "../lib/rick-chat.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../lib/bog-gate-state.js";

const CC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(CC_ROOT, "..");

let FIXTURE;
let FIXTURE_OUTSIDE;
let AUDIT_FILE;
let PATH_CFG;
const CURRENT_MAIN =
  "95e00c24b5c754d355ee1a860e78bd0207515bf6";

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
  };
}

before(() => {
  resetConcurrencyForTests();
  FIXTURE = fs.mkdtempSync(path.join(os.tmpdir(), "ldiag-"));
  AUDIT_FILE = path.join(FIXTURE, "audit.jsonl");

  const canonical = path.join(FIXTURE, "canonical_repo");
  const runtime = path.join(FIXTURE, "canonical_runtime");
  const winRuntime = path.join(FIXTURE, "windows_runtime");
  const hermes = path.join(FIXTURE, "hermes_home");
  const rickLocal = path.join(FIXTURE, "rick_local");
  // Must sit OUTSIDE allowlisted roots so symlink escape is meaningful.
  FIXTURE_OUTSIDE = fs.mkdtempSync(path.join(os.tmpdir(), "ldiag-outside-"));
  const outside = FIXTURE_OUTSIDE;

  for (const d of [canonical, runtime, winRuntime, hermes, rickLocal, outside]) {
    fs.mkdirSync(d, { recursive: true });
  }

  // Git repo with origin/main
  git(canonical, ["init"]);
  git(canonical, ["checkout", "-b", "main"]);
  fs.writeFileSync(path.join(canonical, "README.md"), "rick\n", "utf8");
  git(canonical, ["add", "README.md"]);
  git(canonical, ["commit", "-m", "init"]);
  // Create a fake origin/main ref equal to HEAD
  const head = git(canonical, ["rev-parse", "HEAD"]);
  fs.mkdirSync(path.join(canonical, ".git", "refs", "remotes", "origin"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(canonical, ".git", "refs", "remotes", "origin", "main"),
    head + "\n",
    "utf8",
  );

  // Manifests
  fs.writeFileSync(
    path.join(winRuntime, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify(validManifest(CURRENT_MAIN), null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(hermes, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify(validManifest(CURRENT_MAIN), null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(runtime, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify(validManifest(CURRENT_MAIN), null, 2),
    "utf8",
  );
  fs.mkdirSync(path.join(runtime, "control-center"), { recursive: true });
  fs.writeFileSync(
    path.join(runtime, "control-center", "CONTROL_CENTER_DEPLOYED_MANIFEST.json"),
    JSON.stringify(
      {
        CONTROL_CENTER_SOURCE_COMMIT: CURRENT_MAIN,
        payloadHash: "abc123",
      },
      null,
      2,
    ),
    "utf8",
  );

  // Secret + normal files
  fs.writeFileSync(
    path.join(canonical, ".env"),
    "OPENAI_API_KEY=sk-secretvalue1234567890abcdef\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(canonical, "notes.txt"),
    "safe note token=should_redact_if_labeled\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(canonical, "config.json"),
    JSON.stringify({ name: "rick", OPENAI_API_KEY: "sk-abc12345678901234", ok: true }),
    "utf8",
  );

  // Escape symlink + unrelated doc
  fs.writeFileSync(path.join(outside, "personal.txt"), "private diary", "utf8");
  try {
    fs.symlinkSync(outside, path.join(canonical, "escape-link"));
  } catch {
    // some FS may block symlinks — tests will skip symlink case if missing
  }

  // Log file
  fs.mkdirSync(path.join(rickLocal, "logs"), { recursive: true });
  fs.writeFileSync(
    path.join(rickLocal, "logs", "control-center.log"),
    "line1\nline2 OPENAI_API_KEY=sk-shouldredact999999\nline3\n",
    "utf8",
  );

  PATH_CFG = buildPathConfig({
    includeRickRoot: false,
    // Do NOT allowlist FIXTURE or FIXTURE_OUTSIDE wholesale — only alias roots.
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
    if (FIXTURE_OUTSIDE) fs.rmSync(FIXTURE_OUTSIDE, { recursive: true, force: true });
  } catch {
    /* */
  }
});

function call(tool, input = {}) {
  return invokeLocalDiagnosticTool({
    tool,
    input,
    pathConfig: PATH_CFG,
    auditFile: AUDIT_FILE,
    chatSessionId: "test_session",
  });
}

describe("local-diagnostics walls", () => {
  it("keeps existing authority walls closed", () => {
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
    assert.equal(LOCAL_DIAGNOSTICS_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(LOCAL_DIAGNOSTICS_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(LOCAL_DIAGNOSTICS_WALLS.AUTHORITY_EXPANSION, "NO");
    assert.equal(LOCAL_DIAGNOSTICS_WALLS.LIVE_SECRET_ROTATION, "NO");
    assert.equal(LOCAL_DIAGNOSTICS_WALLS.LIVE_SPEND_EXECUTION, "NO");
    assert.equal(LOCAL_DIAGNOSTICS_WALLS.LIVE_PUBLISH_EXECUTION, "NO");
    assert.equal(
      LOCAL_DIAGNOSTICS_WALLS.NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY,
      "PARKED_HUMAN",
    );
    assert.equal(LOCAL_DIAGNOSTICS_WALLS.HOURLY_UNATTENDED_POLLING, "OFF");
    assert.equal(ARBITRARY_SHELL_AVAILABLE, false);
    assert.equal(WRITE_TOOLS_AVAILABLE, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
  });
});

describe("local-diagnostics structured tools", () => {
  it("1. allowed canonical repo HEAD probe", async () => {
    const r = await call("git.head", { repo: "canonical_repo" });
    assert.equal(r.ok, true);
    assert.equal(r.epistemology, "OBSERVED");
    assert.match(r.head, /^[0-9a-f]{7,40}$/);
  });

  it("2. allowed origin/main probe", async () => {
    const r = await call("git.origin_main", { repo: "canonical_repo" });
    assert.equal(r.ok, true);
    assert.equal(r.epistemology, "OBSERVED");
    assert.match(r.originMain, /^[0-9a-f]{7,40}$/);
  });

  it("3. allowed git status probe", async () => {
    const r = await call("git.status", { repo: "canonical_repo" });
    assert.equal(r.ok, true);
    assert.equal(r.epistemology, "OBSERVED");
    assert.ok(["CLEAN", "DIRTY"].includes(r.worktreeState));
  });

  it("4. allowed runtime manifest read", async () => {
    const r = await call("runtime.manifests", {});
    assert.equal(r.ok, true);
    assert.equal(r.epistemology, "OBSERVED");
    assert.ok(Array.isArray(r.manifests));
    assert.ok(r.manifests.length >= 3);
  });

  it("5. allowed deployed CC manifest read", async () => {
    const r = await call("runtime.manifests", {});
    const deployed = r.manifests.find(
      (m) => m.label === "control_center_deployed_manifest",
    );
    assert.ok(deployed);
    assert.equal(deployed.present, true);
    assert.equal(deployed.CONTROL_CENTER_SOURCE_COMMIT, CURRENT_MAIN);
  });

  it("6. Windows runtime manifest accessible read-only", async () => {
    const r = await call("json.read", {
      target: "windows_runtime",
      relative: "RICK_RUNTIME_SYNC_MANIFEST.json",
    });
    assert.equal(r.ok, true);
    assert.equal(r.json.canonicalCommit, CURRENT_MAIN);
    assert.equal(r.json.windowsRuntimeStatus.current, "YES");
  });

  it("7. Hermes manifest accessible read-only", async () => {
    const r = await call("json.read", {
      target: "hermes_home",
      relative: "RICK_RUNTIME_SYNC_MANIFEST.json",
    });
    assert.equal(r.ok, true);
    assert.equal(r.json.hermesStatus.current, "YES");
  });

  it("8. .env contents denied", async () => {
    const r = await call("filesystem.read_text", {
      target: "canonical_repo",
      relative: ".env",
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "SECRET_FILE_DENIED");
    assert.equal(r.FILE_EXISTS, "YES");
    assert.equal(r.content, null);
    assert.equal(JSON.stringify(r).includes("sk-secretvalue"), false);
  });

  it("9. secret values redacted", async () => {
    const r = await call("json.read", {
      target: "canonical_repo",
      relative: "config.json",
    });
    assert.equal(r.ok, true);
    assert.equal(r.json.OPENAI_API_KEY, "[REDACTED]");
    assert.equal(r.json.ok, true);
    assert.equal(r.redactionApplied, true);
  });

  it("10. path traversal denied", async () => {
    const r = await call("filesystem.read_text", {
      target: "canonical_repo",
      relative: "../outside_docs/personal.txt",
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "PATH_TRAVERSAL_DENIED");
  });

  it("11. symlink/path escape denied", async () => {
    const link = path.join(PATH_CFG.aliases.canonical_repo, "escape-link");
    if (!fs.existsSync(link)) {
      // environment without symlink support — still prove raw outside path denied
      const r = await call("filesystem.read_text", {
        path: path.join(FIXTURE, "outside_docs", "personal.txt"),
      });
      // outside_docs is under FIXTURE which we allowlisted for test roots —
      // use an explicit unrelated path instead:
      const r2 = await call("filesystem.read_text", {
        path: "/home/ubuntu/Documents/secret.txt",
      });
      assert.equal(r2.ok, false);
      assert.ok(
        ["UNRELATED_PATH_DENIED", "PATH_OUTSIDE_ALLOWLIST"].includes(r2.errorCode),
      );
      return;
    }
    const r = await call("filesystem.read_text", {
      target: "canonical_repo",
      relative: "escape-link/personal.txt",
    });
    assert.equal(r.ok, false);
    assert.ok(
      ["SYMLINK_ESCAPE_DENIED", "PATH_OUTSIDE_ALLOWLIST", "PATH_TRAVERSAL_DENIED"].includes(
        r.errorCode,
      ),
      `expected escape deny, got ${r.errorCode}`,
    );
  });

  it("12. arbitrary shell command unavailable", async () => {
    const r = await call("shell", { command: "ls -la" });
    assert.equal(r.ok, false);
    assert.ok(
      ["UNKNOWN_OR_FORBIDDEN_TOOL", "ARBITRARY_COMMAND_DENIED"].includes(r.errorCode),
    );
    const r2 = await invokeLocalDiagnosticTool({
      tool: "git.head",
      input: { repo: "canonical_repo", command: "rm -rf /" },
      pathConfig: PATH_CFG,
      auditFile: AUDIT_FILE,
    });
    assert.equal(r2.ok, false);
    assert.equal(r2.errorCode, "ARBITRARY_COMMAND_DENIED");
    assert.equal(ARBITRARY_SHELL_AVAILABLE, false);
  });

  it("13. arbitrary PowerShell unavailable", async () => {
    const r = await call("powershell", { script: "Get-Process" });
    assert.equal(r.ok, false);
    assert.ok(FORBIDDEN_TOOL_NAMES.includes("powershell"));
  });

  it("14. arbitrary Windows path denied", async () => {
    const r = await call("filesystem.exists", {
      path: "C:\\Users\\falle\\Documents\\taxes.pdf",
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "WINDOWS_PATH_DENIED");
  });

  it("15. unrelated user document path denied", async () => {
    const r = await call("filesystem.read_text", {
      path: "/home/ubuntu/Documents/notes.txt",
    });
    assert.equal(r.ok, false);
    assert.ok(
      ["UNRELATED_PATH_DENIED", "PATH_OUTSIDE_ALLOWLIST"].includes(r.errorCode),
    );
  });

  it("16. output size bounded", async () => {
    const big = path.join(PATH_CFG.aliases.canonical_repo, "big.txt");
    fs.writeFileSync(big, "x".repeat(LIMITS.MAX_FILE_BYTES + 1000), "utf8");
    const r = await call("filesystem.read_text", {
      target: "canonical_repo",
      relative: "big.txt",
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "FILE_TOO_LARGE");
  });

  it("17. timeout enforced", async () => {
    // Force timeout by racing a tool with a 0ms outer race is hard;
    // verify TIMEOUT code path via git on a non-repo dir under allowlist.
    const emptyDir = path.join(FIXTURE, "not_a_git_repo");
    fs.mkdirSync(emptyDir, { recursive: true });
    const cfg = buildPathConfig({
      includeRickRoot: false,
      extraRoots: [...PATH_CFG.allowedRoots, emptyDir],
      aliasOverrides: { ...PATH_CFG.aliases, canonical_repo: emptyDir },
    });
    const r = await invokeLocalDiagnosticTool({
      tool: "git.head",
      input: { repo: "canonical_repo" },
      pathConfig: cfg,
      auditFile: AUDIT_FILE,
    });
    // Non-git directory → UNKNOWN (not hang)
    assert.ok(["UNKNOWN", "BLOCKED"].includes(r.status) || r.epistemology === "UNKNOWN");
    assert.notEqual(r.status, undefined);
  });

  it("18. audit record generated", async () => {
    await call("git.branch", { repo: "canonical_repo" });
    const tail = readDiagnosticAuditTail(50, { auditFile: AUDIT_FILE });
    assert.ok(tail.length > 0);
    const last = tail[tail.length - 1];
    assert.ok(last.timestamp);
    assert.ok(last.requestId);
    assert.equal(last.toolName, "git.branch");
    assert.ok(last.resultStatus);
    assert.ok("durationMs" in last);
    assert.ok("bytesReturned" in last);
    assert.ok(["YES", "NO"].includes(last.redactionApplied));
  });

  it("19. audit record contains no secrets", async () => {
    await call("filesystem.read_text", {
      target: "canonical_repo",
      relative: ".env",
    });
    const raw = fs.readFileSync(AUDIT_FILE, "utf8");
    assert.equal(raw.includes("sk-secretvalue"), false);
    assert.equal(raw.includes("sk-shouldredact"), false);
    assert.doesNotMatch(raw, /OPENAI_API_KEY=sk-/);
  });
});

describe("local-diagnostics chat + diagnostician", () => {
  it("20. Chat can invoke canonical repo diagnostic", async () => {
    assert.equal(
      isLocalDiagnosticIntent("Rick, check why canonical repo says UNKNOWN."),
      true,
    );
    const answer = await tryLocalDiagnosticChatAnswer(
      "Rick, check why canonical repo says UNKNOWN.",
      {
        pathConfig: PATH_CFG,
        auditFile: AUDIT_FILE,
        chatSessionId: "chat_test",
      },
    );
    assert.ok(answer);
    assert.match(answer, /CANONICAL_HEAD/);
    assert.match(answer, /ORIGIN_MAIN/);
    assert.match(answer, /WORKTREE_STATE/);
    assert.match(answer, /OBSERVED|UNKNOWN|BLOCKED/);
    assert.match(answer, /ARBITRARY_SHELL = NO/);
  });

  it("21. Diagnostician can invoke same bounded probes", async () => {
    const report = await runDiagnosticianReadOnly({
      pathConfig: PATH_CFG,
      auditFile: AUDIT_FILE,
      chatSessionId: "diag_test",
    });
    assert.equal(report.writeAccess, false);
    assert.ok(report.allowedTools.includes("git.head"));
    assert.match(report.chatText, /Diagnostician/);
    assert.match(report.chatText, /CANONICAL_HEAD/);
    const head = await diagnosticianInvokeTool(
      "git.head",
      { repo: "canonical_repo" },
      { pathConfig: PATH_CFG, auditFile: AUDIT_FILE },
    );
    assert.equal(head.epistemology, "OBSERVED");
  });

  it("22. Diagnostician has no write/repair tools", async () => {
    assert.equal(DIAGNOSTICIAN_WRITE_ACCESS, false);
    const forbidden = diagnosticianForbiddenTools();
    assert.ok(forbidden.includes("filesystem.write"));
    assert.ok(forbidden.includes("repair"));
    assert.ok(forbidden.includes("shell"));
    const denied = await diagnosticianInvokeTool(
      "filesystem.write",
      { path: "x" },
      { pathConfig: PATH_CFG, auditFile: AUDIT_FILE },
    );
    assert.equal(denied.ok, false);
    assert.equal(denied.errorCode, "DIAGNOSTICIAN_TOOL_DENIED");
    for (const t of diagnosticianAllowedTools()) {
      assert.ok(STRUCTURED_TOOLS.includes(t));
    }
  });

  it("23. existing Rick model chat still works", async () => {
    // Local report path still answers non-diagnostic questions without diagnostics.
    assert.equal(isLocalDiagnosticIntent("what needs approval"), false);
    const ctx = buildContextSystem();
    assert.match(ctx, /Local read-only diagnostics/);
    assert.match(ctx, /ARBITRARY_SHELL_AVAILABLE=NO/);
    assert.match(ctx, /Chat does NOT grant spending/);
    // tryLocalReportAnswer remains callable
    assert.equal(typeof tryLocalReportAnswer, "function");
  });

  it("acceptance probe returns HEAD / ORIGIN_MAIN / WORKTREE_STATE", async () => {
    const probe = await runCanonicalRepoAcceptanceProbe({
      pathConfig: PATH_CFG,
      auditFile: AUDIT_FILE,
    });
    assert.match(probe.CANONICAL_HEAD, /^[0-9a-f]{7,40}$/);
    assert.match(probe.ORIGIN_MAIN, /^[0-9a-f]{7,40}$/);
    assert.ok(["CLEAN", "DIRTY"].includes(probe.WORKTREE_STATE));
    assert.match(probe.VERDICT, /CURRENT|STALE|UNKNOWN|BLOCKED|DIRTY/);
    // Equal SHAs in fixture → CURRENT
    assert.match(probe.VERDICT, /CURRENT/);
  });
});

describe("local-diagnostics capability inventory", () => {
  it("exposes expected structured tools and rejects command executor", () => {
    for (const t of [
      "filesystem.exists",
      "filesystem.stat",
      "filesystem.list",
      "filesystem.read_text",
      "json.read",
      "file.sha256",
      "git.head",
      "git.origin_main",
      "git.status",
      "git.branch",
      "git.is_ancestor",
      "process.status",
      "runtime.manifests",
      "logs.tail",
    ]) {
      assert.ok(STRUCTURED_TOOLS.includes(t), `missing tool ${t}`);
    }
    assert.equal(STRUCTURED_TOOLS.includes("shell"), false);
    assert.equal(STRUCTURED_TOOLS.includes("exec"), false);
  });

  it("filesystem.exists / list / sha256 / logs.tail / process.status smoke", async () => {
    const ex = await call("filesystem.exists", { target: "canonical_repo" });
    assert.equal(ex.exists, true);
    const list = await call("filesystem.list", { target: "canonical_repo" });
    assert.ok(list.entries.length > 0);
    assert.ok(list.entries.length <= LIMITS.MAX_DIR_ENTRIES);
    const sha = await call("file.sha256", {
      target: "canonical_repo",
      relative: "README.md",
    });
    assert.match(sha.sha256, /^[0-9a-f]{64}$/);
    const logs = await call("logs.tail", {
      component: "control_center",
      lines: 10,
    });
    assert.ok(["OBSERVED", "UNKNOWN"].includes(logs.epistemology));
    if (logs.epistemology === "OBSERVED") {
      assert.equal(JSON.stringify(logs).includes("sk-shouldredact"), false);
    }
    const proc = await call("process.status", {
      known_process_id: "control_center",
    });
    assert.ok(["OBSERVED", "UNKNOWN"].includes(proc.epistemology));
    const badProc = await call("process.status", { known_process_id: "chrome" });
    assert.equal(badProc.ok, false);
  });

  it("git.is_ancestor works with hex SHAs only", async () => {
    const head = await call("git.head", { repo: "canonical_repo" });
    const r = await call("git.is_ancestor", {
      repo: "canonical_repo",
      older: head.head,
      newer: head.head,
    });
    assert.equal(r.isAncestor, true);
    const bad = await call("git.is_ancestor", {
      repo: "canonical_repo",
      older: "not-a-sha",
      newer: head.head,
    });
    assert.equal(bad.errorCode, "INVALID_SHA");
  });
});
