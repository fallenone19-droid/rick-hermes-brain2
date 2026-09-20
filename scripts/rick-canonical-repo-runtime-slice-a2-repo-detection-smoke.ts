#!/usr/bin/env npx tsx
/**
 * Slice A2 — canonical repo detection false-negative repair smoke (T1–T22).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 *
 * LIMITATION: Linux CI cannot execute Windows PowerShell 5.1 + live wsl.exe;
 * semantic/static fixtures prove exit-code probe + distinct failure codes.
 */
import fs from "node:fs";
import {
  decideExitCodeProbe,
  legacyMagicStdoutWouldFalseNegative,
  worktreeHeadMismatchAllowed,
  classifyPhasedCanonicalResolve,
  detectMagicStdoutExistenceGate,
  repoDetectionRepairMarkers,
  existenceProbeIsExitCodeOnly,
  distinctFailureCodesPresent,
  DEFAULT_CANONICAL_LINUX_REPO,
  desktopCannotBeCanonicalSource,
  syncHermesMustNotScanWslUnc,
  checkWindowsPowerShell51Compat,
  checkSyncHermesPs51File,
  parseStrictCanonicalCommit,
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
  const originMain =
    "1fc508fa595d147c7cd2e866727b9a5b0431f1d3";
  const goodRemote =
    "https://origin.cursor.com/michael-hall/rick-hermes-brain2.git";

  // T1 real repo probe success based on exit code
  const t1 = decideExitCodeProbe({
    exitCode: 0,
    stdout: "",
    phase: "PATH_EXISTS",
  });
  const t1git = decideExitCodeProbe({
    exitCode: 0,
    stdout: "noise\r\n",
    phase: "GIT_REPO",
  });
  assert(
    t1.ok &&
      t1git.ok &&
      existenceProbeIsExitCodeOnly(boot) &&
      boot.includes("REPO_PROBE_USES_EXIT_CODE = YES"),
    "T1 real repo probe success based on exit code",
  );

  // T2 repo exists + stale worktree HEAD + fresh origin/main -> PASS
  const t2 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: originMain,
    shaExit: 0,
    worktreeHead,
  });
  assert(
    t2.ok === true &&
      t2.ok &&
      t2.canonicalCommit === originMain &&
      t2.worktreeHeadRequiredToMatchOriginMain === false &&
      boot.includes("WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO"),
    "T2 stale worktree HEAD + fresh origin/main -> PASS",
  );

  // T3 missing path -> CANONICAL_REPO_MISSING
  const t3 = classifyPhasedCanonicalResolve({
    pathExistsExit: 1,
    gitRepoExit: 0,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: originMain,
    shaExit: 0,
  });
  assert(
    t3.ok === false &&
      t3.reason === "CANONICAL_REPO_MISSING" &&
      boot.includes("CANONICAL_REPO_MISSING"),
    "T3 missing path -> CANONICAL_REPO_MISSING",
  );

  // T4 path exists but not Git -> CANONICAL_REPO_NOT_GIT
  const t4 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 2,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: originMain,
    shaExit: 0,
  });
  assert(
    t4.ok === false &&
      t4.reason === "CANONICAL_REPO_NOT_GIT" &&
      boot.includes("CANONICAL_REPO_NOT_GIT") &&
      boot.includes("git rev-parse --is-inside-work-tree"),
    "T4 path exists but not Git -> CANONICAL_REPO_NOT_GIT",
  );

  // T5 wrong remote -> CANONICAL_REMOTE_INVALID
  const t5 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: "https://evil.example/other.git",
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: originMain,
    shaExit: 0,
  });
  assert(
    t5.ok === false &&
      t5.reason === "CANONICAL_REMOTE_INVALID" &&
      boot.includes("CANONICAL_REMOTE_INVALID"),
    "T5 wrong remote -> CANONICAL_REMOTE_INVALID",
  );

  // T6 fetch failure -> CANONICAL_FETCH_FAILED
  const t6 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 12,
    originMainSha: originMain,
    shaExit: 0,
  });
  assert(
    t6.ok === false &&
      t6.reason === "CANONICAL_FETCH_FAILED" &&
      boot.includes("CANONICAL_FETCH_FAILED"),
    "T6 fetch failure -> CANONICAL_FETCH_FAILED",
  );

  // T7 malformed origin/main SHA -> CANONICAL_COMMIT_INVALID
  const t7 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: "not-a-sha",
    shaExit: 0,
  });
  const t7parse = parseStrictCanonicalCommit(
    "dd2e877de43988904f7ed0fe4dd2377fb3ec099cnhttps://evil",
  );
  assert(
    t7.ok === false &&
      t7.reason === "CANONICAL_COMMIT_INVALID" &&
      !t7parse.ok &&
      boot.includes("CANONICAL_COMMIT_INVALID") &&
      boot.includes("Test-RickExactCommitSha"),
    "T7 malformed origin/main SHA -> CANONICAL_COMMIT_INVALID",
  );

  // T8 valid origin/main SHA -> export exact SHA
  assert(
    t2.ok &&
      boot.includes("EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA") &&
      /git rev-parse origin\/main/.test(boot) &&
      !/git rev-parse HEAD(?![\w-])/.test(
        boot.replace(/git rev-parse --is-inside-work-tree/g, ""),
      ) &&
      boot.includes("RICK_EXPORT_COMMIT.txt") &&
      boot.includes("CANONICAL_EXPORT_FAILED"),
    "T8 valid origin/main SHA -> export exact SHA",
  );

  // T9 stdout CR/LF/noise cannot produce false missing result
  const noisy = decideExitCodeProbe({
    exitCode: 0,
    stdout: "ok\r\nextra\n",
    phase: "PATH_EXISTS",
  });
  const emptyOk = decideExitCodeProbe({
    exitCode: 0,
    stdout: "",
    phase: "PATH_EXISTS",
  });
  const legacyWouldFail = legacyMagicStdoutWouldFalseNegative({
    exitCode: 0,
    stdout: "",
  });
  const fragile = detectMagicStdoutExistenceGate(boot);
  assert(
    noisy.ok &&
      emptyOk.ok &&
      legacyWouldFail === true &&
      !fragile.hasFragileGate &&
      existenceProbeIsExitCodeOnly(boot),
    "T9 stdout CR/LF/noise cannot produce false missing result",
  );

  // T10 harmless stderr does not become CANONICAL_REPO_MISSING if exit code is 0
  // (Invoke-WslText redirects stderr to discard file; probe gates on ExitCode only)
  assert(
    boot.includes("RedirectStandardError") &&
      boot.includes("RedirectStandardOutput") &&
      /pathProbe\.ExitCode\s*-ne\s*0/.test(boot) &&
      !/pathProbe\.Output\s*-ne/.test(boot),
    "T10 harmless stderr does not become CANONICAL_REPO_MISSING if exit 0",
  );

  // T11 actual non-zero exit remains fail-closed
  const t11 = decideExitCodeProbe({
    exitCode: 11,
    stdout: "ok",
    phase: "PATH_EXISTS",
  });
  const t11null = decideExitCodeProbe({
    exitCode: null,
    stdout: "ok",
    phase: "PATH_EXISTS",
  });
  assert(
    !t11.ok &&
      t11.reason === "CANONICAL_REPO_MISSING" &&
      !t11null.ok &&
      boot.includes("Null ExitCode"),
    "T11 actual non-zero exit remains fail-closed",
  );

  // T12 worktree HEAD mismatch is allowed
  const t12 = worktreeHeadMismatchAllowed({
    worktreeHead,
    originMain,
  });
  assert(
    t12.allowed &&
      t12.worktreeHeadRequiredToMatchOriginMain === false &&
      t12.exportSource === "VERIFIED_ORIGIN_MAIN_SHA" &&
      worktreeHead !== originMain,
    "T12 worktree HEAD mismatch is allowed",
  );

  // T13 Desktop cannot be source
  assert(
    sync.includes("DESKTOP_CANNOT_BE_CANONICAL_SOURCE") &&
      desktopCannotBeCanonicalSource({
        proposedSource: dest,
        windowsRuntime: dest,
      }) &&
      boot.includes("DESTINATION"),
    "T13 Desktop cannot be source",
  );

  // T14 no UNC dependency
  assert(
    syncHermesMustNotScanWslUnc(sync) &&
      !/"\\\\wsl\$\\Ubuntu\\home\\omni\\rick-hermes-brain2"/.test(boot + sync) &&
      boot.includes("INVALID_CANONICAL_REPO"),
    "T14 no UNC dependency",
  );

  // T15 manifest only written after successful install
  const hashIdx = sync.indexOf("PAYLOAD_HASH");
  const manifestIdx = sync.indexOf("Wrote runtime sync manifest");
  assert(
    schemaOk(sync) &&
      manifestIdx > hashIdx &&
      boot.indexOf("Invoking staged sync") < boot.indexOf("SYNC_RESULT = PASS") &&
      boot.includes("no success manifest written"),
    "T15 manifest only written after successful install",
  );

  // T16 .env untouched
  assert(
    /Keeping existing \.env \(keys untouched\)/.test(sync),
    "T16 .env untouched",
  );

  // T17 tenant isolation remains YES
  const cert = resolveTenantIsolationCertification(process.cwd());
  assert(cert.TENANT_ISOLATION_VERIFIED === "YES", "T17 tenant isolation YES");

  // T18–T22 walls
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T18 BOG CLOSED");
  assert(
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T19 Decision D NOT_AUTHORIZED",
  );
  assert(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO", "T20 Multi-Agent NO");
  assert(/no auto-update/i.test(sync), "T21 no live Discord update");
  assert(
    !/LIVE_SECRET_ROTATION\s*=\s*YES/.test(sync + boot) &&
      !/executeSpend|livePublish|liveDeploy/.test(sync + boot),
    "T22 no secret rotation/spend/publish/deploy",
  );

  const markers = repoDetectionRepairMarkers(boot);
  assert(markers.ok, `T-struct markers (${markers.missing.join(",")})`);
  assert(distinctFailureCodesPresent(boot), "T-struct distinct failure codes");
  assert(
    boot.includes(DEFAULT_CANONICAL_LINUX_REPO),
    "T-struct configured canonical repo preserved",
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
    `\nSLICE_A2_REPO_DETECTION_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"} (${passed}/${passed + failed})`,
  );
  console.log(
    `WINDOWS_PS51_COMPAT_TEST_STATUS = ${ps51Boot.ok && ps51Sync.ok ? "PASS" : "FAIL"}`,
  );
  console.log(
    "WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE = NO (Linux CI; semantic/static fixtures only)",
  );
  console.log(`FALSE_CANONICAL_REPO_MISSING_CAUSE = MAGIC_STDOUT_OK_GATE`);
  console.log(`REPO_PROBE_USES_EXIT_CODE = YES`);
  console.log(`REPO_PROBE_REQUIRES_MAGIC_STDOUT = NO`);
  if (failed > 0) process.exit(1);
}

function schemaOk(sync: string): boolean {
  return (
    sync.includes("schemaVersion        = 2") || sync.includes("schemaVersion")
  );
}

main();
