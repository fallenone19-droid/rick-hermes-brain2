# Dual agent architecture — Rick + Jeeves

## Goal

**Same brain, two personalities.**

| | Rick | Jeeves |
|---|------|--------|
| Personality | Sanchez — blunt genius | Valet — polished precision |
| Runtime bias | Ollama **Cloud** + Discord gateway | **Local** Ollama / on-PC |
| Hermes home | `%LOCALAPPDATA%\hermes` (default) | `%LOCALAPPDATA%\hermes\profiles\jeeves` (target) |
| SOUL | `rick/SOUL.md` | `jeeves/SOUL.md` |
| Charter / memory / human / skills | **Shared** | **Shared** |
| Obsidian vault | **Shared** (one RickVault) | **Shared** |

Jeeves should become as capable as Rick by **mirroring shared artifacts**, not by improvising a second doctrine.

## What is shared (copy every sync)

- `rick/CHARTER.md` → both homes as `CHARTER.md`
- `rick/HUMAN-MODEL.md`
- `rick/MEMORY-POLICY.md`
- `rick/BLUEPRINT-STATUS.md`, blueprints, book outline, media docs
- `.hermes/skills/*` (all skills)
- Obsidian vault (one path)

## What stays separate

- `SOUL.md` (personality only)
- Session transcripts
- Optional: model id (cloud vs local)
- Compact Hermes memory buffers (promote durable lessons to shared docs)

## Learning loop (Rick → Jeeves)

1. Work happens with Rick (or Jeeves)  
2. Durable lesson → git brain skill/doc or Obsidian canonical note  
3. `pull-sync.ps1` (Rick) + `sync-jeeves.ps1` (Jeeves profile)  
4. Both reload shared knowledge on next session  

**Rule:** If only one agent “knows” it, it isn’t learned yet — write it into shared storage.

## Hermes profile (Jeeves)

When ready on Windows:

```powershell
hermes profile create jeeves
# or equivalent current Hermes CLI — verify with: hermes profile --help
```

Then point Jeeves profile at local Ollama model and run chat with that profile.

Until the profile exists, `sync-jeeves.ps1` can stage files under:

`%LOCALAPPDATA%\hermes\profiles\jeeves\`

## Personality boundary

- Same mission, lanes, authority, kids rules, media/passive-income loop  
- Different voice only  
- Do not let Jeeves SOUL rewrite charter or invent a softer authority model  

## Obsidian

One vault. Optional:

```text
00 Agent/Rick/
00 Agent/Jeeves/
01 Human/          (shared)
03 Projects/       (shared)
```

Canonical project/revenue notes stay shared so both stay equally smart.
