# Rick Development Orchestrator Notifications — Stage 2 Report

## Verdict

```text
RICK DEVELOPMENT ORCHESTRATOR NOTIFICATIONS STAGE 2:
PASS (fixture) · Live Discord: NOT VERIFIED
```

## Discord config discovery (docs only)

Existing Hermes Discord setup (`rick/DISCORD-SETUP.md`, `.hermes/skills/discord-gateway`):

- `DISCORD_BOT_TOKEN` in Hermes `.env` (gateway process)
- `DISCORD_HOME_CHANNEL` optional
- **No new bot created.** Tokens never requested or committed.

Orchestrator live send uses:

- `DISCORD_WEBHOOK_URL` or `DISCORD_ORCH_WEBHOOK_URL` → webhook delivery
- Bot token only → `GATEWAY_UNAVAILABLE` / LIVE DELIVERY NOT_CONFIGURED (Hermes gateway is separate — do not fake PASS)
- Default → `FixtureDiscordNotifier`

## What Stage 2 adds

- `discord-notifier.ts` with Fixture / Webhook / GatewayUnavailable
- `formatBuildAlert` Discord-friendly message
- `deliveryAttempts[]` persisted next to inbox notifications
- `notifyOnStageStop` sends Discord after inbox persist

## Commands

```bash
npm run smoke:dev-orchestrator-notifications-stage2
npm run audit:dev-orchestrator-notifications-stage2
```

## Live status

| Mode | When |
|------|------|
| FIXTURE | Default / smoke / `RICK_ORCH_DISCORD_MODE=fixture` |
| WEBHOOK | `DISCORD_WEBHOOK_URL` or `DISCORD_ORCH_WEBHOOK_URL` set |
| NOT VERIFIED | No webhook in this environment |
| GATEWAY_UNAVAILABLE | Bot token present without webhook |

## Safety

- Never logs webhook URL or bot token
- Money / publish / deploy gates untouched
- Books Stage 5 not started
