#!/usr/bin/env npx tsx
/**
 * Canonical attach of Discord MESSAGE_ID to durable human gate.
 * Transport only — grants NO authority.
 */
import { attachDiscordMessageId, loadHumanGate } from "../src/lib/rick-discord-human-gate";

async function main() {
  const gateId = process.argv[2];
  const messageId = process.argv[3];
  if (!gateId || !messageId) {
    console.log("ATTACH_DISCORD_MESSAGE_ID=FAIL");
    console.log("BLOCKER=USAGE_GATE_ID_MESSAGE_ID");
    process.exit(2);
  }
  if (!/^dhg_[a-f0-9]+$/.test(gateId)) {
    console.log("ATTACH_DISCORD_MESSAGE_ID=FAIL");
    console.log("BLOCKER=GATE_ID_MALFORMED");
    process.exit(2);
  }
  if (!/^\d{5,30}$/.test(messageId)) {
    console.log("ATTACH_DISCORD_MESSAGE_ID=FAIL");
    console.log("BLOCKER=MESSAGE_ID_MALFORMED");
    process.exit(2);
  }

  const before = await loadHumanGate(gateId);
  if (!before) {
    console.log("ATTACH_DISCORD_MESSAGE_ID=FAIL");
    console.log("BLOCKER=GATE_NOT_FOUND");
    process.exit(2);
  }
  if (before.status !== "PENDING") {
    console.log("ATTACH_DISCORD_MESSAGE_ID=FAIL");
    console.log(`BLOCKER=GATE_NOT_PENDING`);
    console.log(`GATE_STATUS=${before.status}`);
    process.exit(2);
  }

  const g = await attachDiscordMessageId(gateId, messageId);
  const mapOk = String(g.discord_message_id) === String(messageId);
  console.log(`ATTACH_DISCORD_MESSAGE_ID=${mapOk ? "PASS" : "FAIL"}`);
  console.log(`ATTACHED_GATE_ID=${g.gate_id}`);
  console.log(`ATTACHED_MESSAGE_ID=${g.discord_message_id}`);
  console.log(`MESSAGE_MAP_EXISTS=${mapOk ? "YES" : "NO"}`);
  console.log(`LIVE_AUTHORITY_EXECUTED=NO`);
  console.log(`MERGE_AUTHORIZED=NO`);
  if (!mapOk) process.exit(2);
}

main().catch((e) => {
  console.log("ATTACH_DISCORD_MESSAGE_ID=FAIL");
  console.log(`BLOCKER=${e instanceof Error ? e.message : "ATTACH_THREW"}`);
  process.exit(2);
});
