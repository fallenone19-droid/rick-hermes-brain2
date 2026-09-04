---
name: obsidian-vault
description: Shared RickVault path and read-only rules for Rick and Jeeves.
---

# Obsidian vault (shared)

## Path (Windows)

```text
C:\Users\falle\OneDrive\Desktop\RickVault
```

Used by **Rick** and **Jeeves**. One vault, shared smarts.

## Access now

**Read-only for Rick and Jeeves. No exceptions for "helpful" notes.**

- Agents may **read / search / cite** the vault  
- Agents may **propose** new notes as drafts in the **git brain** (`rick/...`) or Discord  
- Agents must **not** create, edit, or delete vault files until Michael explicitly grants write  

**Who may add to RickVault today**

| Who | Allowed |
|-----|---------|
| Michael | Yes — copy/create files himself |
| Cursor (via instructions Michael runs) | Yes — Cursor writes git brain; Michael copies into vault |
| Rick / Jeeves | **No** — vault write stays L3 and is **not granted** yet |

Reason: until the agents prove they won't spam low-value notes, only curated human/Cursor adds keep the vault clean.

When Michael is ready to grant agent write later, it will be an explicit L3 grant with rules (canonical docs only, no dump files).

## Canonical docs (prefer these on conflicts)

- `02 Current State/Current Objective.md`
- `02 Current State/Active Projects.md`
- `01 Human/User Model.md`
- `00 Agent/Authority Registry.md`
- `00 Agent/Rick/Identity.md` / `00 Agent/Jeeves/Identity.md`

## Session habit

For non-trivial work, read Current Objective + relevant project status first.

## Git still wins for agent identity

SOUL/CHARTER/skills live in the git brain and sync via `pull-sync` / `sync-jeeves`. Vault holds project knowledge and continuity.
