# Discord orchestrator webhook (cloud live alerts)

Cloud Development Automation uses **`DISCORD_ORCH_WEBHOOK_URL`** for STOP / live-acceptance alerts.

## Do

1. In Discord: channel settings → Integrations → Webhooks → New Webhook (e.g. `Rick Orchestrator`).
2. Copy the webhook URL **locally only**.
3. In Cursor: Cloud Agents → this environment → **Secrets**.
4. Add secret name exactly: `DISCORD_ORCH_WEBHOOK_URL`
5. Paste the URL into the secret value field in the dashboard (not into chat).
6. Ensure egress allows `discord.com` if your environment is egress-restricted.
7. Start a new Cloud Agent run (or re-run) and execute:

```bash
npm run smoke:dev-automation-live-discord
```

## Do not

- Paste the webhook URL or bot token into Cursor chat
- Commit webhook URLs to git
- Claim live Discord PASS without a successful webhook HTTP response

## Notes

- Interactive chat still uses Hermes gateway + `DISCORD_BOT_TOKEN` on Windows (`%LOCALAPPDATA%\hermes\.env`).
- Orchestrator Node process cannot use bot-token-only delivery; webhook is the cloud path.
- Fallback env name (also supported): `DISCORD_WEBHOOK_URL` — prefer `DISCORD_ORCH_WEBHOOK_URL`.
