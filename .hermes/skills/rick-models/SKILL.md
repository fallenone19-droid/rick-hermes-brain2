---
name: rick-models
description: Phase 11 Model Manager — cloud+local catalog, router with alternatives, sticky prefs (never permanent lock), fixture health.
---

# rick-models

Phase 11 Model Manager for Rick — multi-model router across cloud and local.

## When to use

Michael wants to list models, route a turn, set a clearable preference, check fixture health, or sync `RICK/Models/` vault notes.

## Rules

- Never permanently tied to one model (`permanentLock` stays false)
- Forever-lock / only-ever-use-one-model → **STRAY**
- Preferences are sticky until `model_clear_pref`
- Every route should surface alternatives when the catalog allows
- Vault writes: propose → approve → apply
- Phase 12+ (Hybrid, Autonomy, Learn, Command Center) stay blocked until ordered
- No invented uptime %

## Tools

`model_list` → `model_route` → `model_set_pref` / `model_clear_pref` →
`model_health` → `model_policy` → `model_sync_vault` / `model_status`

`route_model` (Phase 0) delegates to this manager.
