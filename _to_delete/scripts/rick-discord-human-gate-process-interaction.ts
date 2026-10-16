#!/usr/bin/env npx tsx
/**
 * Process one Rick human-gate component interaction AFTER Discord ACK.
 * Input JSON on stdin or --file. Grants NO merge/live authority.
 */
import fs from "node:fs";
import {
  fixtureAcknowledge,
  processRickHumanGateComponentInteraction,
} from "../src/lib/rick-discord-human-gate/interaction-runtime";

async function main() {
  const fileIdx = process.argv.indexOf("--file");
  const rawText =
    fileIdx >= 0
      ? fs.readFileSync(process.argv[fileIdx + 1], "utf8")
      : fs.readFileSync(0, "utf8");
  const raw = JSON.parse(rawText);
  const skipAck = process.argv.includes("--ack-already-done");
  const result = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: String(raw.interaction_id || "unknown"),
      custom_id: String(raw.custom_id || ""),
      channel_id: String(raw.channel_id || ""),
      message_id: String(raw.message_id || ""),
      user_id: String(raw.user_id || ""),
      user_username: raw.user_username ? String(raw.user_username) : undefined,
    },
    acknowledge: skipAck
      ? async () => ({ method: "deferUpdate" as const, ok: true })
      : fixtureAcknowledge("deferUpdate"),
    claimed: raw.claimed,
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.namespace_recognized) process.exit(3);
  if (!result.ack.succeeded) process.exit(4);
  if (result.mapping && !result.mapping.ok) process.exit(5);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
