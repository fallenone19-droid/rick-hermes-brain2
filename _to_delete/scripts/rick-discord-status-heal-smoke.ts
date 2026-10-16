#!/usr/bin/env npx tsx
/**
 * Smoke: Discord self-heal uses RICK_INSTALLED_COMMIT, daily summary lists
 * landed/failed, and wake drain does not pass bound_head as the activation commit.
 * Fixture Hermes homes only. No live Discord. No merge.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const WIN_TMP = "/mnt/c/Users/falle/AppData/Local/Temp";
const HEAD = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function toWin(p: string): string {
  if (p.startsWith("/mnt/c/")) {
    return "C:" + p.slice("/mnt/c".length).replace(/\//g, "\\");
  }
  return p;
}
const INSTALLED = "d587fe0057a38d78549edb828fdbaf0a0aadc144";

function writeJson(p: string, value: unknown): void {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(value, null, 2) + "\n", "utf8");
}

function ps(script: string, args: string[]): string {
  const winArgs = args.map((a) => (a.startsWith("/mnt/") ? toWin(a) : a));
  return execFileSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", toWin(script), ...winArgs],
    { encoding: "utf8" },
  );
}

function main(): void {
  const root = process.cwd();
  const heal = path.join(root, "scripts/rick-discord-self-heal.ps1");
  const daily = path.join(root, "scripts/rick-discord-daily-summary.ps1");
  const wake = fs.readFileSync(
    path.join(root, "scripts/rick-controller-wake-once.ps1"),
    "utf8",
  );
  const ccWake = fs.readFileSync(
    path.join(root, "control-center/lib/rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.equal(wake, ccWake, "wake-once twins");
  assert.match(wake, /BOUND_HEAD_NOT_ACTIVATION_COMMIT/);
  assert.doesNotMatch(
    wake,
    /elseif \(\$req\.bound_head\) \{ \$expected = \[string\]\$req\.bound_head \}/,
  );
  console.log("PASS wake drain does not activate bound_head");

  const auto = fs.readFileSync(
    path.join(root, "scripts/rick-post-approve-auto-sync.ps1"),
    "utf8",
  );
  const ccAuto = fs.readFileSync(
    path.join(root, "control-center/lib/rick-post-approve-auto-sync.ps1"),
    "utf8",
  );
  assert.equal(auto, ccAuto, "auto-sync twins");
  const mergeSrc = fs.readFileSync(
    path.join(root, "src/lib/rick-discord-human-gate/authorized-merge.ts"),
    "utf8",
  );
  assert.match(mergeSrc, /merge_commit: merge\.mergeCommit \?\? verify\.originMainSha/);
  console.log("PASS merge result carries merge_commit / origin main");

  const pendingHome = fs.mkdtempSync(path.join(WIN_TMP, "rick-heal-pending-"));
  fs.writeFileSync(path.join(pendingHome, "RICK_INSTALLED_COMMIT.txt"), INSTALLED, "utf8");
  writeJson(path.join(pendingHome, "DISCORD_RICK_IDENTITY.json"), {
    kind: "discord_rick_identity",
    activationState: "INSTALLED_PENDING_VERIFICATION",
    installedCommit: INSTALLED,
    verifiedCommit: null,
  });
  const pendingOut = ps(heal, ["-HermesHome", pendingHome, "-DryRun"]);
  assert.match(pendingOut, /SELF_HEAL=WOULD_ACTIVATE/);
  assert.match(pendingOut, new RegExp("ACTIVATION_COMMIT=" + INSTALLED));
  assert.match(pendingOut, /ACTIVATION_COMMIT_SOURCE=RICK_INSTALLED_COMMIT/);
  assert.match(pendingOut, /BOUND_HEAD_NOT_ACTIVATION_COMMIT=YES/);
  assert.doesNotMatch(pendingOut, new RegExp(HEAD));
  console.log("PASS pending identity would activate installed commit");

  const autoPs1 = path.join(root, "scripts/rick-post-approve-auto-sync.ps1");
  const resolveOut = ps(autoPs1, [
    "-ResolveOnly",
    "-HermesHome",
    pendingHome,
    "-ExpectedCommit",
    HEAD,
    "-GateId",
    "dhg_test",
    "-PrNumber",
    "456",
  ]);
  assert.match(resolveOut, /RESOLVE_ONLY=YES/);
  assert.match(resolveOut, /EXPECTED_COMMIT_IGNORED_NOT_INSTALLED=YES/);
  assert.match(resolveOut, new RegExp("caller=" + HEAD));
  assert.match(resolveOut, new RegExp("ACTIVATION_COMMIT=" + INSTALLED));
  assert.match(resolveOut, /ACTIVATION_COMMIT_SOURCE=RICK_INSTALLED_COMMIT_AFTER_SYNC/);
  assert.doesNotMatch(resolveOut, /CANONICAL_SYNC=PASS/);
  console.log("PASS resolve-only ignores branch head and uses installed commit");

  const currentHome = fs.mkdtempSync(path.join(WIN_TMP, "rick-heal-current-"));
  fs.writeFileSync(path.join(currentHome, "RICK_INSTALLED_COMMIT.txt"), INSTALLED, "utf8");
  writeJson(path.join(currentHome, "DISCORD_RICK_IDENTITY.json"), {
    kind: "discord_rick_identity",
    activationState: "ACTIVE_VERIFIED_CURRENT",
    installedCommit: INSTALLED,
    verifiedCommit: INSTALLED,
  });
  const currentOut = ps(heal, ["-HermesHome", currentHome, "-DryRun"]);
  assert.match(currentOut, /SELF_HEAL=NOT_NEEDED/);
  console.log("PASS current identity skips heal");

  const dayHome = fs.mkdtempSync(path.join(WIN_TMP, "rick-daily-"));
  fs.mkdirSync(path.join(dayHome, "rick-discord-status"), { recursive: true });
  fs.writeFileSync(path.join(dayHome, "RICK_INSTALLED_COMMIT.txt"), INSTALLED, "utf8");
  writeJson(path.join(dayHome, "DISCORD_RICK_IDENTITY.json"), {
    kind: "discord_rick_identity",
    activationState: "ACTIVE_VERIFIED_CURRENT",
    installedCommit: INSTALLED,
    verifiedCommit: INSTALLED,
  });
  const now = new Date().toISOString();
  const events = [
    {
      at: now,
      kind: "landed",
      pr: "456",
      gate_id: "dhg_test",
      commit: INSTALLED,
      discord_state: "ACTIVE_VERIFIED_CURRENT",
      detail: "sync pass",
    },
    {
      at: now,
      kind: "failed",
      pr: "455",
      gate_id: "dhg_old",
      commit: HEAD,
      discord_state: "INSTALLED_PENDING_VERIFICATION",
      detail: "COMMIT_MISMATCH expected branch head",
    },
  ]
    .map((e) => JSON.stringify(e))
    .join("\n");
  fs.writeFileSync(path.join(dayHome, "rick-discord-status/events.jsonl"), events + "\n", "utf8");
  const dayOut = ps(daily, ["-HermesHome", dayHome, "-DryRun", "-Force"]);
  assert.match(dayOut, /DAILY_SUMMARY=DRY_RUN/);
  assert.match(dayOut, /DAILY_SUMMARY_LANDED=1/);
  assert.match(dayOut, /DAILY_SUMMARY_FAILED=1/);
  assert.match(dayOut, /RICK DAILY/);
  assert.match(dayOut, /PR 456/);
  assert.match(dayOut, /COMMIT_MISMATCH/);
  assert.match(dayOut, /ACTIVE_VERIFIED_CURRENT/);
  assert.equal(fs.existsSync(path.join(dayHome, "rick-discord-status/LAST_DAILY.json")), false);
  console.log("PASS daily summary lists landed and failed without posting");

  const divergeHome = fs.mkdtempSync(path.join(WIN_TMP, "rick-heal-diverge-"));
  const fileSha = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const originSha = "cccccccccccccccccccccccccccccccccccccccc";
  fs.writeFileSync(path.join(divergeHome, "RICK_INSTALLED_COMMIT.txt"), fileSha, "utf8");
  writeJson(path.join(divergeHome, "DISCORD_RICK_IDENTITY.json"), {
    kind: "discord_rick_identity",
    activationState: "INSTALLED_PENDING_VERIFICATION",
    installedCommit: originSha,
    verifiedCommit: null,
  });
  const divergeOut = ps(heal, [
    "-HermesHome",
    divergeHome,
    "-DryRun",
    "-OriginMainSha",
    originSha,
  ]);
  // Sync stamps only after PASS, so an identity ahead of the stamp is a sync that did not pass.
  assert.doesNotMatch(divergeOut, /INSTALLED_COMMIT_RESTAMPED/);
  assert.match(divergeOut, /SELF_HEAL=FAIL/);
  assert.match(divergeOut, new RegExp("BLOCKER=SYNC_NOT_PASSED file=" + fileSha + " identity=" + originSha));
  assert.equal(fs.readFileSync(path.join(divergeHome, "RICK_INSTALLED_COMMIT.txt"), "utf8").trim(), fileSha);
  console.log("PASS identity ahead of the stamp is reported, never re-stamped");

  console.log("RICK_DISCORD_STATUS_HEAL_SMOKE=PASS");
}

main();
