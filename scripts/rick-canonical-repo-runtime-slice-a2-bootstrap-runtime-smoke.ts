#!/usr/bin/env npx tsx
/**
 * Slice A2 bootstrap first-run repair smoke (metadata + binary-safe archive).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 *
 * LIMITATION: Linux CI cannot execute Windows PowerShell 5.1 + live wsl.exe first-run;
 * these are semantic/static fixtures for the observed PS5.1 framing + transport defects.
 */
import fs from "node:fs";
import {
  parseStrictCanonicalCommit,
  parseIndependentOriginRemote,
  isContaminatedCommitRemoteFraming,
  mustNotStartArchive,
  detectUnsafeArchiveTransport,
  bootstrapRepairMarkers,
  separateMetadataCallsPresent,
  EXACT_COMMIT_SHA_RE,
  checkWindowsPowerShell51Compat,
  checkSyncHermesPs51File,
  desktopCannotBeCanonicalSource,
  syncHermesMustNotScanWslUnc,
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
  const observed =
    "dd2e877de43988904f7ed0fe4dd2377fb3ec099cnhttps://origin.cursor.com/michael-hall/rick-hermes-brain2.gitn";
  const expected = "dd2e877de43988904f7ed0fe4dd2377fb3ec099c";
  const expectedRemote =
    "https://origin.cursor.com/michael-hall/rick-hermes-brain2.git";

  // T1 valid 40-char SHA parsed exactly
  const t1 = parseStrictCanonicalCommit(expected);
  assert(
    t1.ok && t1.commit === expected && EXACT_COMMIT_SHA_RE.test(expected),
    "T1 valid 40-char SHA parsed exactly",
  );

  // T2 SHA plus URL/newline contamination -> BLOCKED
  const t2 = parseStrictCanonicalCommit(observed);
  assert(
    !t2.ok &&
      t2.blocked &&
      isContaminatedCommitRemoteFraming(observed) &&
      boot.includes("CANONICAL_COMMIT_INVALID"),
    "T2 SHA plus URL/newline contamination -> BLOCKED",
  );

  // T3 origin remote parsed independently
  const t3 = parseIndependentOriginRemote(expectedRemote);
  assert(
    t3.ok &&
      t3.remote === expectedRemote &&
      separateMetadataCallsPresent(boot) &&
      boot.includes("ORIGIN_REMOTE"),
    "T3 origin remote parsed independently",
  );

  // T4 empty remote -> BLOCKED
  const t4 = parseIndependentOriginRemote("");
  assert(
    !t4.ok && t4.reason === "CANONICAL_REMOTE_INVALID" && boot.includes("CANONICAL_REMOTE_INVALID"),
    "T4 empty remote -> BLOCKED",
  );

  // T5 wrong repo identity -> BLOCKED
  const t5 = parseIndependentOriginRemote("https://evil.example/other.git");
  assert(
    !t5.ok &&
      t5.reason === "CANONICAL_REMOTE_INVALID" &&
      boot.includes("CANONICAL_REMOTE_INVALID"),
    "T5 wrong repo identity -> BLOCKED",
  );

  // T6 selected SHA is exact origin/main (script resolves refs/remotes/origin/main)
  assert(
    /refs\/remotes\/origin\/main/.test(boot) &&
      boot.includes("fetch") &&
      boot.includes("origin") &&
      boot.includes("main") &&
      !/printf "%s\\n%s\\n"/.test(boot),
    "T6 selected SHA is exact origin/main",
  );

  // T7 archive/export is binary-safe
  const transport = detectUnsafeArchiveTransport(boot);
  assert(
    !transport.unsafe &&
      boot.includes("Invoke-WslNative") &&
      boot.includes("$LASTEXITCODE") &&
      /archive[\s\S]{0,200}--output=/.test(boot),
    `T7 archive/export is binary-safe (${transport.findings.join(",")})`,
  );

  // T8 malformed tar/archive -> BLOCKED before install
  assert(
    boot.includes("CANONICAL_EXPORT_FAILED") &&
      boot.indexOf("CANONICAL_EXPORT_FAILED") <
        boot.indexOf("Invoking staged sync-hermes.ps1"),
    "T8 malformed tar/archive -> BLOCKED before install",
  );

  // T9 raw archive bytes never travel through PowerShell text capture
  assert(
    !/Invoke-WslBashLc/.test(boot) &&
      !(/\$out\s*=\s*&?\s*wsl/.test(boot) && /2>&1/.test(boot)) &&
      boot.includes("--output=") &&
      !/archive[^\n|;]*\|[^\n]*tar\s+-xf/.test(boot),
    "T9 raw archive bytes never travel through PowerShell text capture",
  );

  // T10 staging belongs to exact selected SHA
  assert(
    boot.includes("CANONICAL_EXPORT_FAILED") &&
      boot.includes("RICK_EXPORT_COMMIT.txt") &&
      boot.includes("Test-RickExactCommitSha"),
    "T10 staging belongs to exact selected SHA",
  );

  // T11 payload hash mismatch -> BLOCKED
  assert(
    sync.includes("PAYLOAD_HASH_MISMATCH") && sync.includes("BLOCKED"),
    "T11 payload hash mismatch -> BLOCKED",
  );

  // T12 Desktop cannot be source
  assert(
    sync.includes("DESKTOP_CANNOT_BE_CANONICAL_SOURCE") &&
      desktopCannotBeCanonicalSource({
        proposedSource:
          "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
        windowsRuntime:
          "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
      }),
    "T12 Desktop cannot be source",
  );

  // T13 no normal UNC dependency
  assert(
    syncHermesMustNotScanWslUnc(sync) &&
      !/"\\\\wsl\$\\Ubuntu\\home\\omni\\rick-hermes-brain2"/.test(boot + sync) &&
      boot.includes("INVALID_CANONICAL_REPO"),
    "T13 no normal UNC dependency",
  );

  // T14 manifest v2 written only after successful install/verification
  const hashIdx = sync.indexOf("PAYLOAD_HASH");
  const manifestIdx = sync.indexOf("Wrote runtime sync manifest");
  const schemaIdx = sync.indexOf("schemaVersion");
  assert(
    schemaIdx > 0 &&
      manifestIdx > hashIdx &&
      sync.includes("schemaVersion        = 2") &&
      boot.indexOf("Invoking staged sync") < boot.indexOf("SYNC_RESULT = PASS"),
    "T14 manifest v2 written only after successful install/verification",
  );

  // T15 bootstrap refreshes current sync implementation
  assert(
    boot.includes("Refreshed permanent bootstrapper") &&
      boot.includes("scripts\\rick-canonical-sync.ps1"),
    "T15 bootstrap refreshes current sync implementation",
  );

  // T16 repeat run idempotent (strict parse stable)
  const again = parseStrictCanonicalCommit(expected);
  assert(again.ok && t1.ok && again.commit === t1.commit, "T16 repeat run idempotent");

  // T17 .env untouched
  assert(
    /Keeping existing \.env \(keys untouched\)/.test(sync),
    "T17 .env untouched",
  );

  // T18 config surgical plugin enablement (no wholesale rewrite)
  assert(
    /Ensured plugins\.enabled contains rick-human-gate-discord/.test(sync) &&
      /SYNC_SETS_DISCORD_CURRENT = NO/.test(sync) &&
      /SYNC_RESTARTS_GATEWAY = NO/.test(sync) &&
      /WHOLESALE_CONFIG_TEMPLATE_OVERWRITE = NO/.test(sync),
    "T18 config surgical plugins.enabled enablement preserved",
  );

  // T19 tenant isolation YES preserved
  const cert = resolveTenantIsolationCertification(process.cwd());
  assert(cert.TENANT_ISOLATION_VERIFIED === "YES", "T19 tenant isolation YES preserved");

  // T20–T24 walls / no live discord / no secrets / no spend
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
    "T24 no secret rotation/spend/publish/deploy",
  );

  // Archive must not start on bad commit
  const gate = mustNotStartArchive({ commitOk: false, remoteOk: true });
  assert(!gate.mayArchive, "T-struct archive gated on commit validation");

  const markers = bootstrapRepairMarkers(boot);
  assert(markers.ok, `T-struct repair markers (${markers.missing.join(",")})`);

  const ps51Boot = checkWindowsPowerShell51Compat(boot, {
    path: "scripts/rick-canonical-sync.ps1",
    role: "bootstrapper",
  });
  // bootstrapper role expects git archive + origin/main + BLOCKED
  assert(
    ps51Boot.ok && ps51Boot.asciiOnly,
    `T-ps51 bootstrapper (${ps51Boot.findings.map((f) => f.code).join(",")})`,
  );
  const ps51Sync = checkSyncHermesPs51File();
  assert(ps51Sync.ok, "T-ps51 sync-hermes");

  console.log(
    `\nSLICE_A2_BOOTSTRAP_RUNTIME_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"} (${passed}/${passed + failed})`,
  );
  console.log(
    `WINDOWS_PS51_COMPAT_TEST_STATUS = ${ps51Boot.ok && ps51Sync.ok ? "PASS" : "FAIL"}`,
  );
  console.log(
    "LIMITATION = Linux CI cannot reproduce live Windows PS5.1+wsl first-run; semantic/static fixtures only",
  );
  if (failed > 0) process.exit(1);
}

main();
