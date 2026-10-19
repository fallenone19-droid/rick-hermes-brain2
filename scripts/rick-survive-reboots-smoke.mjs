/**
 * Survive-reboots contracts.
 * Cloud has no Windows PowerShell. This checks the decision module, the
 * human-gate classification of the Update proposal, and the logon script.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UPDATE_REQUESTED_ACTION } from "../control-center/lib/reboot-recovery.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function pass(message) {
  console.log(`PASS ${message}`);
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function loadNamedRe(src, name) {
  const matcher = new RegExp(
    "const " + name + " =\\s*\\n?\\s*(/[\\s\\S]*?/[a-z]*);",
  );
  const found = src.match(matcher);
  assert.ok(found, name);
  const literal = found[1].match(/^\/([\s\S]*)\/([a-z]*)$/);
  assert.ok(literal, name);
  return new RegExp(literal[1], literal[2]);
}

function main() {
  const classify = read("src/lib/rick-human-gate-policy/classify.ts");
  const pc = loadNamedRe(classify, "PC_RE");
  assert.equal(pc.test(UPDATE_REQUESTED_ACTION), true);
  for (const name of [
    "LAND_RE",
    "SPEND_RE",
    "PUBLIC_RE",
    "SPEAK_RE",
    "POWERS_RE",
    "DESTRUCT_RE",
    "ROADMAP_RE",
  ]) {
    assert.equal(loadNamedRe(classify, name).test(UPDATE_REQUESTED_ACTION), false, name);
  }
  pass("Update proposal classifies as Michael's PC, not another gate");

  const ps1 = read("scripts/rick-survive-reboots.ps1");
  const libCopy = read("control-center/lib/rick-survive-reboots.ps1");
  assert.equal(ps1, libCopy);
  pass("control-center copy matches scripts/");

  assert.match(ps1, /\/SC ONLOGON/);
  assert.doesNotMatch(ps1, /\/SC MINUTE/);
  assert.match(ps1, /WindowStyle Hidden/);
  assert.match(ps1, /New-RickHiddenTr/);
  // A task still on the old wscript wrapper is kept (a non-admin sync cannot re-create an at-logon task); its .vbs is still written.
  assert.match(ps1, /Test-RickLegacyWscriptExec -Command \(\[string\]\$exec\.Command\) -Arguments \(\[string\]\$exec\.Arguments\) -CmdPath \$CmdPath\) \{ return "LEGACY" \}/);
  assert.match(ps1, /Join-Path \$HermesHome "rick-survive-reboots-launch\.vbs"/);
  assert.match(ps1, /NOTE=RUN_Install-RickHiddenTasks/);
  assert.match(ps1, /gateway restart/);
  assert.match(ps1, /gateway status/);
  assert.match(ps1, /rick-control-center-keepalive\.ps1/);
  assert.match(ps1, /rick-gates-ref-poll\.ps1/);
  assert.match(ps1, /127\.0\.0\.1:8788\/api\/health/);
  assert.match(ps1, /LAST_REBOOT\.json/);
  assert.match(ps1, /LAST_REBOOT_RECOVERED=/);
  assert.equal(ps1.includes(UPDATE_REQUESTED_ACTION), true);
  assert.match(ps1, /discord\[\\s\\S\]\{0,80\}\(disconnect\|offline\|failed\|error\)/);
  pass("logon recovery covers Rick, keepalive, gate poll, and Discord");

  const cmd = ps1.match(/\$cmdBody = @"([\s\S]*?)"@/);
  assert.ok(cmd);
  assert.match(cmd[1], /-Once/);
  assert.doesNotMatch(cmd[1], /ApplyUpdateActiveHours/);
  pass("logon launcher runs -Once and does not apply Update settings");

  const applyStart = ps1.indexOf("function Apply-WindowsUpdateActiveHours");
  const applyEnd = ps1.indexOf("\nfunction ", applyStart + 10);
  assert.ok(applyStart > 0 && applyEnd > applyStart);
  const applyBody = ps1.slice(applyStart, applyEnd);
  const outside = ps1.slice(0, applyStart) + ps1.slice(applyEnd);
  assert.match(applyBody, /WindowsUpdate\\UX\\Settings/);
  assert.match(applyBody, /New-ItemProperty/);
  assert.match(applyBody, /MICHAEL_APPROVAL_REQUIRED/);
  assert.doesNotMatch(outside, /HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate/);
  assert.doesNotMatch(outside, /New-ItemProperty/);
  assert.equal((ps1.match(/Apply-WindowsUpdateActiveHours/g) || []).length, 2);
  assert.match(
    ps1,
    /if \(\$ApplyUpdateActiveHours\) \{\r?\n\s*\$okApply = Apply-WindowsUpdateActiveHours/,
  );
  pass("registry edit exists only behind Michael's approval switch");

  const sync = read("scripts/sync-hermes.ps1");
  assert.match(sync, /rick-survive-reboots\.ps1/);
  assert.match(sync, /SURVIVE_REBOOTS_SCRIPT_MISSING/);
  assert.match(sync, /-File \$surviveScript -InstallSchedule/);
  assert.match(sync, /WINDOWS_UPDATE_SETTINGS_CHANGED = NO/);
  assert.doesNotMatch(sync, /New-ItemProperty/);
  assert.doesNotMatch(sync, /ActiveHoursStart/);
  pass("sync installs the logon task and does not change Update settings");

  const canonical = read("scripts/rick-canonical-sync.ps1");
  assert.match(canonical, /scripts\/rick-survive-reboots\.ps1/);
  pass("canonical sync exports the recovery script");

  const server = read("control-center/server.js");
  assert.match(server, /readRebootRecoveryStatus/);
  assert.match(server, /Last reboot recovered/);
  assert.match(server, /Update active hours/);
  pass("Health page shows last reboot recovered and the proposal");
}

main();
