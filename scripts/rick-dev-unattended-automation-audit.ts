#!/usr/bin/env npx tsx
/**
 * Audit: unattended automation Priority 1 surface area + safety invariants.
 */
import fs from "node:fs";
import path from "node:path";
import { runUnattendedAcceptance } from "../src/lib/rick-dev-orchestrator/unattended-acceptance";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}
function fail(msg: string): never {
  console.error(`FAIL — ${msg}`);
  process.exit(1);
}

function read(p: string): string {
  return fs.readFileSync(p, "utf8");
}

async function main() {
  console.log("=== audit:dev-unattended-automation ===");
  const root = process.cwd();
  const required = [
    "src/lib/rick-dev-orchestrator/wake-ledger.ts",
    "src/lib/rick-dev-orchestrator/cursor-spawn-policy.ts",
    "src/lib/rick-dev-orchestrator/usage-efficiency.ts",
    "src/lib/rick-dev-orchestrator/bounded-repair.ts",
    "src/lib/rick-dev-orchestrator/slim-review-packet.ts",
    "src/lib/rick-dev-orchestrator/human-escalation.ts",
    "src/lib/rick-dev-orchestrator/soak-telemetry.ts",
    "src/lib/rick-dev-orchestrator/unattended-acceptance.ts",
    "src/lib/rick-dev-orchestrator/automation-loop.ts",
  ];
  for (const rel of required) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) fail(`missing ${rel}`);
    ok(`present ${rel}`);
  }

  const loop = read(path.join(root, "src/lib/rick-dev-orchestrator/automation-loop.ts"));
  for (const needle of [
    "recordWake",
    "decideCursorSpawn",
    "planValidationTiers",
    "buildSlimReviewPacket",
    "recordRepairAttempt",
    "raiseHumanEscalation",
    "recordSoakEvent",
  ]) {
    if (!loop.includes(needle)) fail(`automation-loop missing ${needle}`);
    ok(`automation-loop wires ${needle}`);
  }

  // Safety: do not weaken business / money / publish / deploy gates
  const forbidden = [
    "BUSINESS_OPERATIONS_GATE = false",
    "moneyGate: false // weakened",
    "ALLOW_LIVE_PUBLISH",
    "ALLOW_LIVE_SPEND",
  ];
  for (const f of forbidden) {
    if (loop.includes(f)) fail(`safety regression: ${f}`);
  }
  ok("no obvious gate-weakening markers in automation-loop");

  const pkg = JSON.parse(read(path.join(root, "package.json")));
  for (const s of [
    "smoke:dev-unattended-automation",
    "audit:dev-unattended-automation",
    "dev-orchestrator:wake",
  ]) {
    if (!pkg.scripts?.[s]) fail(`package.json missing script ${s}`);
    ok(`script ${s}`);
  }

  const acceptance = await runUnattendedAcceptance();
  console.log(acceptance.text);
  if (!acceptance.ok) fail("unattended acceptance failed");
  ok("unattended acceptance PASS");

  console.log("AUDIT RESULT: PASS");
  console.log("BOOKS STAGE 7 EXECUTED: NO");
  console.log("LIVE BUSINESS OPS: NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
