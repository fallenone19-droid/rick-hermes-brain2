#!/usr/bin/env npx tsx
/**
 * CLI for continuous autonomous controller status / advance.
 */
import {
  loadControllerState,
  advanceAfterPass,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import { selectNextCanonicalStage } from "../src/lib/rick-development-supervisor/next-stage";

async function main() {
  const cmd = process.argv[2] || "status";
  if (cmd === "status") {
    const state = await loadControllerState();
    const selection = await selectNextCanonicalStage({});
    console.log(
      JSON.stringify(
        {
          controller: state,
          selection,
        },
        null,
        2,
      ),
    );
    return;
  }
  if (cmd === "advance") {
    const state = await loadControllerState();
    const last = process.argv[3] || state.lastPassStageId;
    if (!last) {
      console.error("usage: autonomous-controller:tick advance <lastPassStageId>");
      process.exit(1);
    }
    const result = await advanceAfterPass({
      lastPassStageId: last,
      notifier: createDiscordNotifier(),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.error("usage: status | advance [stageId]");
  process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
