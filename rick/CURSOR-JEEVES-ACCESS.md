# How Cursor reaches Jeeves (and what it cannot do)

## Short answer

**This Cursor cloud agent cannot talk directly to local Jeeves / Ollama on your PC.**  
Your machine’s `localhost` is not on the internet. There is no safe magic “give Cursor the local agent” switch from here.

What *does* work is a **shared brain + you (or Desktop Cursor) as the bridge**.

## What you already have

| Piece | Role |
|-------|------|
| **Professor Jeeves** (local) | Local Hermes (or similar) on **qwen2.5-coder 7b** |
| **Rick** | Cloud/Discord Hermes, Sanchez voice |
| **Git brain** `rick-hermes-brain2` | Shared mission, charter, skills, memory policy |
| **RickVault** | Shared Obsidian knowledge |

Goal: same smarts, two personalities. Local Jeeves stays local.

## Three ways to “give Cursor access” (pick one)

### A — Shared brain only (recommended, already mostly done)

1. Cursor edits the git repo (charter, skills, SOUL, vault templates).  
2. You run `pull-sync.ps1` (+ `sync-jeeves.ps1`).  
3. Local Jeeves loads the same files on next chat.

Cursor does **not** need a live socket to Jeeves. Both stay smart via git + Obsidian.

### B — Cursor Desktop on your PC (real local terminal)

Open this repo in **Cursor Desktop** (not only Cloud) and chat with an agent that can run:

```powershell
hermes -p jeeves chat
# or whatever command launches Professor Jeeves
```

Then the agent on your machine can drive Jeeves directly.

### C — Relay (manual or Discord)

You ask Jeeves locally → paste answers here, or run commands I give you.  
Rick already covers Discord; keep Jeeves local unless you create a **second** bot token (never share Rick’s token with two gateways).

**Do not** expose Ollama/Hermes to the public internet just to feed Cloud Cursor.

## Point our `jeeves` profile at your model

If Professor Jeeves is already `qwen2.5-coder:7b` in Ollama:

```powershell
hermes -p jeeves model
```

Select **local Ollama** → `qwen2.5-coder:7b` (or `qwen2.5-coder:7b` exact tag from `ollama list`).

If Professor Jeeves is a **different** install (not `hermes -p jeeves`), tell Cursor the exact launch command, e.g.:

```text
jeeves chat
```

or a desktop shortcut path — we’ll aim sync at **that** home folder instead.

## Sync rule (so Jeeves learns what Rick learns)

Durable lesson → write into git brain or RickVault → `pull-sync` → both agents see it.

Session-only chat in Discord does **not** automatically update Professor Jeeves.

## Access decision (locked)

**Bridge A — shared brain only.**

Cloud Cursor does **not** get a live socket to local Professor Jeeves.  
Both agents stay equally smart via **git brain + RickVault + pull-sync / sync-jeeves**.

Revisit live local control later only if Michael switches to Cursor Desktop (bridge B).
