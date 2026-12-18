---
title: References, the reference libraries
type: knowledge
status: DRAFT for Michael (Rick Skills Program, 2026-10-21)
---

# Reference libraries

One file per skill area: proven sources (official documentation, style guides, platform policies, well-known open-source projects) with Rick's own one-line notes. **Links and short notes only**: nothing is copied. Code or assets may be copied only with an allowed license, recorded in the asset library first (see each file's license ledger).

| Area | File | Skill pack |
|---|---|---|
| Coding (general software) | `coding.md` | `code-feature` |
| Website design and build | `websites.md` | `website-build` |
| App creation and testing | `apps.md` | `app-build` |
| Book creation and editing | `books.md` | `book-create`, `book-edit` |
| Video creation | `video.md` | `video-edit` |
| Games with Godot | `games.md` | `game-godot` |
| Ethical hacking and security (knowledge only, authorized testing and defense) | `security.md` | none yet (deep learning waits for Michael) |

Checks: `npx tsx --test src/lib/rick-references/references.test.ts` (shape, license rows, no pasted text) and `node scripts/rick-reference-links.mjs` (every link still answers).
