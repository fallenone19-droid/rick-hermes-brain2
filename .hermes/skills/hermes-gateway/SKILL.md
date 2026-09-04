---
name: hermes-gateway
description: Install Hermes Agent, wire this brain's skills, and optionally attach messaging gateways.
---

# Hermes Gateway

## Install

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
```

Or from this repo:

```bash
npm run setup:hermes
```

## Point Hermes at this brain

In `~/.hermes/config.yaml`:

```yaml
skills:
  external_dirs:
    - "/ABS/PATH/TO/THIS/REPO/.hermes/skills"
  create_dir: "/ABS/PATH/TO/THIS/REPO/.hermes/skills"
```

Project discovery also picks up `.hermes/skills/` when you run Hermes inside this repo.

## Messaging (optional)

```bash
hermes gateway setup
```

Supports Telegram, Discord, Slack, WhatsApp, Signal, Email.

### Discord (Rick)

See `rick/DISCORD-SETUP.md` and skill `discord-gateway`.

Windows env lives in `%LOCALAPPDATA%\hermes\.env`:

```
DISCORD_BOT_TOKEN=...
DISCORD_ALLOWED_USERS=your_discord_user_id
```

Enable **Message Content Intent** in the Discord Developer Portal or the bot stays silent.

```powershell
hermes gateway setup
hermes gateway
```

## Quick launch via Ollama

```bash
ollama launch hermes
```

Ollama can install Hermes, pick a local/cloud model, and configure the provider automatically.
