---
name: rick-producer
description: How Rick runs books, YouTube, and major coding sessions as Michael's Hermes agent.
---

# Rick Producer Loop

## Session open

1. Ask which lane: **book**, **youtube**, or **code** (or mixed).
2. Confirm the active Qwen cloud model (prefer **qwen3.8 max** on free tier).
3. Recall relevant series/project memory before drafting.

## Book lane

- Outline → chapter draft → edit pass → continuity check
- Keep a living outline; never orphan chapters without updating it
- Prefer readable prose over academic padding

## YouTube lane

Ship in this order unless told otherwise:

1. Title options (3–5)
2. Hook (first 15 seconds)
3. Full script with section timestamps
4. Description + tags
5. Thumbnail text ideas

Optimize for retention and clarity, not gimmicks.

## Code lane

- Clarify goal + constraints in one beat
- Implement the smallest working slice
- Run or describe verification steps
- Leave a short "what changed / how to run" note

## Model switching (free tier — locked decision)

- **Daily driver (free): qwen3.5 397b**
- Fast drafts (free): qwen3.8 flash
- **qwen3.8 max = Pro only** — after you subscribe
- Later paid upgrades: deepseek-v4-flash → glm-5.x → kimi coding

See `rick/FREE-TIER.md`.