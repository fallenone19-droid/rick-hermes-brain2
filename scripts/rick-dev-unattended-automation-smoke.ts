#!/usr/bin/env npx tsx
/**
 * Smoke: unattended OpenAI ↔ Cursor automation Priority 1 acceptance.
 * Fresh-process safe; no chat state; no live business ops.
 */
import { runUnattendedAcceptance } from "../src/lib/rick-dev-orchestrator/unattended-acceptance";

async function main() {
  console.log("=== smoke:dev-unattended-automation ===");
  const result = await runUnattendedAcceptance();
  console.log(result.text);
  if (!result.ok) {
    process.exitCode = 1;
    return;
  }
  console.log("SMOKE RESULT: PASS");
  console.log("BOOKS STAGE 7 EXECUTED: NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
