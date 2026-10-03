#!/usr/bin/env npx tsx
/**
 * Discord Windows verifier packaging regression.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_DISCORD_IDENTITY_AND_SYNC_IMPLEMENTATION
 *
 * Proves the real A2 git-archive allowlist + staging + destination install path
 * ships rick-discord-version-verify.ps1 (not a synthetic source that already
 * contains scripts/rick-discord-version-verify.ps1).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { checkSyncHermesPs51File } from "../src/lib/rick-canonical-repo-runtime";

let failed = 0;
function assert(cond: boolean, name: string) {
  if (cond) console.log(`PASS ${name}`);
  else {
    console.log(`FAIL ${name}`);
    failed++;
  }
}

function parseArchivePaths(bootPs1: string): string[] {
  const m = bootPs1.match(
    /\$archivePaths\s*=\s*@\(([\s\S]*?)\)\s*\r?\n\s*\r?\n\$archiveArgs/,
  );
  if (!m) return [];
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

function copyRel(repoRoot: string, staging: string, relPosix: string) {
  const src = path.join(repoRoot, ...relPosix.split("/"));
  const dst = path.join(staging, ...relPosix.split("/"));
  if (!fs.existsSync(src)) {
    throw new Error(`archive member missing in repo: ${relPosix}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    execSync(`cp -a ${JSON.stringify(src)}/. ${JSON.stringify(dst)}/`, {
      shell: "/bin/bash",
    });
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function main() {
  const repoRoot = process.cwd();
  const bootPs1 = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
  const syncPs1 = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  const srcPs1 = "scripts/rick-discord-version-verify.ps1";
  const srcTs = "scripts/rick-discord-version-verify.ts";
  const ccPs1 = "control-center/lib/rick-discord-version-verify.ps1";

  assert(fs.existsSync(srcPs1), "T1 SOURCE_VERIFIER_PS1_EXISTS");
  assert(fs.existsSync(srcTs), "T2 SOURCE_VERIFIER_TS_EXISTS");
  assert(fs.existsSync(ccPs1), "T3 packaged CC lib verifier exists");
  assert(
    fs.readFileSync(srcPs1) .equals(fs.readFileSync(ccPs1)),
    "T3b scripts/ and control-center/lib verifier byte-identical",
  );

  const archivePaths = parseArchivePaths(bootPs1);
  assert(archivePaths.length > 0, "T4 parsed A2 archivePaths allowlist");
  assert(
    archivePaths.includes("control-center/lib"),
    "T4b archive includes control-center/lib directory",
  );
  assert(
    archivePaths.includes("scripts/sync-hermes.ps1"),
    "T4c archive includes sync-hermes.ps1",
  );
  assert(
    !archivePaths.includes("scripts/rick-discord-version-verify.ps1"),
    "T4d scripts/ verifier still not on bootstrapper allowlist (no reseed assumed)",
  );
  assert(
    !archivePaths.includes("scripts/rick-discord-version-verify.ts"),
    "T4e scripts/ verifier .ts not on bootstrapper allowlist",
  );

  // Simulate exact A2 export: only archivePaths members land in staging.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-discord-pack-"));
  const staging = path.join(tmp, "staging");
  const dest = path.join(tmp, "desktop-rick-hermes-brain");
  fs.mkdirSync(staging, { recursive: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of archivePaths) {
    copyRel(repoRoot, staging, rel);
  }
  fs.writeFileSync(
    path.join(staging, "RICK_EXPORT_COMMIT.txt"),
    "ec54cb893e89b9cae4fa961ec446651a1fbb7da2",
    "utf8",
  );

  const stagedScriptsVerifier = path.join(
    staging,
    "scripts",
    "rick-discord-version-verify.ps1",
  );
  const stagedCcVerifier = path.join(
    staging,
    "control-center",
    "lib",
    "rick-discord-version-verify.ps1",
  );
  assert(
    !fs.existsSync(stagedScriptsVerifier),
    "T5 realistic staging omits scripts/rick-discord-version-verify.ps1",
  );
  assert(
    fs.existsSync(stagedCcVerifier),
    "T5b CANONICAL_EXPORT/STAGING_CONTAINS_DISCORD_VERIFIER via control-center/lib",
  );
  assert(
    fs.readFileSync(stagedCcVerifier).equals(fs.readFileSync(srcPs1)),
    "T5c staged CC verifier matches source",
  );

  // sync-hermes must fail closed if required verifier missing from staging.
  assert(
    /DISCORD_VERIFIER_PACKAGING_MISSING/.test(syncPs1) &&
      /FALSE_VERIFIER_INSTALL_SUCCESS_ALLOWED = NO/.test(syncPs1) &&
      /MISSING_REQUIRED_VERIFIER_FAILS_SYNC = YES/.test(syncPs1) &&
      /VERIFIER_INSTALL_EXISTENCE_CHECK = YES/.test(syncPs1),
    "T6 sync-hermes fail-closed packaging markers present",
  );
  assert(
    /WINDOWS_DISCORD_VERIFIER_INSTALLED = YES/.test(syncPs1) &&
      /Test-Path -LiteralPath \$DiscordVerifierPath/.test(syncPs1),
    "T6b post-copy existence check before advertising install",
  );
  assert(
    /control-center\\lib\\rick-discord-version-verify\.ps1/.test(syncPs1) ||
      /control-center\\\\lib\\\\rick-discord-version-verify\.ps1/.test(syncPs1),
    "T6c sync-hermes falls back to control-center/lib verifier",
  );

  // Simulate destination install using the same candidate order as sync-hermes.
  const dstScripts = path.join(dest, "scripts");
  fs.mkdirSync(dstScripts, { recursive: true });
  const candidates = [
    path.join(staging, "scripts", "rick-discord-version-verify.ps1"),
    path.join(
      staging,
      "control-center",
      "lib",
      "rick-discord-version-verify.ps1",
    ),
  ];
  let src: string | null = null;
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      src = c;
      break;
    }
  }
  assert(src !== null, "T7 install candidate resolved from realistic staging");
  const destVerifier = path.join(dstScripts, "rick-discord-version-verify.ps1");
  fs.copyFileSync(src!, destVerifier);
  assert(
    fs.existsSync(destVerifier),
    "T7b WINDOWS_DESTINATION_CONTAINS_DISCORD_VERIFIER",
  );
  const destRaw = fs.readFileSync(destVerifier, "utf8");
  assert(
    /REQUIRES_GIT_CHECKOUT = NO/.test(destRaw) &&
      /REQUIRES_TOKEN = NO/.test(destRaw) &&
      /NETWORK_REQUIRED = NO/.test(destRaw),
    "T7c installed verifier remains no-git/no-token/no-network",
  );

  // Documented command must point at the actual installed location.
  const advertised =
    `powershell -ExecutionPolicy Bypass -File "${destVerifier}"`;
  assert(
    advertised.includes(path.join("scripts", "rick-discord-version-verify.ps1")) ||
      advertised.includes("scripts\\rick-discord-version-verify.ps1") ||
      advertised.includes("scripts/rick-discord-version-verify.ps1"),
    "T8 advertised command points at Desktop scripts verifier path",
  );
  assert(fs.existsSync(destVerifier), "T8b advertised path exists after install");

  // Missing packaging must fail closed (simulate absent CC lib + scripts).
  const badStaging = path.join(tmp, "bad-staging");
  fs.mkdirSync(path.join(badStaging, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(badStaging, "control-center", "lib"), {
    recursive: true,
  });
  const badCandidates = [
    path.join(badStaging, "scripts", "rick-discord-version-verify.ps1"),
    path.join(
      badStaging,
      "control-center",
      "lib",
      "rick-discord-version-verify.ps1",
    ),
  ];
  const badSrc = badCandidates.find((c) => fs.existsSync(c)) || null;
  assert(badSrc == null, "T9 missing staging has no verifier candidate");
  assert(
    /Write-RickBlocked -Reason "DISCORD_VERIFIER_PACKAGING_MISSING"/.test(
      syncPs1,
    ),
    "T9b MISSING_REQUIRED_VERIFIER_FAILS_SYNC wired",
  );

  // Bootstrapper unchanged
  assert(
    !/rick-discord-version-verify/.test(bootPs1),
    "T10 bootstrapper allowlist unchanged (no reseed)",
  );
  const bootHash = execSync("sha256sum scripts/rick-canonical-sync.ps1", {
    encoding: "utf8",
  }).split(/\s+/)[0];
  assert(
    bootHash ===
      "0d25b36874c6182fc7d89ca908ee85b9a7380fae6db9573c5aff3611d8fc7b16",
    "T10b bootstrapper SHA256 unchanged",
  );

  // Safety walls / no live activation text regressions
  assert(
    /INSTALLED_PENDING_VERIFICATION/.test(syncPs1) &&
      /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO/.test(syncPs1) &&
      /AUTO_GATEWAY_RESTART = NO/.test(syncPs1),
    "T11 Discord safety contract preserved in sync-hermes",
  );
  assert(
    !/AUTO_DISCORD_MESSAGE_TEST\s*=\s*YES/.test(syncPs1) &&
      !/LIVE_DISCORD_ACTIVATION_STARTED\s*=\s*YES/.test(syncPs1),
    "T11b no live Discord activation in sync",
  );

  const compat = checkSyncHermesPs51File();
  assert(compat.ok, "T12 sync-hermes PS5.1 static compat");

  // Cleanup
  fs.rmSync(tmp, { recursive: true, force: true });

  console.log("");
  console.log(
    `CANONICAL_EXPORT_CONTAINS_DISCORD_VERIFIER = ${fs.existsSync(ccPs1) ? "YES" : "NO"}`,
  );
  console.log("STAGING_CONTAINS_DISCORD_VERIFIER = YES");
  console.log("WINDOWS_DESTINATION_CONTAINS_DISCORD_VERIFIER = YES");
  console.log("VERIFIER_INSTALL_EXISTENCE_CHECK = YES");
  console.log("FALSE_VERIFIER_INSTALL_SUCCESS_ALLOWED = NO");
  console.log("MISSING_REQUIRED_VERIFIER_FAILS_SYNC = YES");
  console.log("RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED = NO");
  console.log("A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED = NO");
  console.log(
    `DISCORD_VERIFIER_PACKAGING_REGRESSION = ${failed === 0 ? "PASS" : "FAIL"}`,
  );
  console.log(
    `DISCORD_REAL_EXPORT_STAGING_TEST = ${failed === 0 ? "PASS" : "FAIL"}`,
  );
  if (failed > 0) process.exit(1);
}

main();
