---
name: obsidian-vault
description: Shared Obsidian brain for Rick and Jeeves. Numbered RickVault folders. Create and update notes. Never delete.
---

# Obsidian vault

## Why

Rick and Jeeves share one vault for continuity. Git still wins for identity, skills, and code.

## Path

```text
C:\Users\falle\OneDrive\Desktop\RickVault
```

`RICK_VAULT_PATH` points at that folder. The repo `./vault` tree is not the live vault.

## Schema (locked to the existing folders)

- `00 Agent` — Rick and Jeeves identity
- `01 Human` — Michael's goals, gate policy, working preferences
- `02 Current State` — what is built, what works, what is next
- `03 Projects` — books, code, kids media
- `04 Research`
- `05 Decisions` — decision log
- `06 Procedures` — gate lifecycle, PC merge, sync, self-heal, recovery
- `07 Knowledge` — lessons and setup (names and locations only, never secret values)
- `08 Ideas`
- `09 History`
- `10 Archive`

Do not create a parallel `RICK/` `CODING/` `BOOKS/` tree inside this vault.

## Access policy

| Action | Allowed |
|--------|---------|
| Read / list / cite | Yes |
| Create a note | Yes |
| Update a note | Yes |
| Delete a note or a folder | No |

Vault writes are no-gate. After a land, failure, self-heal, or decision, append or update the matching note. Do not delete history.

## Session habit

Command Center session-open and Rick's chat context load:

- `02 Current State/Current State.md`
- `01 Human/User Model.md`

## Canonical notes

- `02 Current State/Current State.md`
- `01 Human/User Model.md`
- `05 Decisions/Decision Log.md`
- `06 Procedures/Gate Lifecycle.md`
- `07 Knowledge/Lessons.md`
- `07 Knowledge/Setup.md`
