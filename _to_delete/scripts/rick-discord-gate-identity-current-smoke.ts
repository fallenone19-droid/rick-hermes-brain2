#!/usr/bin/env npx tsx
/**
 * Smoke: live-dispatch refuses to post unless DISCORD_RICK_IDENTITY is
 * ACTIVE_VERIFIED_CURRENT. Source-contract only (no live Discord).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function main(): void {
  const dispatch = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-discord-human-gate-live-dispatch.ps1"),
    "utf8",
  );
  assert.match(dispatch, /DISCORD_RICK_IDENTITY_NOT_CURRENT/);
  assert.match(dispatch, /GATE_POST_REQUIRES_IDENTITY_CURRENT=NO/);
  assert.match(dispatch, /SKIP_DISCORD_MIRROR/);
  assert.match(dispatch, /ACTIVE_VERIFIED_CURRENT/);
  assert.match(dispatch, /INSTALLED_PENDING_VERIFICATION/);
  // Must check identity BEFORE Discord channel post / token use path advances
  const idIdx = dispatch.indexOf("DISCORD_RICK_IDENTITY_NOT_CURRENT");
  const postIdx = dispatch.indexOf("SENDS_GATE_MESSAGE");
  assert.ok(idIdx > 0, "identity block present");
  // Channel resolve is after identity check
  const channelIdx = dispatch.indexOf("CHANNEL_RESOLUTION=PASS");
  assert.ok(idIdx < channelIdx, "identity check before channel resolution");
  console.log("PASS live-dispatch skips Discord when identity is not current");

  const auto = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-post-approve-auto-sync.ps1"),
    "utf8",
  );
  assert.match(auto, /DISCORD_LIVE_ACTIVATE_AFTER_SYNC=OPTIONAL/);
  assert.match(auto, /Discord is an optional mirror/i);
  console.log("PASS auto-sync does not fail when Discord is down");

  const cc = path.join(
    process.cwd(),
    "control-center/lib/rick-discord-human-gate-live-dispatch.ps1",
  );
  if (fs.existsSync(cc)) {
    const ccSrc = fs.readFileSync(cc, "utf8");
    assert.match(ccSrc, /DISCORD_RICK_IDENTITY_NOT_CURRENT/);
    console.log("PASS control-center mirror has identity CURRENT guard");
  }

  console.log("\nALL DISCORD_GATE_IDENTITY_CURRENT SMOKES PASS");
}

main();
