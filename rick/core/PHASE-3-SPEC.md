# Phase 3 — Book Intelligence Engine

**Status:** IMPLEMENTED (fixture-first; chapter-by-chapter) — re-audit graded in `PHASE-3-AUDIT.md` (26P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-books/` · tools on Rick core · smoke `npm run smoke:phase3` · audit `npm run audit:phase3`

## Goal

Rick runs a dedicated **Book Intelligence** workflow — not a bulk “book factory dump.”
Original patterns only. Chapter writing is gated behind discovery → market → opportunity → challenge → blueprint → story bible.

## Locked workflow

```
1. Discovery (adaptive questions)
2. Market research (uses Phase 2 Research Engine)
3. Opportunity analysis (scored concepts)
4. Brainstorm / challenge user
5. Book blueprint
6. Story Bible (persistent, shared vault)
7. Write chapter by chapter (one at a time)
8. Editorial system
9. Publishing package
10. Publishing compliance (KDP AI disclosure checklist)
```

## Explicit non-goals (still STRAY)

- One-shot 30-minute video dumps (use Phase 4 Video Intelligence scene-by-scene)
- “Video factory” dump language (redirect to `video_discover`)
- Etsy / Coding factories
- “Generate the whole book in one shot”
- Auto-publish without Michael approval

## Tools

| Tool | Purpose |
|------|---------|
| `book_discover` | Start / answer adaptive discovery |
| `book_market` | Run niche market research for the book project |
| `book_opportunity` | Score book concepts |
| `book_challenge` | Pressure-test premise |
| `book_blueprint` | Build chapter blueprint |
| `book_bible` | Story bible (+ vault propose) |
| `book_chapter_draft` | Draft **one** chapter |
| `book_editorial` | Editorial checklist |
| `book_publish_package` | Publishing package outline |
| `book_compliance` | KDP AI disclosure checklist |
| `book_status` | Project status |

## Vault

- Story bibles → `BOOKS/Story Bibles/` (propose → Michael approve → apply)
- Manuscripts → `BOOKS/Manuscripts/`
- Publishing → `BOOKS/Publishing/`

## Acceptance

1. Discovery → bible path works without LLM (fixture/deterministic)
2. Chapter draft refused without bible+blueprint
3. One-chapter draft produced from bible
4. “Start video factory” / “generate whole book” still STRAY
5. `npm run smoke:phase3` green
