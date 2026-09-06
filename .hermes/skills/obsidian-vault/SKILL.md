---
name: obsidian-vault
description: Shared Obsidian brain for Cloud Rick and Local Rick — locked schema, read-only by default.
---

# Obsidian vault (Phase 1)

## Why

Cloud Rick and Local Rick share **one vault schema** as persistent state — not two chat histories.

Details: git brain `rick/VAULT-SYNC.md` and `rick/OBSIDIAN-SETUP.md`.

## Paths

**Local Windows (Michael):**

```text
C:\Users\falle\OneDrive\Desktop\RickVault
```

Init:

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\init-obsidian-vault.ps1"
```

**Cloud / repo mirror:** `./vault` (same folders).  
Override with env `RICK_VAULT_PATH`.

## Schema (locked)

- `RICK/` — Core, Memory, User, Projects, Skills, Research, Decisions, Tasks, Experiments, Market Intelligence, Models, Agents, Logs
- `BOOKS/` — Ideas, Research, Story Bibles, Manuscripts, Publishing
- `VIDEOS/` — Channels, Research, Scripts, Characters, Scenes, Assets, Projects, Published
- `CODING/` — Projects, Specifications, Architecture, Tests, Releases
- `ETSY/` — Stores, Products, Research, Listings, Marketing, Analytics
- `BUSINESS/` — Opportunities, Experiments, Revenue, Research
- `AI_LAB/` — Models, Datasets, Training, Evaluations, Experiments, Deployments

## Access policy

| Action | Allowed |
|--------|---------|
| Read / list / cite | Yes |
| Propose a write | Yes (draft proposal) |
| Apply write to vault | **No** unless Michael explicitly approves (L3) |

Do not spam the vault with low-value notes.

## Canonical docs (read these first)

- `RICK/Core/ACTIVE-PHASE.md`
- `RICK/Core/Current-Objective.md`
- `RICK/Core/Authority-Registry.md`
- `RICK/User/Preferences.md`
- `RICK/Core/VAULT-SYNC.md`

Templates: `RICK/Decisions/_TEMPLATE.md`, `RICK/Projects/_TEMPLATE.md`, `RICK/Memory/_TEMPLATE.md`

## Session habit

For non-trivial work: read Active Phase + Current Objective first.  
If the ask belongs to a later phase: say **STRAY** and return to the active phase.

## Git still wins for identity

SOUL / CHARTER / skills live in the git brain and sync via pull-sync.  
Vault holds project knowledge and continuity.
