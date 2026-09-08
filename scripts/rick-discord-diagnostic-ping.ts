/**
 * Explicit Discord diagnostic ping — NOT part of production STOP notifications.
 *
 *   npm run discord:diagnostic-ping
 *
 * Sends a short "safe ping" only when invoked deliberately.
 * Never called from notifyOnStageStop / stage-runner / automation.
 */
import {
  createDiscordNotifier,
  discordLiveStatus,
} from "../src/lib/rick-dev-orchestrator/discord-notifier";

async function main() {
  console.log("=== Rick Discord diagnostic ping (explicit only) ===");
  const live = discordLiveStatus();
  console.log(`discordLiveStatus: ${live.status} — ${live.detail}`);
  const notifier = createDiscordNotifier();
  const result = await notifier.send("safe ping");
  console.log(
    `diagnostic ping mode=${result.mode} ok=${result.ok} (webhook URL never logged)`,
  );
  process.exit(result.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
