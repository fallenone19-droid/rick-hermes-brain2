# Obsidian setup for Rick (Phase 1)

Obsidian = Rick’s **shared persistent brain** (Cloud Rick ↔ Local Rick).  
Hermes is the runtime. Git is the skill/code brain. Obsidian is durable state.

## Locked sentence

> The agent uses Obsidian to hold project state, decisions, research, and memory so Cloud Rick and Local Rick resume from the same world — not two chat histories.

## Vault path

**Windows (Michael):**

```text
C:\Users\falle\OneDrive\Desktop\RickVault
```

Create with:

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\init-obsidian-vault.ps1"
```

**Repo mirror (Cloud):** `./vault` (same schema).

Optional override: `RICK_VAULT_PATH`.

## Schema (locked plan)

`RICK/`, `BOOKS/`, `VIDEOS/`, `CODING/`, `ETSY/`, `BUSINESS/`, `AI_LAB/` — see `src/lib/rick-core/obsidian.ts` and `rick/VAULT-SYNC.md`.

## Access policy

| Action | Who |
|--------|-----|
| Read vault | Rick (Cloud + Local) |
| Propose write | Rick |
| Apply write | Michael approval (L2+) only |

Agents stay **read-only by default** so the vault does not fill with junk.

## Sync vs git

`pull-sync.ps1` updates Hermes from git. It does **not** auto-dump into Obsidian. Vault updates are explicit.

## Retrieval tests

1. What phase is active? (`RICK/Core/ACTIVE-PHASE.md`)  
2. Where are user preferences? (`RICK/User/Preferences.md`)  
3. Do Cloud Rick and Local Rick share one vault schema?  
4. Can Rick write without approval?
