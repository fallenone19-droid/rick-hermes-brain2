---
name: discord-gateway
description: Connect Rick (Hermes) to Discord so Michael can chat via DM or a private server.
---

# Discord gateway (Rick)

Hermes talks on Discord through the **gateway** process. Keep it running while you want Rick online.

## Paths (Windows)

- Env: `%LOCALAPPDATA%\hermes\.env`
- Config: `%LOCALAPPDATA%\hermes\config.yaml`
- Never paste `DISCORD_BOT_TOKEN` into Cursor chat

## Required .env keys

```
DISCORD_BOT_TOKEN=...
DISCORD_ALLOWED_USERS=your_discord_user_id
```

Optional:

```
DISCORD_HOME_CHANNEL=channel_id_for_cron_or_proactive
```

## Privileged intents (Developer Portal → Bot)

Enable at least:

- **Message Content Intent** (required or Rick is silent)
- Server Members Intent (recommended)
- Presence Intent (optional)

## Start / status

```powershell
hermes gateway setup
hermes gateway
hermes gateway status
```

If already configured:

```powershell
hermes gateway restart
```

## Allowlist

Only users in `DISCORD_ALLOWED_USERS` can talk to Rick. Get your ID: Discord Settings → Advanced → Developer Mode ON → right-click your avatar → Copy User ID.

## Status (Michael's PC)
- Discord gateway working — Rick#1450 online via `hermes gateway run`
- Keep that process running while you want Discord chat
- Optional later: `hermes gateway install` for login auto-start
- Optional: `/set-home` in `#rick` for cron/notifications

## Paste friction (fix the UX)

Discord mangles multi-line PowerShell and backticks. Prefer:

1. Short chat line for intent (`go`, `propose`, `hard stop`)
2. **File upload** for long drills / verify output
3. Helper: `scripts/discord-paste.ps1` → writes `Downloads\rick-discord-paste.txt` + clipboard

Full kit: `rick/DISCORD-PASTE.md`

When Michael uploads `.txt` / `.md` / `.ps1`, treat that attachment as the source of truth for the request (higher trust than a mangled chat paste). If a paste looks truncated, ask for an upload — don’t guess missing lines.
