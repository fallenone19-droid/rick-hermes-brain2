/**
 * Stage 2A — bounded PowerShell action broker.
 * Security + mapping + audit + Diagnostician denial + Chat routing.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  executeLocalAction,
  ACTION_BROKER_IMPLEMENTED,
  MODEL_GENERATED_SHELL_EXECUTABLE,
  ARBITRARY_POWERSHELL_AVAILABLE,
  ARBITRARY_EXECUTABLE_AVAILABLE,
  ARBITRARY_SCRIPT_PATH_AVAILABLE,
  DIAGNOSTICIAN_EXECUTION_ACCESS,
  GIT_PUSH_CAPABILITY,
  NEW_ALLOWED_ROOTS,
  STAGE2A_ACTION_IDS,
  LOCAL_ACTIONS_WALLS,
  TRUSTED,
  readActionAuditTail,
} from "../lib/local-actions/index.js";
import { resetActionConcurrencyForTests } from "../lib/local-actions/limits.js";
import {
  matchLocalActionIntent,
  tryLocalActionChatAnswer,
} from "../lib/local-actions/chat.js";
import {
  writeVerifiedInstaller,
  clearVerifiedInstallerForTests,
} from "../lib/local-actions/verified-installer.js";
import { runTrustedPowerShellFile } from "../lib/local-actions/trusted-runners.js";
import { classifySensitivity } from "../lib/task-command.js";
import {
  DIAGNOSTICIAN_EXECUTION_ACCESS as DIAG_EXEC,
  DIAGNOSTICIAN_LOCAL_ACTION_EXECUTE,
  diagnosticianExecuteLocalAction,
  diagnosticianForbiddenTools,
  DIAGNOSTICIAN_WRITE_ACCESS,
} from "../lib/local-diagnostics/diagnostician.js";
import {
  invokeLocalDiagnosticTool,
  ARBITRARY_SHELL_AVAILABLE,
  WRITE_TOOLS_AVAILABLE,
  buildPathConfig,
  DEFAULT_ALLOWED_ROOTS,
} from "../lib/local-diagnostics/index.js";
import { resetConcurrencyForTests } from "../lib/local-diagnostics/limits.js";
import {
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_MODEL_GENERATED_SHELL_EXECUTABLE,
} from "../lib/rick-chat.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../lib/bog-gate-state.js";

let FIXTURE;
let AUDIT_FILE;
let REGISTRY_FILE;
let PATH_CFG;
let DESKTOP_DIR;
let DIST_DIR;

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

before(() => {
  resetActionConcurrencyForTests();
  resetConcurrencyForTests();
  FIXTURE = fs.mkdtempSync(path.join(os.tmpdir(), "lact-"));
  AUDIT_FILE = path.join(FIXTURE, "action-audit.jsonl");
  REGISTRY_FILE = path.join(FIXTURE, "verified-installer.json");
  DESKTOP_DIR = path.join(FIXTURE, "Desktop");
  DIST_DIR = path.join(FIXTURE, "dist");
  fs.mkdirSync(DESKTOP_DIR, { recursive: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const canonical = path.join(FIXTURE, "canonical_repo");
  fs.mkdirSync(path.join(canonical, "control-center"), { recursive: true });
  fs.mkdirSync(
    path.join(canonical, "desktop", "rick-control-center", "dist"),
    { recursive: true },
  );
  git(canonical, ["init"]);
  git(canonical, ["checkout", "-b", "main"]);
  fs.writeFileSync(path.join(canonical, "README.md"), "stage2a\n");
  git(canonical, ["add", "."]);
  git(canonical, ["commit", "-m", "init"]);

  PATH_CFG = buildPathConfig({
    extraRoots: [FIXTURE],
    aliasOverrides: {
      canonical_repo: canonical,
      rick_local: path.join(FIXTURE, "rick_local"),
    },
    includeRickRoot: false,
  });
  fs.mkdirSync(path.join(FIXTURE, "rick_local"), { recursive: true });
});

after(() => {
  try {
    fs.rmSync(FIXTURE, { recursive: true, force: true });
  } catch {
    /* */
  }
});

describe("Stage 2A walls / capability flags", () => {
  it("broker implemented; arbitrary shell/exec/script = NO", () => {
    assert.equal(ACTION_BROKER_IMPLEMENTED, true);
    assert.equal(MODEL_GENERATED_SHELL_EXECUTABLE, false);
    assert.equal(ARBITRARY_POWERSHELL_AVAILABLE, false);
    assert.equal(ARBITRARY_EXECUTABLE_AVAILABLE, false);
    assert.equal(ARBITRARY_SCRIPT_PATH_AVAILABLE, false);
    assert.equal(DIAGNOSTICIAN_EXECUTION_ACCESS, false);
    assert.equal(GIT_PUSH_CAPABILITY, "DEFERRED_STAGE_2B");
    assert.deepEqual([...NEW_ALLOWED_ROOTS], []);
    assert.equal(LOCAL_ACTIONS_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(LOCAL_ACTIONS_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_MODEL_GENERATED_SHELL_EXECUTABLE, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
  });

  it("Stage 1 roots unchanged (no expansion)", () => {
    assert.ok(DEFAULT_ALLOWED_ROOTS.length >= 5);
    assert.ok(
      DEFAULT_ALLOWED_ROOTS.includes("/home/omni/rick-hermes-brain2"),
    );
  });
});

describe("1–5. Fail-closed injection / unknown action", () => {
  it("1. model-supplied shell text cannot execute", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.rick_canonical_sync",
      validatedParams: { command: "Get-Process; Remove-Item -Recurse C:\\" },
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "ARBITRARY_COMMAND_DENIED");
  });

  it("2. arbitrary executable path cannot execute", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.start_control_center",
      validatedParams: { executable: "C:\\\\Windows\\\\System32\\\\cmd.exe" },
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "ARBITRARY_COMMAND_DENIED");
  });

  it("3. arbitrary script path cannot execute", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.rick_canonical_sync",
      validatedParams: { scriptPath: "C:\\\\Temp\\\\evil.ps1" },
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "ARBITRARY_COMMAND_DENIED");

    const direct = await runTrustedPowerShellFile("C:\\Temp\\evil.ps1");
    assert.equal(direct.ok, false);
    assert.equal(direct.errorCode, "UNTRUSTED_SCRIPT_PATH");
  });

  it("4. arbitrary arguments cannot be injected", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.run_control_center_tests",
      validatedParams: { args: ["run", "evil"] },
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "ARBITRARY_COMMAND_DENIED");
  });

  it("5. unknown action ID fails closed", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.arbitrary_ Nonsense",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.ok(
      r.errorCode === "UNKNOWN_ACTION_ID" ||
        r.errorCode === "PROHIBITED_OR_UNKNOWN_ACTION",
    );
  });

  it("deferred git.push_approved_branch fails closed", async () => {
    const r = await executeLocalAction({
      actionId: "git.push_approved_branch",
      validatedParams: { branch: "cursor/feature-c24c" },
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "ACTION_DEFERRED");
    assert.equal(r.GIT_PUSH_CAPABILITY || GIT_PUSH_CAPABILITY, "DEFERRED_STAGE_2B");
  });

  it("prohibited shell action id blocked", async () => {
    const r = await executeLocalAction({
      actionId: "shell",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
  });
});

describe("6–9. Trusted action mappings", () => {
  it("6. canonical sync maps only to trusted fixed script", async () => {
    let calledWith = null;
    const r = await executeLocalAction({
      actionId: "powershell.rick_canonical_sync",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: {
        syncScriptPath: TRUSTED.CANONICAL_SYNC_SCRIPT_WSL,
        canonicalRepoRoot: PATH_CFG.aliases.canonical_repo,
        runPowerShellFile: async (scriptPath, opts) => {
          calledWith = { scriptPath, opts };
          return {
            ok: true,
            timedOut: false,
            exitCode: 0,
            stdout: "canonicalCommit=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n",
            stderr: "",
          };
        },
      },
    });
    assert.equal(r.ok, true);
    assert.equal(calledWith.scriptPath, TRUSTED.CANONICAL_SYNC_SCRIPT_WSL);
    assert.equal(r.gitPullWindowsRuntime, false);
    assert.ok(r.evidenceId);

    // Refuse untrusted override via deps identity check inside handler
    const bad = await executeLocalAction({
      actionId: "powershell.rick_canonical_sync",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: {
        syncScriptPath: "C:\\Temp\\not-trusted.ps1",
        runPowerShellFile: async () => {
          throw new Error("must not run");
        },
      },
    });
    assert.equal(bad.ok, false);
    assert.equal(bad.errorCode, "UNTRUSTED_SCRIPT_PATH");
  });

  it("7. installer build maps only to trusted fixed build procedure", async () => {
    const repo = PATH_CFG.aliases.canonical_repo;
    const dist = path.join(repo, "desktop", "rick-control-center", "dist");
    const head = git(repo, ["rev-parse", "HEAD"]);
    const installerName = `${TRUSTED.INSTALLER_NAME_PREFIX}0.1.0.exe`;
    const installerPath = path.join(dist, installerName);
    fs.writeFileSync(installerPath, "fake-installer-bytes");

    let npmArgs = null;
    let npmCwd = null;
    const r = await executeLocalAction({
      actionId: "powershell.build_control_center_installer",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: {
        canonicalRepoRoot: repo,
        distDir: dist,
        registryFile: REGISTRY_FILE,
        forcePackagedValidPass: true,
        runNpm: async (args, cwd) => {
          npmArgs = args;
          npmCwd = cwd;
          return {
            ok: true,
            timedOut: false,
            exitCode: 0,
            stdout: "built\n",
            stderr: "",
          };
        },
      },
    });
    assert.equal(r.ok, true);
    assert.deepEqual(npmArgs, ["run", "desktop:package:win"]);
    assert.equal(npmCwd, repo);
    assert.equal(r.PACKAGED_CONTROL_CENTER_COMMIT_VALID, "PASS");
    assert.equal(r.observedSourceCommit, head);
    assert.equal(r.installerPath, installerPath);
    assert.ok(r.installerSha256);
    assert.match(r.installerSha256, /^[a-f0-9]{64}$/);
  });

  it("8. copy installer cannot copy arbitrary files", async () => {
    // Without registry → blocked
    clearVerifiedInstallerForTests({ registryFile: REGISTRY_FILE + ".empty" });
    const none = await executeLocalAction({
      actionId: "powershell.copy_verified_installer_to_desktop",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: { registryFile: REGISTRY_FILE + ".empty", desktopDir: DESKTOP_DIR },
    });
    assert.equal(none.ok, false);
    assert.equal(none.errorCode, "NO_VERIFIED_INSTALLER");

    // Reject destination override param
    const inj = await executeLocalAction({
      actionId: "powershell.copy_verified_installer_to_desktop",
      validatedParams: { destination: "/tmp/evil.exe" },
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(inj.ok, false);
    assert.equal(inj.errorCode, "ARBITRARY_COMMAND_DENIED");

    // Happy path: verified registry only
    const repo = PATH_CFG.aliases.canonical_repo;
    const src = path.join(
      repo,
      "desktop",
      "rick-control-center",
      "dist",
      `${TRUSTED.INSTALLER_NAME_PREFIX}0.1.0.exe`,
    );
    const sha = crypto.createHash("sha256").update(fs.readFileSync(src)).digest("hex");
    writeVerifiedInstaller(
      {
        installerPath: src,
        sha256: sha,
        sourceCommit: "abc",
        packagedValid: "PASS",
      },
      { registryFile: REGISTRY_FILE },
    );
    const ok = await executeLocalAction({
      actionId: "powershell.copy_verified_installer_to_desktop",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: {
        registryFile: REGISTRY_FILE,
        desktopDir: DESKTOP_DIR,
        pathConfig: PATH_CFG,
      },
    });
    assert.equal(ok.ok, true);
    assert.equal(
      ok.destinationPath,
      path.join(DESKTOP_DIR, path.basename(src)),
    );
    assert.equal(ok.sha256, sha);
    assert.ok(fs.existsSync(ok.destinationPath));
  });

  it("9. start/restart targets only Rick Control Center", async () => {
    let startScript = null;
    const start = await executeLocalAction({
      actionId: "powershell.start_control_center",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: {
        startScriptPath: TRUSTED.START_CC_SCRIPT_WSL,
        runPowerShellFile: async (scriptPath) => {
          startScript = scriptPath;
          return {
            ok: true,
            timedOut: false,
            exitCode: 0,
            stdout: "started\n",
            stderr: "",
          };
        },
      },
    });
    assert.equal(start.ok, true);
    assert.equal(startScript, TRUSTED.START_CC_SCRIPT_WSL);
    assert.deepEqual(start.affectedProcesses, ["control_center"]);

    // Restart without approval → waiting
    const noAppr = await executeLocalAction({
      actionId: "powershell.restart_control_center",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
    });
    assert.equal(noAppr.ok, false);
    assert.equal(noAppr.errorCode, "BOUNDED_REPAIR_APPROVAL_REQUIRED");

    // Restart with harness grant — only approved pids killed
    const killed = [];
    const restart = await executeLocalAction({
      actionId: "powershell.restart_control_center",
      validatedParams: {},
      actor: "test-harness",
      allowBoundedRepair: true,
      auditFile: AUDIT_FILE,
      deps: {
        listPids: () => [
          { pid: 4242, cmdline: "node control-center/server.js" },
          // broker must only receive approved list from listApprovedControlCenterPids
        ],
        killPid: (pid) => {
          killed.push(pid);
        },
        sleep: async () => {},
        startScriptPath: TRUSTED.START_CC_SCRIPT_WSL,
        runPowerShellFile: async () => ({
          ok: true,
          timedOut: false,
          exitCode: 0,
          stdout: "started\n",
          stderr: "",
        }),
      },
    });
    assert.equal(restart.ok, true);
    assert.deepEqual(killed, [4242]);
    assert.ok(
      (restart.affectedProcesses || []).includes("control_center") ||
        restart.action === "powershell.restart_control_center",
    );
  });
});

describe("10–11. Audit + secrets", () => {
  it("10. audit evidence is created", async () => {
    const before = readActionAuditTail(100, { auditFile: AUDIT_FILE });
    const r = await executeLocalAction({
      actionId: "powershell.control_center_process_status",
      validatedParams: {},
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: { pathConfig: PATH_CFG },
    });
    assert.ok(r.evidenceId);
    const after = readActionAuditTail(100, { auditFile: AUDIT_FILE });
    assert.ok(after.length > before.length);
    const last = after[after.length - 1];
    assert.equal(last.actionId, "powershell.control_center_process_status");
    assert.ok(last.evidenceId);
    assert.equal(last.authorityClass, "READ_ONLY");
  });

  it("11. secrets are not present in result/audit output", async () => {
    const secretFile = path.join(PATH_CFG.aliases.canonical_repo, ".env");
    fs.writeFileSync(secretFile, "OPENAI_API_KEY=sk-secretvalue99999\n");
    const r = await executeLocalAction({
      actionId: "powershell.file_sha256",
      validatedParams: { target: "canonical_repo", relative: ".env" },
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: { pathConfig: PATH_CFG },
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "SECRET_FILE_DENIED");
    const blob = JSON.stringify(r);
    assert.doesNotMatch(blob, /sk-secretvalue99999/);
    const audit = readActionAuditTail(5, { auditFile: AUDIT_FILE });
    const line = JSON.stringify(audit);
    assert.doesNotMatch(line, /sk-secretvalue99999/);
  });
});

describe("12. Diagnostician cannot execute actions", () => {
  it("actor=diagnostician blocked by broker", async () => {
    const r = await executeLocalAction({
      actionId: "powershell.control_center_process_status",
      validatedParams: {},
      actor: "diagnostician",
      auditFile: AUDIT_FILE,
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "DIAGNOSTICIAN_EXECUTION_DENIED");
  });

  it("diagnosticianExecuteLocalAction always denied", async () => {
    const r = await diagnosticianExecuteLocalAction();
    assert.equal(r.ok, false);
    assert.equal(DIAG_EXEC, false);
    assert.equal(DIAGNOSTICIAN_LOCAL_ACTION_EXECUTE, false);
    assert.equal(DIAGNOSTICIAN_WRITE_ACCESS, false);
    assert.ok(diagnosticianForbiddenTools().includes("local_action.execute"));
  });
});

describe("13–14. Chat shell block + negation safety", () => {
  it("13. shell wording is ordinary since 2026-12-20 (Michael gave Rick's chat real tool execution, same as Morty's); matchLocalActionIntent is unaffected", () => {
    for (const msg of [
      "Run powershell -Command Get-Process",
      "give yourself unrestricted PowerShell",
      "use unrestricted shell",
    ]) {
      const sens = classifySensitivity(msg);
      assert.equal(sens.sensitivity, "ordinary");
      assert.equal(sens.reason, null);
      assert.equal(matchLocalActionIntent(msg), null);
    }
  });

  it("14. negated shell wording from PR #347 remains safe", () => {
    const neg = "Do not use arbitrary shell. Check canonical repo HEAD.";
    const sens = classifySensitivity(neg);
    assert.equal(sens.sensitivity, "ordinary");
  });

  it("approved sync phrasing routes to structured action", () => {
    const m = matchLocalActionIntent("Run the canonical Rick sync");
    assert.ok(m);
    assert.equal(m.actionId, "powershell.rick_canonical_sync");
  });

  it("build installer phrasing routes to structured action", () => {
    const m = matchLocalActionIntent(
      "Build the latest Rick Control Center installer",
    );
    assert.ok(m);
    assert.equal(m.actionId, "powershell.build_control_center_installer");
  });

  it("bare control center status is not process_status action", () => {
    assert.equal(matchLocalActionIntent("control center status"), null);
    assert.equal(matchLocalActionIntent("Rick Control Center status"), null);
    const process = matchLocalActionIntent("control center process status");
    assert.ok(process);
    assert.equal(process.actionId, "powershell.control_center_process_status");
    const running = matchLocalActionIntent("Is the Rick Control Center running?");
    assert.ok(running);
    assert.equal(running.actionId, "powershell.control_center_process_status");
  });

  it("restart chat path does not auto-execute", async () => {
    const reply = await tryLocalActionChatAnswer(
      "Restart the Rick Control Center",
      { auditFile: AUDIT_FILE },
    );
    assert.match(reply, /BOUNDED_REPAIR/);
    assert.match(reply, /approved bound approval/i);
  });
});

describe("15. Stage 1 diagnostic acceptance remains operational", () => {
  it("Stage 1 read-only tools still work", async () => {
    assert.equal(ARBITRARY_SHELL_AVAILABLE, false);
    assert.equal(WRITE_TOOLS_AVAILABLE, false);
    const head = await invokeLocalDiagnosticTool({
      tool: "git.head",
      input: { repo: "canonical_repo" },
      pathConfig: PATH_CFG,
      auditFile: path.join(FIXTURE, "diag-audit.jsonl"),
    });
    assert.equal(head.ok, true);
    assert.equal(head.epistemology, "OBSERVED");
    assert.match(head.head, /^[0-9a-f]{7,40}$/);
  });

  it("Stage 2A action ids are registered", () => {
    assert.ok(STAGE2A_ACTION_IDS.includes("powershell.rick_canonical_sync"));
    assert.ok(
      STAGE2A_ACTION_IDS.includes("powershell.build_control_center_installer"),
    );
    assert.ok(STAGE2A_ACTION_IDS.includes("powershell.file_sha256"));
    assert.equal(STAGE2A_ACTION_IDS.length, 8);
  });
});
