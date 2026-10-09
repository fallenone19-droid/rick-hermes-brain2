#!/usr/bin/env npx tsx
/**
 * Write auto-dispatch once-only receipt (no top-level await in -e).
 * Args: gate_id gate_sha256 discord_message_id|null outcome reason
 */
import { writeAutoDispatchReceipt } from "../src/lib/rick-discord-human-gate/auto-dispatch-gates";

async function main(): Promise<void> {
  const gate_id = process.argv[2];
  const gate_sha256 = process.argv[3];
  const msgRaw = process.argv[4] || "null";
  const outcome = (process.argv[5] || "POSTED") as "POSTED" | "SKIPPED" | "FAILED";
  const reason = process.argv[6] || "AUTO_DISPATCH_POSTED";
  if (!gate_id || !gate_sha256) {
    console.error("USAGE: rick-discord-auto-dispatch-write-receipt.ts <gate_id> <sha> <msg|null> <outcome> <reason>");
    process.exit(2);
  }
  await writeAutoDispatchReceipt({
    gate_id,
    gate_sha256,
    discord_message_id: msgRaw === "null" ? null : msgRaw,
    outcome,
    reason,
  });
  console.log(`RECEIPT_WRITTEN=${gate_id}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
