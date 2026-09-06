# Phase 5 — Content Repurposing Engine

**Status:** IMPLEMENTED (fixture-first; multi-channel package, no auto-post) — re-audit graded in `PHASE-5-AUDIT.md` (25P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-repurpose/` · tools on Rick core · smoke `npm run smoke:phase5` · audit `npm run audit:phase5`

## Goal

Rick turns **one long-form source** (usually a Phase 4 video package / outline) into a
multi-channel content package: Shorts, TikTok, Facebook, quotes, blog, email, Pinterest.

This is **repurposing intelligence**, not a spam factory — every channel piece traces back
to the source, stays kids/brand-safe when required, and never auto-posts.

## Locked workflow

```
1. Ingest (link video project OR manual long-form source)
2. Analyze (hooks, beats, quotable lines, CTA)
3. YouTube Shorts cuts
4. TikTok cuts
5. Facebook / community posts
6. Quote cards
7. Blog outline
8. Email outline
9. Pinterest pins
10. Master package
11. Compliance / publish gate (Michael L3 — no auto-post)
```

## Explicit non-goals (still STRAY)

- “Content repurposing factory” dump / mass-spam language
- Coding-factory dumps stay STRAY (Phase 6 Coding Intelligence tools are active via code_*); Etsy remains Phase 8
- Website factory (Phase 7) still STRAY
- Auto-posting to any platform without Michael approval
- Inventing engagement metrics

## Tools

| Tool | Purpose |
|------|---------|
| `repurpose_start` | Start from seed / video_project_id |
| `repurpose_analyze` | Extract hooks, beats, quotes, CTA |
| `repurpose_shorts` | YouTube Shorts cut list |
| `repurpose_tiktok` | TikTok cut list |
| `repurpose_facebook` | FB / community posts |
| `repurpose_quotes` | Quote card set |
| `repurpose_blog` | Blog outline |
| `repurpose_email` | Email outline |
| `repurpose_pinterest` | Pinterest pin set |
| `repurpose_package` | Master multi-channel package (+ vault propose) |
| `repurpose_compliance` | Publish gate checklist |
| `repurpose_status` | List / show projects |

## Vault

- Packages → `VIDEOS/Repurpose/` (propose → Michael approve → apply)
- Shared Obsidian vault remains Cloud Rick ↔ Local Rick state

## Acceptance

1. Ingest → package path works without LLM (deterministic / fixture)
2. Every channel artifact cites the source title
3. Compliance `readyToPost === false` until Michael L3
4. “Content repurposing factory” / Coding / Etsy still STRAY
5. `repurpose_start` is **not** STRAY
6. `npm run smoke:phase5` green
