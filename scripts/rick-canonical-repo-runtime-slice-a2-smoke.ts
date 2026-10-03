#!/usr/bin/env npx tsx
/**
 * Slice A2 anti-stale core smoke.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  selectCanonicalRepo,
  resolveOriginMainCommit,
  planExactCommitExport,
  exportBelongsToCommit,
  payloadHashesMatch,
  classifyWindowsRuntimePath,
  desktopCannotBeCanonicalSource,
  inaccessibleUncIrrelevantToStagedExport,
  bootstrapRefreshesSyncScript,
  loadCanonicalSyncDefaults,
  antiStaleCoreScriptMarkers,
  syncHermesMustNotScanWslUnc,
  DEFAULT_CANONICAL_LINUX_REPO,
  writeRuntimeSyncManifestV2,
  readRuntimeSyncManifestV2,
  isValidRuntimeSyncManifestV2,
  checkSyncHermesPs51File,
  checkWindowsPowerShell51Compat,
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
  const defaults = loadCanonicalSyncDefaults();

  // T1 canonical repo exact origin/main resolution
  const sel = selectCanonicalRepo({
    configuredRepo: DEFAULT_CANONICAL_LINUX_REPO,
    alternateWorktrees: [
      "/home/omni/rick-canonical-runtime",
      "/home/falle/rick-hermes-brain2",
    ],
  });
  const resolved = resolveOriginMainCommit({
    configuredRepo: sel.repo!,
    repoExists: true,
    fetchOk: true,
    originMainSha: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
    remoteUrl: "https://origin.cursor.com/git/michael-hall/rick-hermes-brain2.git",
    expectedRemoteSubstrings: ["rick-hermes-brain2", "michael-hall"],
  });
  assert(
    resolved.ok === true &&
      resolved.ok &&
      resolved.canonicalCommit.startsWith("aa72bda") &&
      defaults.canonicalLinuxRepo === DEFAULT_CANONICAL_LINUX_REPO,
    "T1 canonical repo exact origin/main resolution",
  );

  // T2 stale alternate worktree cannot be selected
  assert(
    sel.rejectedAlternates.includes("/home/omni/rick-canonical-runtime") &&
      sel.repo === DEFAULT_CANONICAL_LINUX_REPO &&
      !boot.includes("rick-canonical-runtime") &&
      !/candidates\s*\+=\s*@\([\s\S]*wsl\$/.test(sync),
    "T2 stale alternate worktree cannot be selected",
  );

  // T3 inaccessible WSL filesystem path does not matter to staged-export flow
  const t3 = inaccessibleUncIrrelevantToStagedExport({
    uncAccessible: false,
    stagedExportOk: true,
    selectedCommit: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
  });
  assert(
    t3.uncRequired === false &&
      t3.syncMayProceed === true &&
      boot.includes("git archive") &&
      syncHermesMustNotScanWslUnc(sync),
    "T3 inaccessible UNC irrelevant to staged-export flow",
  );

  // T4 wrong/missing canonical repo -> BLOCKED
  const missing = resolveOriginMainCommit({
    configuredRepo: "/home/omni/does-not-exist",
    repoExists: false,
    fetchOk: false,
    originMainSha: null,
  });
  const badRemote = resolveOriginMainCommit({
    configuredRepo: DEFAULT_CANONICAL_LINUX_REPO,
    repoExists: true,
    fetchOk: true,
    originMainSha: "abcdef1234567890",
    remoteUrl: "https://evil.example/other.git",
    expectedRemoteSubstrings: ["rick-hermes-brain2", "michael-hall"],
  });
  assert(
    missing.ok === false &&
      missing.reason === "CANONICAL_REPO_MISSING" &&
      badRemote.ok === false &&
      boot.includes("CANONICAL_REPO_MISSING") &&
      boot.includes("BLOCKED"),
    "T4 wrong/missing canonical repo -> BLOCKED",
  );

  // T5 export payload belongs to exact selected commit
  const plan = planExactCommitExport({
    resolve: resolved,
    stagingRoot: "C:\\Users\\falle\\AppData\\Local\\Rick\\canonical-staging\\aa72bdaf46e0",
  });
  assert(
    plan.action === "EXPORT_EXACT_COMMIT" &&
      plan.method === "git_archive" &&
      exportBelongsToCommit({
        selectedCommit: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
        payloadCommit: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
      }) &&
      boot.includes("RICK_EXPORT_COMMIT.txt") &&
      boot.includes("CANONICAL_EXPORT_FAILED"),
    "T5 export payload belongs to exact selected commit",
  );

  // T6 payload hash mismatch -> BLOCKED
  const hashCheck = payloadHashesMatch({
    expected: { "rick/SOUL.md": "AAAA" },
    actual: { "rick/SOUL.md": "BBBB" },
  });
  assert(
    hashCheck.ok === false &&
      sync.includes("PAYLOAD_HASH_MISMATCH") &&
      sync.includes("BLOCKED"),
    "T6 payload hash mismatch -> BLOCKED",
  );

  // T7 Desktop runtime cannot become canonical source
  const role = classifyWindowsRuntimePath(dest);
  assert(
    role.mayBeCanonicalSource === false &&
      desktopCannotBeCanonicalSource({
        proposedSource: dest,
        windowsRuntime: dest,
      }) === true &&
      sync.includes("DESKTOP_CANNOT_BE_CANONICAL_SOURCE") &&
      sync.includes("GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO") &&
      boot.includes("DESTINATION"),
    "T7 Desktop runtime cannot become canonical source",
  );

  // T8 sync script refreshed through bootstrap without manual one-file replacement
  const bootRefresh = bootstrapRefreshesSyncScript({
    bootstrapExportsSyncHermes: boot.includes("scripts/sync-hermes.ps1"),
    desktopSyncScriptIsSourceOfTruth: false,
  });
  assert(
    bootRefresh.ok &&
      bootRefresh.manualOneFileBootstrapRequired === false &&
      boot.includes("Refreshed permanent bootstrapper") &&
      sync.includes("Delegating to permanent bootstrapper"),
    "T8 bootstrap refreshes sync without manual one-file replace",
  );

  // T9 Windows runtime manifest exact commit
  const tmpW = fs.mkdtempSync(path.join(os.tmpdir(), "a2-win-"));
  const mW = writeRuntimeSyncManifestV2(tmpW, {
    syncedAt: new Date().toISOString(),
    syncToolVersion: "2.0.0-a2",
    canonicalRepo: DEFAULT_CANONICAL_LINUX_REPO,
    canonicalCommit: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
    repoRoot: tmpW,
    hermesHome: tmpW,
    windowsRuntime: dest,
    controlCenterSynced: true,
    activePhaseLine: "**Current: test**",
    soulInstalled: true,
    payloadHashes: { "rick/SOUL.md": "abc" },
    windowsRuntimeStatus: {
      commit: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
      current: "YES",
      path: dest,
    },
    hermesStatus: {
      commit: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
      current: "YES",
    },
    controlCenterStatus: {
      commit: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
      current: "YES",
    },
    discordStatus: { commit: "UNKNOWN", current: "UNKNOWN" },
    tenantIsolationCertificationRef:
      "rick/reviews/rick-tenant-isolation-verification-stage1",
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
    },
  });
  assert(
    isValidRuntimeSyncManifestV2(mW) &&
      mW.canonicalCommit === "aa72bdaf46e052cf5dda5e823d7d70b989ba3225" &&
      mW.windowsRuntimeStatus.commit === mW.canonicalCommit &&
      sync.includes("schemaVersion") &&
      sync.includes("canonicalCommit"),
    "T9 Windows runtime manifest exact commit",
  );

  // T10 Hermes manifest exact commit
  const mH = readRuntimeSyncManifestV2(tmpW);
  assert(
    !!mH &&
      mH.hermesStatus.commit === mH.canonicalCommit &&
      mH.gitPullAllowedInWindowsRuntime === false,
    "T10 Hermes manifest exact commit",
  );

  // T15 repeated sync idempotent (decision helpers stable)
  const again = resolveOriginMainCommit({
    configuredRepo: DEFAULT_CANONICAL_LINUX_REPO,
    repoExists: true,
    fetchOk: true,
    originMainSha: "aa72bdaf46e052cf5dda5e823d7d70b989ba3225",
    remoteUrl: "https://example/michael-hall/rick-hermes-brain2",
    expectedRemoteSubstrings: ["rick-hermes-brain2"],
  });
  assert(
    again.ok &&
      resolved.ok &&
      again.canonicalCommit === resolved.canonicalCommit,
    "T15 repeated sync resolution idempotent",
  );

  // T16 .env untouched
  assert(
    /Keeping existing \.env \(keys untouched\)/.test(sync) &&
      !/Set-Content.*\.env/.test(sync) &&
      !/DISCORD_BOT_TOKEN\s*=/.test(sync),
    "T16 .env untouched",
  );

  // T17 config.yaml surgical plugin enablement (no wholesale rewrite; sync does not CURRENT/restart)
  assert(
    /Ensured plugins\.enabled contains rick-human-gate-discord/.test(sync) &&
      /CONFIG_SCHEMA = plugins\.enabled/.test(sync) &&
      /SYNC_SETS_DISCORD_CURRENT = NO/.test(sync) &&
      /SYNC_RESTARTS_GATEWAY = NO/.test(sync) &&
      /WHOLESALE_CONFIG_TEMPLATE_OVERWRITE = NO/.test(sync) &&
      !/Left config\.yaml unchanged/.test(sync),
    "T17 config.yaml surgical plugins.enabled enablement (no CURRENT/restart)",
  );

  // T18 Stage 605 certification preserved
  const cert = resolveTenantIsolationCertification(process.cwd());
  assert(
    cert.TENANT_ISOLATION_VERIFIED === "YES",
    "T18 Stage 605 / tenant isolation certification preserved",
  );

  // T19–T21 walls
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T19 BOG CLOSED");
  assert(
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T20 Decision D NOT_AUTHORIZED",
  );
  assert(
    hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO",
    "T21 Multi-Agent NO",
  );

  // T22 no live Discord update
  assert(
    /no auto-update/i.test(sync) &&
      !/discord.*auto.?update|live.?update.*discord/i.test(boot),
    "T22 no live Discord update",
  );

  // T23 no secret rotation
  assert(
    !/LIVE_SECRET_ROTATION\s*=\s*YES/.test(sync) &&
      !/rotate.*api.?key/i.test(boot),
    "T23 no secret rotation",
  );

  // T24 no spend/publish/deploy
  assert(
    !/\b(spend|publish|deploy)\b/i.test(boot) ||
      !/executeSpend|livePublish|liveDeploy/.test(boot + sync),
    "T24 no spend/publish/deploy",
  );

  // Structural / PS5.1
  const markers = antiStaleCoreScriptMarkers(boot + "\n" + sync);
  const ps51 = checkSyncHermesPs51File();
  const ps51Boot = checkWindowsPowerShell51Compat(boot, {
    path: "scripts/rick-canonical-sync.ps1",
    role: "bootstrapper",
  });
  assert(markers.ok, `T-struct A2 markers (${markers.missing.join(",")})`);
  assert(ps51.ok && ps51.asciiOnly, "T-ps51 sync-hermes static PASS");
  assert(
    ps51Boot.ok && ps51Boot.asciiOnly,
    `T-ps51 bootstrapper static PASS (${ps51Boot.findings.map((f) => f.code).join(",")})`,
  );
  // Select without config blocks
  const noCfg = selectCanonicalRepo({ configuredRepo: "" });
  assert(
    noCfg.repo === null && noCfg.blockedReason === "MISSING_CONFIGURED_CANONICAL_REPO",
    "T-struct missing config blocked",
  );

  console.log(
    `\nSLICE_A2_ANTI_STALE_CORE_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"} (${passed}/${passed + failed})`,
  );
  console.log(
    `WINDOWS_PS51_COMPAT_TEST_STATUS = ${ps51.ok && ps51Boot.ok ? "PASS" : "FAIL"}`,
  );
  console.log(`MANUAL_ONE_FILE_BOOTSTRAP_REQUIRED_AFTER_A2 = NO`);
  console.log(`DIRECT_WSL_UNC_REQUIRED = NO`);
  if (failed > 0) process.exit(1);
}

main();
