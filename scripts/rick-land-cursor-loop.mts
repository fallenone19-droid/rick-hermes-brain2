/**
 * Post-land entry. Enables the Cursor loop for this process only.
 * Loads the Hermes key without printing it.
 */
import fs from "node:fs";
import path from "node:path";
import { pinLiveLedgerOrThrow } from "../src/lib/rick-worker-orchestrator/live-ledger.ts";
import { runLandCursorLoop } from "../src/lib/rick-worker-orchestrator/land-cursor-loop.ts";

function hermesEnvPath(): string | null {
  if (process.env.HERMES_HOME) return path.join(process.env.HERMES_HOME, ".env");
  if (process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, "hermes", ".env");
  }
  return null;
}

function loadCursorKey(): void {
  const file = hermesEnvPath();
  if (!file || !fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*CURSOR_API_KEY\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const value = match[1].trim().replace(/^["']|["']$/g, "");
    if (value) process.env.CURSOR_API_KEY = value;
    return;
  }
}

try {
  pinLiveLedgerOrThrow(process.env);
} catch (error) {
  console.log(`LAND_CURSOR_LOOP=SKIP_STALE_LEDGER ${error instanceof Error ? error.message : String(error)}`);
  process.exit(0);
}
loadCursorKey();
process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "1";
const result = await runLandCursorLoop();
console.log(`LAND_CURSOR_LOOP=${result.note}`);
console.log(`LAND_CURSOR_LAUNCHED=${result.launched ? "YES" : "NO"}`);
console.log("CURSOR_API_KEY_LOGGED=NEVER");
process.exit(0);
