#!/usr/bin/env npx tsx
/**
 * Auto-dispatch planner CLI (dispatch only — never merge / never approve).
 *
 * Invoked from wake worktree via node + tsx/dist/cli.mjs (NOT `tsx -e`).
 * `tsx -e` fails with top-level await under cjs eval — that was PLANNER_FAILED
 * with empty detail when stderr was not captured.
 *
 * Identity: loads %LOCALAPPDATA%\hermes\DISCORD_RICK_IDENTITY.json via
 * HERMES_HOME (WSL path). Strips UTF-8 BOM (PowerShell UTF-8 write).
 *
 * Prints one JSON decision line on stdout. Diagnostics go to stderr.
 */
import {
  loadDiscordIdentityForAutoDispatch,
  selectNextGateForAutoDispatch,
} from "../src/lib/rick-discord-human-gate/auto-dispatch-gates";

async function main(): Promise<void> {
  const loaded = loadDiscordIdentityForAutoDispatch();
  const hermes = process.env.HERMES_HOME || "";
  console.error(
    `AUTO_DISPATCH_PLANNER=START cwd=${process.cwd()} hermes=${hermes || "unset"} identity=${loaded.identity?.activationState || "null"} identity_path=${loaded.path || "none"} identity_load=${loaded.reason}`,
  );
  const d = await selectNextGateForAutoDispatch({ identity: loaded.identity });
  console.error(
    `AUTO_DISPATCH_PLANNER=DONE ok=${d.ok} action=${d.action} reason=${d.reason}`,
  );
  process.stdout.write(`${JSON.stringify(d)}\n`);
  // Exit 0 for all planner decisions (including NO_PENDING / SKIP / QUEUE).
  // Non-zero is reserved for hard runtime failures (import/tsx/node).
  process.exit(0);
}

main().catch((e) => {
  const msg = e instanceof Error ? e.stack || e.message : String(e);
  console.error(`AUTO_DISPATCH_PLANNER=FAIL ${msg}`);
  process.stdout.write(
    `${JSON.stringify({
      ok: false,
      action: "REPORT",
      gate_id: null,
      reason: "PLANNER_RUNTIME_EXCEPTION",
      detail: msg.slice(0, 2000),
    })}\n`,
  );
  process.exit(2);
});
