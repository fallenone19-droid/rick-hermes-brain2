---
name: rick-command
description: Phase 15 Rick Command Center — dashboard for active projects, market intelligence, and Rick recommends; shared vault; never invent metrics; recommend ≠ auto-start factories.
---

# rick-command

Phase 15 Command Center for Rick.

## When to use

Michael wants the ops dashboard: what is active, what the market signals say (stated/fixture only), and what Rick recommends next.

## Surfaces

1. Active projects — `command_projects`
2. Market intelligence — `command_intel`
3. Rick recommends — `command_recommend`
4. Brief — `command_brief`

## Rules

- Never invent revenue / RPM / accuracy
- Recommendations do not auto-start factories
- Vault writes: propose → approve → apply under `RICK/Command/`
- Factory dumps / forever-lock / one-shot long video remain STRAY
- Learn / Autonomy / Hybrid / Model Manager remain underneath

## Tools

`command_projects` · `command_intel` · `command_recommend` · `command_brief` · `command_policy` · `command_sync_vault` · `command_status`

## UI

Open `/command` for the live dashboard.
