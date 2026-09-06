# Cloud Rick ↔ Local Rick — shared Obsidian brain

**Status:** Phase 1 architecture (fundamental — not a retrofit)  
**Canon:** `rick/LOCKED-PLAN.md`

## Rule

Cloud Rick and Local Rick share **one vault of state**, not two piles of notes.

| Layer | Role |
|-------|------|
| Git brain (`rick-hermes-brain2`) | Source of skills, core code, doctrine |
| Obsidian vault | Durable project/memory/decision/state |
| Hermes home | Runtime identity + short memory |

## Paths

| Runtime | Vault |
|---------|-------|
| Cloud / repo mirror | `./vault` in this git brain (templates + working stubs) |
| Local Windows (Michael) | Set `RICK_VAULT_PATH` or use `C:\Users\falle\OneDrive\Desktop\RickVault` via `scripts/init-obsidian-vault.ps1` |

Both trees must keep the **same folder schema** (`RICK/`, `BOOKS/`, `VIDEOS/`, …).

## Access policy

- **Read:** allowed for Rick (Cloud + Local)
- **Write:** default denied. Propose → Michael approval (L2+) → apply
- Agents must not silently fill the vault with junk drafts

## Sync loop (mental model)

1. Director (Cursor) updates git brain  
2. Michael `pull-sync` updates local Hermes skills/config  
3. Vault state (objectives, decisions, project notes) lives in Obsidian  
4. Cloud Rick and Local Rick read the same vault schema / shared copies  

`pull-sync` does **not** auto-copy arbitrary files into Obsidian. Vault updates are explicit.

## Canonical Core notes (Phase 1)

- `RICK/Core/ACTIVE-PHASE.md` — which phase is live  
- `RICK/Core/PHASE-0.md` — Core foundation status  
- `RICK/User/Preferences.md` — durable prefs  
- `RICK/Tasks/` — task mirrors when promoted from runtime  
- `RICK/Decisions/` — approved decisions only  

## Retrieval smoke (ask Rick)

1. What phase is active?  
2. Where do user preferences live?  
3. Are Cloud Rick and Local Rick supposed to share one vault schema?  
4. Can Rick write the vault without approval?
