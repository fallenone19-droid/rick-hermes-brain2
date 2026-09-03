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

## Quick launch via Ollama

```bash
ollama launch hermes
```

Ollama can install Hermes, pick a local/cloud model, and configure the provider automatically.
