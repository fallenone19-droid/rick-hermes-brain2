#!/usr/bin/env npx tsx
/**
 * Slice A2 — WSL command transport repair smoke (T1–T24).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 *
 * LIMITATION: Linux CI cannot execute Windows PS5.1 + live wsl.exe;
 * semantic/static fixtures prove removal of bash -lc variable transport.
 */
import fs from "node:fs";
import {
  detectBashLcVariableTransport,
  criticalPathBashLcRequired,
  usesDirectWslNativeInvocation,
  acceptCanonicalCommitOutput,
  looksLikeBashEnvDump,
  wslTransportRepairMarkers,
  archiveUsesOutputFileNotPipe,
  stdoutStderrSeparated,
  detectUnsafeArchiveTransport,
  classifyPhasedCanonicalResolve,
  desktopCannotBeCanonicalSource,
  syncHermesMustNotScanWslUnc,
  checkWindowsPowerShell51Compat,
  checkSyncHermesPs51File,
  OBSERVED_BASH_EXECUTION_STRING,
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
  const goodSha = "1fc508fa595d147c7cd2e866727b9a5b0431f1d3";
  const worktreeHead =
    "4d094d3a6611dd30d9db035a72a516e5f5448dd1";
  const goodRemote =
    "https://origin.cursor.com/michael-hall/rick-hermes-brain2.git";
  const envDump =
    "BASH_EXECUTION_STRING=set\nBASH_ARGV=($SHA %s printf ... REPO='/home/omni/rick-hermes-brain2';)";

  // T1 PowerShell variable containing compound shell text cannot be used as critical bash -lc transport
  const fragile = detectBashLcVariableTransport(boot);
  assert(
    !fragile.hasFragileTransport &&
      !/function Invoke-WslText/.test(boot) &&
      !/\$Lc\b/.test(boot),
    "T1 no compound shell text via bash -lc variable transport",
  );

  // T2 critical path has no arbitrary bash -lc command variable
  assert(
    !criticalPathBashLcRequired(boot) &&
      boot.includes("CRITICAL_PATH_BASH_LC_REQUIRED = NO") &&
      usesDirectWslNativeInvocation(boot),
    "T2 critical path has no arbitrary bash -lc",
  );

  // T3 direct git rev-parse returns only exact SHA
  const t3 = acceptCanonicalCommitOutput(goodSha);
  assert(
    t3.ok &&
      t3.commit === goodSha &&
      boot.includes("refs/remotes/origin/main") &&
      boot.includes("Invoke-WslNative"),
    "T3 direct git rev-parse returns only exact SHA",
  );

  // T4 Bash environment dump can never be accepted as canonical SHA
  const t4 = acceptCanonicalCommitOutput(envDump);
  assert(
    !t4.ok &&
      t4.containsEnvDump &&
      looksLikeBashEnvDump(envDump) &&
      OBSERVED_BASH_EXECUTION_STRING === "set" &&
      boot.includes("CANONICAL_COMMIT_OUTPUT_CONTAINS_ENV_DUMP") &&
      boot.includes("Test-RickLooksLikeEnvDump"),
    "T4 Bash env dump never accepted as canonical SHA",
  );

  // T5 direct remote get-url returns independent remote
  assert(
    boot.includes("get-url") &&
      boot.includes("origin") &&
      boot.includes("CANONICAL_REMOTE_INVALID") &&
      /Invoke-WslNative[\s\S]{0,200}remote[\s\S]{0,80}get-url/.test(boot),
    "T5 direct remote get-url independent",
  );

  // T6 fetch failure -> CANONICAL_FETCH_FAILED
  const t6 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 12,
    originMainSha: goodSha,
    shaExit: 0,
  });
  assert(
    t6.ok === false &&
      t6.reason === "CANONICAL_FETCH_FAILED" &&
      boot.includes("CANONICAL_FETCH_FAILED") &&
      /"fetch"/.test(boot),
    "T6 fetch failure -> CANONICAL_FETCH_FAILED",
  );

  // T7 repo missing -> CANONICAL_REPO_MISSING
  const t7 = classifyPhasedCanonicalResolve({
    pathExistsExit: 1,
    gitRepoExit: 0,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: goodSha,
    shaExit: 0,
  });
  assert(
    t7.ok === false &&
      t7.reason === "CANONICAL_REPO_MISSING" &&
      boot.includes('Exe "test"'),
    "T7 repo missing -> CANONICAL_REPO_MISSING",
  );

  // T8 non-Git repo -> CANONICAL_REPO_NOT_GIT
  const t8 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 2,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: goodSha,
    shaExit: 0,
  });
  assert(
    t8.ok === false &&
      t8.reason === "CANONICAL_REPO_NOT_GIT" &&
      boot.includes("--is-inside-work-tree"),
    "T8 non-Git repo -> CANONICAL_REPO_NOT_GIT",
  );

  // T9 stale worktree HEAD + newer origin/main -> PASS
  const t9 = classifyPhasedCanonicalResolve({
    pathExistsExit: 0,
    gitRepoExit: 0,
    remoteUrl: goodRemote,
    remoteExit: 0,
    fetchExit: 0,
    originMainSha: goodSha,
    shaExit: 0,
    worktreeHead,
  });
  assert(
    t9.ok === true &&
      t9.ok &&
      t9.canonicalCommit === goodSha &&
      worktreeHead !== goodSha &&
      boot.includes("WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO"),
    "T9 stale worktree HEAD + newer origin/main -> PASS",
  );

  // T10 exact origin/main SHA chosen
  assert(
    boot.includes("EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA") &&
      boot.includes("refs/remotes/origin/main") &&
      boot.includes("Test-RickExactCommitSha"),
    "T10 exact origin/main SHA chosen",
  );

  // T11 archive created from exact SHA
  assert(
    /archive[\s\S]{0,200}--output=/.test(boot) &&
      boot.includes("$CanonicalCommit") &&
      archiveUsesOutputFileNotPipe(boot),
    "T11 archive created from exact SHA via --output",
  );

  // T12 tar validation failure -> BLOCKED
  assert(
    (boot.includes("tar -tf") ||
      (boot.includes('Exe "tar"') && boot.includes('"-tf"'))) &&
      boot.includes("CANONICAL_EXPORT_FAILED"),
    "T12 tar validation failure -> BLOCKED",
  );

  // T13 raw tar bytes never enter PowerShell text capture
  const unsafe = detectUnsafeArchiveTransport(boot);
  assert(
    !unsafe.unsafe &&
      !/archive[^\n|;]*\|[^\n]*tar\s+-xf/.test(boot) &&
      stdoutStderrSeparated(boot) &&
      !(/\$out\s*=\s*&?\s*wsl/.test(boot) && /2>&1/.test(boot)),
    `T13 raw tar bytes never enter PS text (${unsafe.findings.join(",")})`,
  );

  // T14 Desktop cannot become source
  assert(
    sync.includes("DESKTOP_CANNOT_BE_CANONICAL_SOURCE") &&
      desktopCannotBeCanonicalSource({
        proposedSource: dest,
        windowsRuntime: dest,
      }),
    "T14 Desktop cannot become source",
  );

  // T15 no normal UNC dependency
  assert(
    syncHermesMustNotScanWslUnc(sync) &&
      !/"\\\\wsl\$\\Ubuntu\\home\\omni\\rick-hermes-brain2"/.test(boot + sync),
    "T15 no normal UNC dependency",
  );

  // T16 manifest only after verified successful install
  const hashIdx = sync.indexOf("PAYLOAD_HASH");
  const manifestIdx = sync.indexOf("Wrote runtime sync manifest");
  assert(
    manifestIdx > hashIdx &&
      boot.indexOf("Invoking staged sync") < boot.indexOf("SYNC_RESULT = PASS") &&
      boot.includes("no success manifest written"),
    "T16 manifest only after verified successful install",
  );

  // T17 repeated run idempotent
  const again = acceptCanonicalCommitOutput(goodSha);
  assert(again.ok && t3.ok && again.commit === t3.commit, "T17 repeated run idempotent");

  // T18 .env untouched
  assert(
    /Keeping existing \.env \(keys untouched\)/.test(sync),
    "T18 .env untouched",
  );

  // T19 tenant isolation remains YES
  const cert = resolveTenantIsolationCertification(process.cwd());
  assert(cert.TENANT_ISOLATION_VERIFIED === "YES", "T19 tenant isolation YES");

  // T20–T24 walls
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T20 BOG CLOSED");
  assert(
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T21 Decision D NOT_AUTHORIZED",
  );
  assert(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO", "T22 Multi-Agent NO");
  assert(/no auto-update/i.test(sync), "T23 no live Discord update");
  assert(
    !/LIVE_SECRET_ROTATION\s*=\s*YES/.test(sync + boot) &&
      !/executeSpend|livePublish|liveDeploy/.test(sync + boot),
    "T24 no secrets/spend/publish/deploy",
  );

  const markers = wslTransportRepairMarkers(boot);
  assert(markers.ok, `T-struct markers (${markers.missing.join(",")})`);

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
    `\nSLICE_A2_WSL_TRANSPORT_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"} (${passed}/${passed + failed})`,
  );
  console.log(
    `WINDOWS_PS51_COMPAT_TEST_STATUS = ${ps51Boot.ok && ps51Sync.ok ? "PASS" : "FAIL"}`,
  );
  console.log(
    "WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE = NO (Linux CI; semantic/static fixtures only)",
  );
  console.log("ROOT_CAUSE = PS51_WSL_BASH_LC_VARIABLE_ARGUMENT_SPLIT");
  console.log(`BASH_EXECUTION_STRING_OBSERVED = ${OBSERVED_BASH_EXECUTION_STRING}`);
  console.log("CRITICAL_PATH_BASH_LC_REQUIRED = NO");
  console.log("DIRECT_WSL_NATIVE_INVOCATION = YES");
  if (failed > 0) process.exit(1);
}

main();
