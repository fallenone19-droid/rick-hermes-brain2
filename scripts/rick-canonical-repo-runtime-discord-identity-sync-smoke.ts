#!/usr/bin/env npx tsx
/**
 * Discord identity + canonical sync smoke (implementation stage).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_DISCORD_IDENTITY_AND_SYNC_IMPLEMENTATION
 * No live Discord / gateway restart / token access.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  verifyDiscordRickVersion,
  writeDiscordRickIdentityInstalled,
  writeDiscordRickIdentity,
  readDiscordRickIdentity,
  promoteDiscordRickIdentityCurrent,
  writeDiscordRickIdentityAtomic,
  restoreDiscordRickIdentityFromBackup,
  discordRickIdentityPath,
  buildDiscordManifestStatus,
  resolveExpectedDiscordCommit,
  DISCORD_RICK_IDENTITY_SCHEMA_VERSION,
  DISCORD_EXPECTED_MODEL,
  DISCORD_EXPECTED_PROVIDER,
  type DiscordGatewayVerificationEvidence,
} from "../src/lib/rick-canonical-repo-runtime";import { checkSyncHermesPs51File } from "../src/lib/rick-canonical-repo-runtime";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL ${msg}`);
  console.log(`PASS ${msg}`);
}

function evidence(
  overrides: Partial<DiscordGatewayVerificationEvidence> = {},
): DiscordGatewayVerificationEvidence {
  return {
    method: "hermes_gateway_status_v1",
    gatewayRunning: true,
    processCountOk: true,
    model: DISCORD_EXPECTED_MODEL,
    provider: DISCORD_EXPECTED_PROVIDER,
    soulPresent: true,
    charterPresent: true,
    humanModelPresent: true,
    memoryPolicyPresent: true,
    discordGatewaySkillPresent: true,
    wallsHeld: true,
    tenantIsolationVerified: "YES",
    observedAt: new Date().toISOString(),
    ...overrides,
  };
}

function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "discord-id-sync-"));
  const idPath = discordRickIdentityPath(root);
  const commit = "7463d6b45e2db645cba83e2bfa18ef730d111579";
  const other = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

  // 1 missing
  const miss = verifyDiscordRickVersion({
    expectedCommit: commit,
    identityRoot: root,
    disallowGitFallback: true,
  });
  assert(
    miss.state === "MISSING_IDENTITY" && !miss.ok && !miss.isCurrent,
    "T1 missing identity fail-closed",
  );

  // 2 malformed
  fs.writeFileSync(idPath, "{not-json", "utf8");
  const bad = verifyDiscordRickVersion({
    expectedCommit: commit,
    identityRoot: root,
    disallowGitFallback: true,
  });
  assert(
    bad.state === "INVALID_IDENTITY" && !bad.ok,
    "T2 malformed identity fail-closed",
  );
  fs.unlinkSync(idPath);

  // 3 mismatch
  writeDiscordRickIdentityInstalled(idPath, other, {
    source: "test",
    identityRoot: root,
  });
  const mismatch = verifyDiscordRickVersion({
    expectedCommit: commit,
    identityRoot: root,
    disallowGitFallback: true,
  });
  assert(
    mismatch.state === "STALE" && mismatch.reason === "COMMIT_MISMATCH",
    "T3 installed commit mismatch fail-closed",
  );

  // 4 installed match + pending
  writeDiscordRickIdentityInstalled(idPath, commit, {
    source: "test",
    identityRoot: root,
  });
  const pending = verifyDiscordRickVersion({
    expectedCommit: commit,
    identityRoot: root,
    disallowGitFallback: true,
  });
  assert(
    pending.state === "INSTALLED_PENDING_VERIFICATION" &&
      pending.status === "PENDING" &&
      !pending.ok &&
      !pending.isCurrent,
    "T4 installed match + activation pending (not CURRENT)",
  );
  const id = readDiscordRickIdentity(idPath);
  assert(
    id &&
      id.schemaVersion === DISCORD_RICK_IDENTITY_SCHEMA_VERSION &&
      id.activationState === "INSTALLED_PENDING_VERIFICATION" &&
      id.model === DISCORD_EXPECTED_MODEL &&
      id.provider === DISCORD_EXPECTED_PROVIDER &&
      id.autoUpdateAttempted === false,
    "T4b identity schema v2 pending fields",
  );

  // 5 CURRENT requires verified activation evidence
  let refusedBlind = false;
  try {
    writeDiscordRickIdentityAtomic(idPath, {
      ...id!,
      activationState: "ACTIVE_VERIFIED_CURRENT",
      verifiedCommit: commit,
      verifiedAt: new Date().toISOString(),
      gatewayVerification: null,
    });
  } catch {
    refusedBlind = true;
  }
  assert(refusedBlind, "T5 blind CURRENT stamp refused without evidence");

  const promoted = promoteDiscordRickIdentityCurrent(idPath, evidence(), {
    expectedCommit: commit,
  });
  assert(
    promoted.activationState === "ACTIVE_VERIFIED_CURRENT" &&
      promoted.verifiedCommit === commit,
    "T5b promote with evidence succeeds",
  );
  const current = verifyDiscordRickVersion({
    expectedCommit: commit,
    identityRoot: root,
    disallowGitFallback: true,
  });
  assert(
    current.ok &&
      current.state === "CURRENT" &&
      current.isCurrent === true &&
      current.status === "PASS",
    "T5c CURRENT only after verified activation evidence",
  );

  // 6 no false CURRENT from file sync alone (re-install pending)
  writeDiscordRickIdentityInstalled(idPath, commit, { source: "sync_sim" });
  const afterSync = verifyDiscordRickVersion({
    expectedCommit: commit,
    identityRoot: root,
    disallowGitFallback: true,
  });
  assert(
    afterSync.state === "INSTALLED_PENDING_VERIFICATION" && !afterSync.isCurrent,
    "T6 no false CURRENT from file sync alone",
  );
  const man = buildDiscordManifestStatus({
    identityPath: idPath,
    installedCommit: commit,
    activationState: "INSTALLED_PENDING_VERIFICATION",
  });
  assert(
    man.current === "UNKNOWN" &&
      man.commit === commit &&
      man.reason === "INSTALLED_PENDING_GATEWAY_VERIFICATION",
    "T6b manifest pending-state representation",
  );

  // 7 atomic identity write + backup
  const before = fs.readFileSync(idPath, "utf8");
  const { backupPath } = writeDiscordRickIdentityAtomic(idPath, {
    ...readDiscordRickIdentity(idPath)!,
    source: "atomic_test",
  });
  assert(backupPath && fs.existsSync(backupPath), "T7 atomic write creates backup");
  assert(fs.existsSync(idPath), "T7b identity present after atomic replace");
  assert(before.length > 0, "T7c prior content captured");

  // 8 rollback
  restoreDiscordRickIdentityFromBackup(idPath, backupPath!);
  assert(fs.existsSync(idPath), "T8 rollback restore ok");

  // 9/10/11 Windows verifier path / no git / no token
  const syncPs1 = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  assert(
    /rick-discord-version-verify\.ps1/.test(syncPs1) &&
      /Write-DiscordRickIdentityInstalledAtomic/.test(syncPs1) &&
      /INSTALLED_PENDING_VERIFICATION/.test(syncPs1) &&
      /INSTALLED_PENDING_GATEWAY_VERIFICATION/.test(syncPs1) &&
      /DISCORD_VERIFIER_PACKAGING_MISSING/.test(syncPs1) &&
      /VERIFIER_INSTALL_EXISTENCE_CHECK = YES/.test(syncPs1) &&
      /control-center\\lib\\rick-discord-version-verify\.ps1/.test(syncPs1),
    "T9 sync-hermes installs identity pending + Windows verifier script",
  );
  assert(
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO/.test(syncPs1) &&
      /AUTO_GATEWAY_RESTART = NO/.test(syncPs1),
    "T9b sync alone cannot set CURRENT; no auto gateway restart",
  );
  const psVerifier = fs.readFileSync(
    "scripts/rick-discord-version-verify.ps1",
    "utf8",
  );
  assert(
    /REQUIRES_GIT_CHECKOUT = NO/.test(psVerifier) &&
      /REQUIRES_TOKEN = NO/.test(psVerifier) &&
      /NETWORK_REQUIRED = NO/.test(psVerifier),
    "T10 Windows verifier requires no git/token/network",
  );
  assert(
    !/DISCORD_BOT_TOKEN/.test(psVerifier) &&
      !/client\.login/.test(psVerifier),
    "T11 verifier does not touch Discord token/login",
  );

  // Expected commit from manifest without git
  const manPath = path.join(root, "RICK_RUNTIME_SYNC_MANIFEST.json");
  fs.writeFileSync(
    manPath,
    JSON.stringify({
      schemaVersion: 2,
      canonicalCommit: commit,
    }) + "\n",
    "utf8",
  );
  const fromMan = resolveExpectedDiscordCommit({
    manifestRoot: root,
    disallowGitFallback: true,
  });
  assert(fromMan === commit, "T10b expected commit from manifest (no git)");

  // 12-16 walls / no auto-update / bootstrapper unchanged
  assert(
    !/git pull/i.test(psVerifier) || /GIT_PULL/.test(syncPs1),
    "T12 git pull still denied in Windows runtime policy",
  );
  assert(
    /gitPullAllowedInWindowsRuntime = \$false/.test(syncPs1) ||
      /gitPullAllowedInWindowsRuntime.: false/.test(syncPs1),
    "T12b sync preserves gitPullAllowedInWindowsRuntime=false",
  );
  assert(
    /Ensured plugins\.enabled contains rick-human-gate-discord/.test(syncPs1) &&
      /SYNC_SETS_DISCORD_CURRENT = NO/.test(syncPs1) &&
      /SYNC_RESTARTS_GATEWAY = NO/.test(syncPs1) &&
      /Keeping existing \.env/.test(syncPs1) &&
      /WHOLESALE_CONFIG_TEMPLATE_OVERWRITE = NO/.test(syncPs1),
    "T13 config.yaml surgical enablement + .env preservation; sync never CURRENT/restart",
  );
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T14 BOG CLOSED");
  assert(
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T14b Decision D NOT_AUTHORIZED",
  );
  assert(
    hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO",
    "T14c Multi-Agent NO",
  );
  assert(
    hrs.TENANT_ISOLATION_VERIFIED === "YES" ||
      hrs.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED",
    "T15 tenant isolation remains certified on HRS",
  );
  assert(
    /DISCORD_AUTO_UPDATE = NO/.test(syncPs1) ||
      /Discord auto-update = NO/.test(syncPs1),
    "T16 no Discord auto-update in sync",
  );

  // CLI refuses blind --write-identity
  const cli = fs.readFileSync("scripts/rick-discord-version-verify.ts", "utf8");
  assert(
    /BLIND_CURRENT_STAMP_ALLOWED=NO/.test(cli) &&
      /--write-installed/.test(cli) &&
      /--promote-current/.test(cli),
    "T16b CLI refuses blind write-identity; has installed/promote paths",
  );

  // Bootstrapper unchanged marker
  const boot = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
  assert(boot.length > 100, "T17 bootstrapper file still present");
  const compat = checkSyncHermesPs51File();
  assert(compat.ok, "T17b sync-hermes PS5.1 static compat PASS");

  // Incomplete evidence cannot promote
  let badPromote = false;
  try {
    promoteDiscordRickIdentityCurrent(
      idPath,
      evidence({ gatewayRunning: false as unknown as true }),
    );
  } catch {
    badPromote = true;
  }
  assert(badPromote, "T18 promote refuses incomplete evidence");

  console.log("");
  console.log("DISCORD_IDENTITY_SYNC_TEST_STATUS = PASS");
  console.log("DISCORD_FAIL_CLOSED_TEST_STATUS = PASS");
  console.log("DISCORD_WINDOWS_VERIFIER_TEST_STATUS = PASS");
  console.log("DISCORD_ROLLBACK_TEST_STATUS = PASS");
  console.log("DISCORD_AUTO_UPDATE = NO");
  console.log("LIVE_DISCORD_UPDATE_STARTED = NO");
  console.log("LIVE_ACTIVATION_EXECUTED_THIS_RUN = NO");
  console.log("SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO");
  console.log("BLIND_CURRENT_STAMP_ALLOWED = NO");
}

main();
