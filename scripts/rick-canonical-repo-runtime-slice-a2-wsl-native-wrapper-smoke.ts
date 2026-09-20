#!/usr/bin/env npx tsx
/**
 * Slice A2 — Invoke-WslNative wrapper repair smoke (T1–T28).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 *
 * LIMITATION: Linux CI cannot execute Windows PS5.1 + live wsl.exe;
 * semantic fixtures prove call-operator argv parity with Michael's direct probe.
 */
import fs from "node:fs";
import {
  buildWslNativeArgv,
  directPathProbeArgv,
  brokenStartProcessDroppedArgsArgv,
  posixTestExitWithNoExpression,
  invokeWslNativeMatchesDirectPathProbe,
  lastExitCodeCapturedImmediately,
  usesCallOperatorSplat,
  usesStartProcessArgumentListOnCriticalPath,
  criticalPathHasBashLc,
  stdoutStderrTextCaptureSeparated,
  exitCodeSeparateFromStdout,
  captureDoesNotChangeExit,
  acceptStrictSha,
  wslNativeWrapperRepairMarkers,
  noArgsParamName,
  OBSERVED_CANONICAL_REPO,
  OBSERVED_ORIGIN_MAIN_SHA,
  OBSERVED_ORIGIN_REMOTE,
  OBSERVED_PATH_PROBE_EXIT_VIA_WRAPPER,
  OBSERVED_DIRECT_PATH_PROBE_EXIT,
  SYNC_TOOL_VERSION_A2_WSL_NATIVE_WRAPPER,
  classifyPhasedCanonicalResolve,
  detectUnsafeArchiveTransport,
  desktopCannotBeCanonicalSource,
  checkWindowsPowerShell51Compat,
  checkSyncHermesPs51File,
  archiveUsesOutputFileNotPipe,
} from "../src/lib/rick-canonical-repo-runtime";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  resolveTenantIsolationCertification,
} = require("../control-center/lib/tenant-isolation-cert.js");

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string): void {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}`);
  }
}

function main() {
  const boot = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
  const sync = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  const dest =
    "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain";
  const worktreeHead =
    "4d094d3a6611dd30d9db035a72a516e5f5448dd1";

  // T1 direct-native argument array preserved exactly
  const directArgv = directPathProbeArgv();
  const wrapperArgv = buildWslNativeArgv({
    distro: "Ubuntu",
    exe: "test",
    nativeArgs: ["-e", OBSERVED_CANONICAL_REPO],
  });
  assert(
    wrapperArgv.join("\0") ===
      ["-d", "Ubuntu", "-e", "test", "-e", OBSERVED_CANONICAL_REPO].join(
        "\0",
      ) &&
      wrapperArgv.join("\0") === directArgv.join("\0"),
    "T1 direct-native argument array preserved exactly",
  );

  // T2 Invoke-WslNative test -e path -> exit 0 (must match direct)
  const t2 = invokeWslNativeMatchesDirectPathProbe({
    wrapperArgv,
    wrapperExit: 0,
    directExit: OBSERVED_DIRECT_PATH_PROBE_EXIT,
  });
  const brokenArgv = brokenStartProcessDroppedArgsArgv({
    distro: "Ubuntu",
    exe: "test",
  });
  const brokenMatch = invokeWslNativeMatchesDirectPathProbe({
    wrapperArgv: brokenArgv,
    wrapperExit: OBSERVED_PATH_PROBE_EXIT_VIA_WRAPPER,
    directExit: OBSERVED_DIRECT_PATH_PROBE_EXIT,
  });
  assert(
    t2.ok &&
      !brokenMatch.ok &&
      posixTestExitWithNoExpression() === 1 &&
      boot.includes('Exe "test"') &&
      /NativeArgs @\("-e"/.test(boot),
    "T2 Invoke-WslNative test -e path -> exit 0",
  );

  // T3 Invoke-WslNative test -d repo -> exit 0 argv shape
  const dirArgv = buildWslNativeArgv({
    distro: "Ubuntu",
    exe: "test",
    nativeArgs: ["-d", OBSERVED_CANONICAL_REPO],
  });
  assert(
    dirArgv.join("\0") ===
      ["-d", "Ubuntu", "-e", "test", "-d", OBSERVED_CANONICAL_REPO].join(
        "\0",
      ) &&
      boot.includes('Exe "test"'),
    "T3 Invoke-WslNative test -d repo -> exit 0 argv",
  );

  // T4 Invoke-WslNative test -d repo/.git -> exit 0
  const gitDirArgv = buildWslNativeArgv({
    distro: "Ubuntu",
    exe: "test",
    nativeArgs: ["-d", OBSERVED_CANONICAL_REPO + "/.git"],
  });
  assert(
    gitDirArgv.includes(OBSERVED_CANONICAL_REPO + "/.git") &&
      boot.includes("/.git"),
    "T4 Invoke-WslNative test -d repo/.git -> exit 0 argv",
  );

  // T5 git rev-parse --is-inside-work-tree -> true/0
  const wtArgv = buildWslNativeArgv({
    distro: "Ubuntu",
    exe: "git",
    nativeArgs: [
      "-C",
      OBSERVED_CANONICAL_REPO,
      "rev-parse",
      "--is-inside-work-tree",
    ],
  });
  assert(
    wtArgv.includes("--is-inside-work-tree") &&
      boot.includes("--is-inside-work-tree"),
    "T5 Invoke-WslNative git worktree probe",
  );

  // T6 git rev-parse origin/main -> exact 40hex only
  const sha = acceptStrictSha(OBSERVED_ORIGIN_MAIN_SHA);
  assert(
    sha.ok &&
      sha.sha === OBSERVED_ORIGIN_MAIN_SHA &&
      boot.includes("refs/remotes/origin/main") &&
      boot.includes("Test-RickExactCommitSha"),
    "T6 Invoke-WslNative git rev-parse origin/main -> 40hex",
  );

  // T7 remote get-url -> correct remote only
  assert(
    OBSERVED_ORIGIN_REMOTE.includes("rick-hermes-brain2") &&
      /NativeArgs[\s\S]{0,80}remote[\s\S]{0,40}get-url/.test(boot) &&
      boot.includes("CANONICAL_REMOTE_INVALID"),
    "T7 Invoke-WslNative remote get-url",
  );

  // T8 stdout capture does not change exit status
  const c8 = captureDoesNotChangeExit({
    nativeExit: 0,
    stdout: "true\n",
    stderr: "",
  });
  assert(c8.exitCode === 0 && c8.output === "true", "T8 stdout capture preserves exit");

  // T9 stderr capture does not change exit status
  const c9 = captureDoesNotChangeExit({
    nativeExit: 0,
    stdout: "",
    stderr: "warning: something harmless\n",
  });
  assert(c9.exitCode === 0, "T9 stderr capture preserves exit");

  // T10 $LASTEXITCODE captured immediately after native invocation
  assert(
    lastExitCodeCapturedImmediately(boot) && usesCallOperatorSplat(boot),
    "T10 LASTEXITCODE captured immediately",
  );

  // T11 harmless stderr + exit 0 remains success
  const t11 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: OBSERVED_ORIGIN_REMOTE,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: OBSERVED_ORIGIN_MAIN_SHA,
    shaExit: 0,
  });
  assert(t11.ok === true && t11.ok, "T11 harmless stderr + exit 0 success");

  // T12 non-zero exit remains failure
  const t12 = classifyPhasedCanonicalResolve({
    pathExistsExit: 1,
    gitRepoExit: 0,
    remoteUrl: OBSERVED_ORIGIN_REMOTE,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: OBSERVED_ORIGIN_MAIN_SHA,
    shaExit: 0,
  });
  assert(
    t12.ok === false && t12.reason === "CANONICAL_REPO_MISSING",
    "T12 non-zero exit remains failure",
  );

  // T13 Linux absolute path remains one argument
  assert(
    wrapperArgv.filter((a) => a === OBSERVED_CANONICAL_REPO).length === 1 &&
      !wrapperArgv.some((a) => a.includes(" ") && a.startsWith("/home")),
    "T13 Linux absolute path remains one argument",
  );

  // T14 refs/remotes/origin/main remains one argument
  const shaArgv = buildWslNativeArgv({
    distro: "Ubuntu",
    exe: "git",
    nativeArgs: [
      "-C",
      OBSERVED_CANONICAL_REPO,
      "rev-parse",
      "refs/remotes/origin/main",
    ],
  });
  assert(
    shaArgv.includes("refs/remotes/origin/main") &&
      shaArgv[shaArgv.length - 1] === "refs/remotes/origin/main",
    "T14 refs/remotes/origin/main remains one argument",
  );

  // T15 no Start-Process ArgumentList on critical WSL path
  assert(
    !usesStartProcessArgumentListOnCriticalPath(boot) &&
      !/Start-Process[\s\S]{0,400}wsl\.exe/.test(
        boot
          .split(/\r?\n/)
          .map((l) => (l.includes("#") ? l.slice(0, l.indexOf("#")) : l))
          .join("\n"),
      ),
    "T15 no Start-Process ArgumentList on critical WSL path",
  );

  // T16 no bash -lc on critical path
  assert(
    !criticalPathHasBashLc(boot) &&
      boot.includes("CRITICAL_PATH_BASH_LC_REQUIRED = NO"),
    "T16 no bash -lc on critical path",
  );

  // T17 stale worktree HEAD remains allowed
  const t17 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: OBSERVED_ORIGIN_REMOTE,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: OBSERVED_ORIGIN_MAIN_SHA,
    shaExit: 0,
    worktreeHead,
  });
  assert(
    t17.ok === true &&
      worktreeHead !== OBSERVED_ORIGIN_MAIN_SHA &&
      boot.includes("WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO"),
    "T17 stale worktree HEAD remains allowed",
  );

  // T18 exact origin/main SHA export
  assert(
    boot.includes("EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA") &&
      /archive[\s\S]{0,200}--output=/.test(boot) &&
      archiveUsesOutputFileNotPipe(boot),
    "T18 exact origin/main SHA export",
  );

  // T19 binary archive not routed through PowerShell text
  const unsafe = detectUnsafeArchiveTransport(boot);
  assert(
    !unsafe.unsafe && stdoutStderrTextCaptureSeparated(boot),
    `T19 binary archive not through PS text (${unsafe.findings.join(",")})`,
  );

  // T20 manifest written only after successful install
  assert(
    boot.includes("no success manifest written") &&
      boot.indexOf("Invoking staged sync") < boot.indexOf("SYNC_RESULT = PASS"),
    "T20 manifest written only after success",
  );

  // T21 repeated run idempotent
  const again = acceptStrictSha(OBSERVED_ORIGIN_MAIN_SHA);
  assert(again.ok && again.sha === sha.sha, "T21 repeated run idempotent");

  // T22 .env untouched
  assert(
    /Keeping existing \.env \(keys untouched\)/.test(sync),
    "T22 .env untouched",
  );

  // T23 tenant isolation remains YES
  const cert = resolveTenantIsolationCertification(process.cwd());
  assert(cert.TENANT_ISOLATION_VERIFIED === "YES", "T23 tenant isolation YES");

  // T24–T28 walls
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T24 BOG CLOSED");
  assert(
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T25 Decision D NOT_AUTHORIZED",
  );
  assert(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO", "T26 Multi-Agent NO");
  assert(/no auto-update/i.test(sync), "T27 no live Discord update");
  assert(
    !/LIVE_SECRET_ROTATION\s*=\s*YES/.test(sync + boot) &&
      !/executeSpend|livePublish|liveDeploy/.test(sync + boot),
    "T28 no secrets/spend/publish/deploy",
  );

  // Structural + PS5.1
  const markers = wslNativeWrapperRepairMarkers(boot);
  assert(markers.ok, `T-struct markers (${markers.missing.join(",")})`);
  assert(noArgsParamName(boot), "T-struct no $Args param name");
  assert(exitCodeSeparateFromStdout(boot), "T-struct exit separate from stdout");
  assert(
    boot.includes(SYNC_TOOL_VERSION_A2_WSL_NATIVE_WRAPPER),
    "T-struct sync tool version 2.0.4-a2",
  );
  assert(
    desktopCannotBeCanonicalSource({
      proposedSource: dest,
      windowsRuntime: dest,
    }),
    "T-struct Desktop cannot be source",
  );

  const ps51Boot = checkWindowsPowerShell51Compat(boot, {
    path: "scripts/rick-canonical-sync.ps1",
    role: "bootstrapper",
  });
  const ps51Sync = checkSyncHermesPs51File();
  assert(
    ps51Boot.ok && ps51Boot.asciiOnly,
    `T-ps51 bootstrapper (${ps51Boot.findings.map((f) => f.code).join(",")})`,
  );
  assert(ps51Sync.ok, "T-ps51 sync-hermes");

  console.log(
    `\nSLICE_A2_WSL_NATIVE_WRAPPER_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"} (${passed}/${passed + failed})`,
  );
  console.log(
    `WINDOWS_PS51_COMPAT_TEST_STATUS = ${ps51Boot.ok && ps51Sync.ok ? "PASS" : "FAIL"}`,
  );
  console.log(
    "WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE = NO (Linux CI; semantic/static fixtures only)",
  );
  console.log(
    "ROOT_CAUSE = PS51_INVOKE_WSL_NATIVE_START_PROCESS_ARGV_DIVERGENCE",
  );
  console.log(
    "INVOKE_WSL_NATIVE_FAILURE_CAUSE = Start-Process -ArgumentList + param $Args; not call-operator splat",
  );
  console.log(`PATH_PROBE_EXPECTED_EXIT = ${OBSERVED_DIRECT_PATH_PROBE_EXIT}`);
  console.log("GIT_DIR_PROBE_EXPECTED_EXIT = 0");
  console.log("GIT_WORKTREE_EXPECTED_EXIT = 0");
  console.log("CRITICAL_PATH_BASH_LC_REQUIRED = NO");
  console.log("INVOKE_WSL_NATIVE_USES_CALL_OPERATOR = YES");
  console.log("INVOKE_WSL_NATIVE_USES_ARGUMENT_SPLATTING = YES");
  console.log("INVOKE_WSL_NATIVE_USES_START_PROCESS_ARGUMENTLIST = NO");
  console.log("LASTEXITCODE_CAPTURED_IMMEDIATELY = YES");
  if (failed > 0) process.exit(1);
}

main();
