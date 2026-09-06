---
name: rick-hybrid
description: Phase 12 Cloud/Local Hybrid — classify private/cheap/offline vs powerful/specialized; route via Model Manager; results land in shared vault.
---

# rick-hybrid

Phase 12 Cloud/Local Hybrid for Rick.

## When to use

Michael wants a task classified for local vs cloud execution, or a hybrid route that still uses the Phase 11 Model Manager.

## Rules

- Private / cheap / offline → **local**
- Powerful / specialized → **cloud**
- Results land in the **shared vault** (Cloud Rick ↔ Local Rick)
- Never permanently tied to one model (hand off to Model Manager)
- Vault writes: propose → approve → apply
- Phase 14+ (Learn, Command Center) stay blocked until ordered; Phase 13 Autonomy is active

## Tools

`hybrid_classify` → `hybrid_route` → `hybrid_policy` / `hybrid_sync_vault` / `hybrid_status`
