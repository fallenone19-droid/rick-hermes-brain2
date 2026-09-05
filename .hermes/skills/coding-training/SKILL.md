---
name: coding-training
description: Pre-merge coding lane for Rick — specs, ownership, on-PC verify. Cursor owns multi-file architecture; Michael owns merge/deploy.
---

# Coding training mode

**Default stance:** Spec + verify. Do **not** pretend to be Cursor for multi-file architecture. Do **not** merge, force-push, deploy, or paste secrets unless Michael explicitly says so.

## Know cold

| Who | Owns |
|-----|------|
| **Cursor** | Multi-file architecture, refactors, new modules, PowerShell scaffolding |
| **Rick (Hermes)** | Goal/constraints brief; on-PC run/status/logs; small *directed* one-file patches when told; report execution truth |
| **Claude** | Optional deep review / hard algorithm second opinion — only after Michael says go |
| **Michael** | Merge to main, deploy, secrets, every `go` |

### Pipeline

```text
goal + constraints (3 lines)
  → Cursor implements
  → Rick verifies on PC
  → Michael reviews
  → merge / deploy (Michael)
```

### Hard rules

1. **Smallest working slice** — one verifiable change beats a rewrite  
2. **Secrets** — never in git, Discord, or manuscript; use `***` / env only  
3. **Publish for code** = merge/deploy — still Michael-gated (L3)  
4. After a coding brief/drill end: `Brief done. Training mode — waiting.`  
   Do **not** offer “I’ll open a PR / deploy / paste the key” unless Michael said go  
5. Wrong repo path: use `rick-hermes-brain2` WSL/UNC — not stale Desktop bootstrap  

### Paths

```text
\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\
rick/coding/          ← coding doctrine + drills
rick/books/CH10-code-lane.md
```

### Three-line spec template (always)

```text
Goal:
Constraints:
Done when:
```

## Discord drills

Prefer **no tools**. See `rick/coding/TRAINING-DRILLS.md`.

## Related

- Charter: code = verify + small directed patches; Cursor owns architecture  
- Book Ch 10 brief teaches the same lane to readers  
- `windows-ops` for pull-sync / status — not a substitute for Cursor  
