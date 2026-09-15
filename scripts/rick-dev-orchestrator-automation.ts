#!/usr/bin/env npx tsx
/**
 * Cursor Automation entrypoint — Stage 2 persistent unattended loop.
 * Chat history is NOT the source of truth.
 *
 *   npm run dev-orchestrator:automation
 *   npm run dev-orchestrator:automation -- --max-stages=1 --fixture
 */
import { runAutomationLoop } from "../src/lib/rick-dev-orchestrator/automation-loop";

const DEFAULT_MAX = 1;
const HARD_CAP = 3;

function parseMax(argv: string[]): number {
  const raw = argv.find((a) => a.startsWith("--max-stages="))?.slice(13);
  const n = raw ? Number(raw) : DEFAULT_MAX;
  if (!Number.isFinite(n) || n < 1) return DEFAULT_MAX;
  return Math.min(Math.floor(n), HARD_CAP);
}

async function main() {
  const argv = process.argv.slice(2);
  const maxStages = parseMax(argv);
  const fixtureMode = argv.includes("--fixture");
  const skipFetch = argv.includes("--skip-fetch");
  const forceReset =
    argv.includes("--reset-to-main") ||
    process.env.RICK_AUTOMATION_RESET_TO_MAIN === "1" ||
    process.env.RICK_DEV_AUTOMATION === "1";
  const wakeReason = argv.find((a) => a.startsWith("--wake-reason="))?.slice("--wake-reason=".length);
  const requestApprovalFor = argv
    .find((a) => a.startsWith("--request-approval="))
    ?.slice("--request-approval=".length);

  const result = await runAutomationLoop({
    maxStagesPerRun: maxStages,
    fixtureMode,
    skipFetch,
    forceResetToOriginMain: forceReset ? true : undefined,
    capacityAvailable: !argv.includes("--no-capacity"),
    requestApprovalForStageId: requestApprovalFor || null,
    wakeReason: wakeReason || (fixtureMode ? "ACCEPTANCE_FIXTURE" : "MANUAL_CLI"),
  });

  console.log(result.text);
  console.log(`decision=${result.decision} exit=${result.exitCode}`);
  console.log("BOOKS STAGE 7 EXECUTED: NO");
  process.exit(result.exitCode);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
