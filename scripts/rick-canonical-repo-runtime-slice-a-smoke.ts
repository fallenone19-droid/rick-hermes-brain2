#!/usr/bin/env npx tsx
/**
 * CANONICAL_REPO_RUNTIME_INTEGRATION — Slice A smoke.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION
 *
 * Covers: Active-phase parse, runtime sync manifest, CC durable YES,
 * Discord version verify fail-closed. Does NOT open BOG / Decision D / Multi-Agent.
 * Does NOT auto-update Discord.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  activePhaseParseRegexSource,
  parseActivePhaseCurrentLine,
  writeRuntimeSyncManifest,
  readRuntimeSyncManifest,
  isValidRuntimeSyncManifest,
  verifyDiscordRickVersion,
  writeDiscordRickIdentity,
  discordRickIdentityPath,
  pathsReferToSameLocation,
  decideControlCenterSyncAction,
  normalizeFsPathForCompare,
  checkSyncHermesPs51File,
  checkWindowsPowerShell51Compat,
} from "../src/lib/rick-canonical-repo-runtime";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  buildTenantIsolationStatusView,
  buildTenantIsolationPlaceholderReport,
} = require("../control-center/lib/tenant-isolation-status.js");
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
  // T01 — rick-status.ps1 uses **Current:** regex
  const ps1 = fs.readFileSync("scripts/rick-status.ps1", "utf8");
  assert(
    ps1.includes("Pattern '^\\*\\*Current:'") ||
      ps1.includes('Pattern "^\\*\\*Current:"') ||
      /Pattern\s+'?\^\\\*\\\*Current:/.test(ps1),
    "T01 rick-status.ps1 matches **Current:**",
  );
  assert(
    !/Pattern\s+'?\^\\\*\\\*Active(?!:)/.test(ps1),
    "T01b rick-status.ps1 no longer uses **Active alone",
  );

  // T02 — ACTIVE-PHASE parse
  const phaseMd = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
  const current = parseActivePhaseCurrentLine(phaseMd);
  assert(!!current && current.startsWith("**Current:"), "T02 parse **Current:** line");
  assert(
    new RegExp(activePhaseParseRegexSource()).test(current!),
    "T02b regex parity",
  );
  assert(
    /CANONICAL_REPO_RUNTIME_INTEGRATION/.test(current!),
    "T02c Active phase names runtime stage",
  );

  // T03 — sync-hermes writes manifest
  const syncPs1 = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  assert(
    syncPs1.includes("RICK_RUNTIME_SYNC_MANIFEST.json"),
    "T03 sync-hermes writes RICK_RUNTIME_SYNC_MANIFEST.json",
  );
  assert(
    syncPs1.includes("rick-canonical-runtime") &&
      syncPs1.includes("RICK_WSL_CANONICAL_RUNTIME"),
    "T03c sync-hermes mirrors manifest into WSL canonical runtime",
  );
  assert(
    /CANONICAL_REPO_RUNTIME_INTEGRATION/.test(syncPs1) ||
      syncPs1.includes("CANONICAL_REPO_RUNTIME_INTEGRATION"),
    "T03b sync-hermes stamps stage id",
  );

  // T04 — Node manifest writer/reader
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-manifest-"));
  const head = fs
    .readFileSync(".git/HEAD", "utf8")
    .trim()
    .replace(/^ref:\s+/, "");
  let brainHead = "abcdef1";
  try {
    const refPath = path.join(".git", head);
    if (fs.existsSync(refPath)) {
      brainHead = fs.readFileSync(refPath, "utf8").trim().slice(0, 40);
    }
  } catch {
    /* keep stub */
  }
  const written = writeRuntimeSyncManifest(tmp, {
    syncedAt: new Date().toISOString(),
    repoRoot: process.cwd(),
    brainHead: brainHead.length >= 7 ? brainHead : "1234567abcdef",
    hermesHome: tmp,
    windowsRuntime: tmp,
    controlCenterSynced: true,
    activePhaseLine: current!,
    soulInstalled: true,
  });
  assert(isValidRuntimeSyncManifest(written), "T04 write valid manifest");
  assert(!!readRuntimeSyncManifest(tmp), "T04b read back manifest");

  // T05 — invalid manifest rejected
  let threw = false;
  try {
    writeRuntimeSyncManifest(tmp, {
      syncedAt: new Date().toISOString(),
      repoRoot: process.cwd(),
      brainHead: "unknown",
      hermesHome: tmp,
      windowsRuntime: tmp,
      controlCenterSynced: false,
      activePhaseLine: "x",
      soulInstalled: false,
    });
  } catch {
    threw = true;
  }
  assert(threw, "T05 refuse brainHead=unknown");

  // T06 — CC cert YES from durable GAP-04 and/or shipped CC lib snapshot
  const cert = resolveTenantIsolationCertification(process.cwd());
  assert(
    cert.TENANT_ISOLATION_VERIFIED === "YES" &&
      (cert.source === "gap04_durable" ||
        cert.source === "control_center_lib_tenant_isolation_cert_snapshot"),
    "T06 CC certification YES from durable GAP-04",
  );
  const vm = buildTenantIsolationStatusView(
    buildTenantIsolationPlaceholderReport(),
    { rickRoot: process.cwd() },
  );
  assert(
    vm.TENANT_ISOLATION_VERIFIED === "YES" &&
      vm.tenantIsolationVerified === true,
    "T06b CC status view shows YES",
  );
  assert(vm.mutationControlsPresent === false, "T06c mutation controls absent");

  // T07 — fail-closed without durable/HRS/snapshot
  const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cc-cert-"));
  const noSnap = path.join(emptyRoot, "no-tenant-isolation-cert-snapshot.json");
  const noCert = resolveTenantIsolationCertification(emptyRoot, {
    snapshotPath: noSnap,
  });
  assert(
    noCert.TENANT_ISOLATION_VERIFIED === "NO" && noCert.source === "fail_closed",
    "T07 fail-closed without durable/HRS",
  );
  const vmNo = buildTenantIsolationStatusView(
    { composite: { result: "FIXTURE_ONLY", blockingReasons: [] } },
    { rickRoot: emptyRoot, snapshotPath: noSnap },
  );
  assert(vmNo.TENANT_ISOLATION_VERIFIED === "NO", "T07b view NO without durable");

  // T08 — Discord version verify fail-closed missing identity
  const idRoot = fs.mkdtempSync(path.join(os.tmpdir(), "discord-id-"));
  const miss = verifyDiscordRickVersion({
    expectedCommit: "abcdef1234567890",
    identityRoot: idRoot,
  });
  assert(
    !miss.ok &&
      miss.status === "FAIL_CLOSED" &&
      miss.reason === "IDENTITY_ABSENT_OR_INVALID" &&
      miss.autoUpdateAttempted === false,
    "T08 Discord verify fail-closed when identity absent",
  );

  // T09 — mismatch fail-closed
  writeDiscordRickIdentity(discordRickIdentityPath(idRoot), "1111111111111111");
  const mismatch = verifyDiscordRickVersion({
    expectedCommit: "abcdef1234567890",
    identityRoot: idRoot,
  });
  assert(
    !mismatch.ok && mismatch.reason === "COMMIT_MISMATCH",
    "T09 Discord verify COMMIT_MISMATCH",
  );

  // T10 — installed commit match → PENDING (not CURRENT); sync alone cannot CURRENT
  writeDiscordRickIdentity(discordRickIdentityPath(idRoot), "abcdef1234567890");
  const match = verifyDiscordRickVersion({
    expectedCommit: "abcdef1234567890",
    identityRoot: idRoot,
  });
  assert(
    !match.ok &&
      match.status === "PENDING" &&
      match.state === "INSTALLED_PENDING_VERIFICATION" &&
      match.isCurrent === false,
    "T10 Discord verify PENDING when installed matches (not CURRENT)",
  );
  // T11 — walls held in APPROVED receipt
  const approved = fs.readFileSync(
    "rick/reviews/canonical-repo-runtime-integration/CANONICAL_REPO_RUNTIME_INTEGRATION_APPROVED.md",
    "utf8",
  );
  assert(
    /BUSINESS_OPERATIONS_GATE\s*=\s*CLOSED/.test(approved) &&
      /LIVE_AUTHORITY_DECISION_D\s*=\s*NOT_AUTHORIZED/.test(approved) &&
      /MULTI_AGENT_SYSTEM_COMPLETION_STARTED\s*=\s*NO/.test(approved),
    "T11 APPROVED receipt holds walls",
  );
  assert(
    /DISCORD_AUTO_UPDATE\s*=\s*NO/.test(approved) ||
      /Discord auto-update/.test(approved),
    "T11b Discord auto-update not in Slice A",
  );

  // T12 — HRS stage started
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  assert(
    hrs.STAGE_STATUS === "IN_PROGRESS_SLICE_A" ||
      hrs.STAGE_STATUS === "IN_PROGRESS_SLICE_A2" ||
      hrs.SLICE_A_STATUS === "IMPLEMENTED" ||
      hrs.SLICE_A2_STATUS === "IMPLEMENTED",
    "T12 HRS Slice A stamped",
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T12b BOG CLOSED");
  assert(
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T12c Decision D NOT_AUTHORIZED",
  );
  assert(
    hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO",
    "T12d Multi-Agent NO",
  );

  // —— Windows sync self-copy repair (Slice A bounded) ——

  // T13 / T1 — source == destination → safe skip
  const same = decideControlCenterSyncAction({
    sourceRoot: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    destRuntime: "C:/Users/falle/OneDrive/Desktop/rick-hermes-brain/",
  });
  assert(
    same.action === "SKIP_SAME_PATH" &&
      pathsReferToSameLocation(
        "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
        "c:\\users\\falle\\onedrive\\desktop\\rick-hermes-brain",
      ),
    "T13 source==dest → SKIP_SAME_PATH (case/slash normalize)",
  );
  assert(
    syncPs1.includes("Control Center already in runtime location; copy skipped") ||
      syncPs1.includes("SAME_PATH_COPY_REFUSED") ||
      syncPs1.includes("DESKTOP_CANNOT_BE_CANONICAL_SOURCE"),
    "T13b sync-hermes.ps1 emits same-path / destination-only guard",
  );
  assert(
    syncPs1.includes("Test-SameRickPath") &&
      syncPs1.includes("Normalize-RickPath"),
    "T13c sync-hermes.ps1 has robust path compare",
  );

  // T14 / T2 — source != destination → COPY preserved
  const diffPaths = decideControlCenterSyncAction({
    sourceRoot: "\\\\wsl$\\Ubuntu\\home\\omni\\rick-hermes-brain2",
    destRuntime: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
  });
  assert(
    diffPaths.action === "COPY",
    "T14 source!=dest → COPY path preserved",
  );
  assert(
    syncPs1.includes("Copy-Item") &&
      syncPs1.includes("Control Center runtime synced"),
    "T14b different-path copy path still present in sync-hermes.ps1",
  );

  // T15 / T3 — .env untouched semantics remain
  assert(
    /Keeping existing \.env \(keys untouched\)/.test(syncPs1) &&
      !/Set-Content.*\.env/.test(syncPs1) &&
      !/DISCORD_BOT_TOKEN\s*=/.test(syncPs1),
    "T15 .env untouched / no Discord token write in sync-hermes",
  );

  // T16 / T4 — authority walls unchanged by repair
  assert(
    cert.TENANT_ISOLATION_VERIFIED === "YES" &&
      hrs.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO",
    "T16 walls/cert unchanged",
  );
  assert(
    !/BUSINESS_OPERATIONS_GATE\s*=\s*OPEN/.test(syncPs1) &&
      !/LIVE_AUTHORITY_DECISION_D\s*=\s*AUTHORIZED/.test(syncPs1) &&
      !/executeAcceptTenantIsolationVerified/.test(syncPs1),
    "T16b sync-hermes does not open BOG / D / re-ACCEPT",
  );

  // T17 / T5 — manifest still written after Control Center sync path
  const skipIdx = Math.max(
    syncPs1.indexOf("Control Center already in runtime location; copy skipped"),
    syncPs1.indexOf("Control Center runtime synced"),
    syncPs1.indexOf("SAME_PATH_COPY_REFUSED"),
  );
  const manifestIdx = syncPs1.indexOf("RICK_RUNTIME_SYNC_MANIFEST.json");
  assert(
    skipIdx >= 0 && manifestIdx > skipIdx,
    "T17 manifest write remains after Control Center path",
  );
  // Simulate post-skip manifest write still works
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-manifest-skip-"));
  const m2 = writeRuntimeSyncManifest(tmp2, {
    syncedAt: new Date().toISOString(),
    repoRoot: process.cwd(),
    brainHead: brainHead.length >= 7 ? brainHead : "1234567abcdef",
    hermesHome: tmp2,
    windowsRuntime: tmp2,
    controlCenterSynced: true,
    activePhaseLine: current!,
    soulInstalled: true,
  });
  assert(!!readRuntimeSyncManifest(tmp2), "T17b manifest writable after skip semantics");
  assert(m2.controlCenterSynced === true, "T17c controlCenterSynced true on skip-in-place");

  // T18 / T6 — repeated sync decision remains idempotent
  const again = decideControlCenterSyncAction({
    sourceRoot: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    destRuntime: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
  });
  assert(
    again.action === "SKIP_SAME_PATH" && again.action === same.action,
    "T18 repeated same-path decision idempotent",
  );
  assert(
    normalizeFsPathForCompare(
      "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\",
    ) ===
      normalizeFsPathForCompare(
        "c:/users/falle/onedrive/desktop/rick-hermes-brain",
      ),
    "T18b path normalize stable across repeats",
  );

  // —— Windows PowerShell 5.1 parser compatibility ——
  const ps51 = checkSyncHermesPs51File();
  assert(ps51.ok && ps51.asciiOnly, "T19 PS5.1 static compat PASS (ASCII + braces)");
  assert(ps51.requiresPs51, "T19b #Requires -Version 5.1 present");
  assert(
    !/→|—|â†/.test(syncPs1) &&
      [...syncPs1].every((c) => c.charCodeAt(0) <= 127),
    "T20 ASCII-safe output / no Unicode arrows or em-dashes",
  );
  const bootPs1 = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
  // Prefer native wsl -e exe args (no bash -lc). If bash -lc remains elsewhere,
  // it must not use double-quoted && payloads.
  const nativeBoot =
    bootPs1.includes("Invoke-WslNative") &&
    bootPs1.includes("CRITICAL_PATH_BASH_LC_REQUIRED = NO") &&
    !bootPs1.includes('"bash"') &&
    !/"-lc"/.test(bootPs1);
  const legacySafeLc =
    (/wsl[^\n]*bash\s+-lc\s+'[^']*'/.test(syncPs1) ||
      /bash\s+-lc/.test(bootPs1) ||
      (bootPs1.includes('"bash"') && bootPs1.includes('"-lc"'))) &&
    !/wsl[^\n]*bash\s+-lc\s+"[^"]*&&/.test(syncPs1) &&
    !/wsl[^\n]*bash\s+-lc\s+"[^"]*&&/.test(bootPs1);
  assert(
    nativeBoot || legacySafeLc,
    "T21 WSL native invocation or safe single-quoted bash -lc (no PS-visible &&)",
  );
  assert(
    (syncPs1.includes("Control Center already in runtime location; copy skipped") ||
      syncPs1.includes("SAME_PATH_COPY_REFUSED") ||
      syncPs1.includes("DESKTOP_CANNOT_BE_CANONICAL_SOURCE")) &&
      syncPs1.includes("RICK_RUNTIME_SYNC_MANIFEST.json"),
    "T22 PR284 same-path intent + manifest path preserved",
  );
  // Negative fixture: Unicode arrow must fail static check
  const bad = checkWindowsPowerShell51Compat(
    '#Requires -Version 5.1\nWrite-Host "hi → there"\n',
  );
  assert(!bad.ok && bad.findings.some((f) => f.code === "NON_ASCII"), "T23 Unicode fixture fails closed");
  const badAnd = checkWindowsPowerShell51Compat(
    '#Requires -Version 5.1\nif ($true && $false) { }\n',
  );
  assert(
    !badAnd.ok && badAnd.findings.some((f) => f.code === "PS7_STATEMENT_SEPARATOR"),
    "T24 PS7 && fixture fails closed",
  );
  console.log(`WINDOWS_PS51_COMPAT_TEST_STATUS = ${ps51.ok ? "PASS" : "FAIL"}`);
  console.log(`PS51_LIMITATION = ${ps51.limitation}`);

  console.log(`\nSLICE_A_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"} (${passed}/${passed + failed})`);
  if (failed > 0) process.exit(1);
}

main();
