---
title: RICK/Models
authority: phase-11
updated: 2026-09-06
---

# RICK/Models

Shared Model Manager state for Cloud Rick and Local Rick (Phase 11).

## Layout

| Path | Purpose |
|------|---------|
| `Cloud/` | Cloud catalog notes (propose → approve → apply) |
| `Local/` | Local catalog notes |
| `Routes/` | Route decision notes |
| `Policies/` | Routing policy notes |

## Rules

- Never permanently tied to one model
- Preferences are sticky until cleared
- Fixture health only until live probes are ordered
- Use `model_list` / `model_route` / `model_sync_vault` tools — do not invent catalog entries by hand
