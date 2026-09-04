# Obsidian setup for Rick (next)

Obsidian = Rick’s **external knowledge environment** (see `OBSIDIAN-BLUEPRINT.md`).  
Hermes stays the agent. Memory policy stays in force.

## Why Obsidian (locked sentence)

> **The agent will use Obsidian to hold project state, kids-media series bibles, revenue/scorecard history, decisions, and procedures — so Rick can resume work without reinventing context.**

## Vault path (chosen — ready)

```text
C:\Users\falle\OneDrive\Desktop\RickVault
```

Shared by **Rick + Jeeves**. Opened in Obsidian.

**Write policy (locked):** Agents stay **read-only**. Only **Michael** or **Cursor→Michael copy steps** may add vault files. Rick/Jeeves propose drafts in git/Discord so the vault does not fill with junk. Agent write stays L3 and **not granted**.

**Sync vs vault:** `pull-sync.ps1` updates Hermes/Jeeves from git only. It does **not** auto-copy into RickVault. Anything you want in Obsidian must be an explicit `Copy-Item` (or you paste it).

### Retrieval tests (ask Rick on Discord)

1. What is the current objective?  
2. What active projects exist?  
3. Where is the Kids Media project status?  
4. What is authority Level 3?  
5. Do you and Jeeves share this vault?

## What we’ll do after that (Cursor → you run)

1. Create the folder skeleton (00 Agent … 10 Archive)  
2. Drop canonical stubs (Identity, Authority, User Model, Current Objective, Active Projects)  
3. Point Rick at it **read-only** first  
4. Retrieval test questions  
5. Write access only with explicit L3 later  

One vault for **Rick and Jeeves** (shared knowledge). Optional agent folders under `00 Agent/Rick` and `00 Agent/Jeeves` for personality mirrors only — projects/revenue stay shared.
