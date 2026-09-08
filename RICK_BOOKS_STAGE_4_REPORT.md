# Rick Books Stage 4 Report — Drafting Factory

**Verdict:** **PASS**  
**Stage ID:** `books-stage4`  
**Lane:** books  
**reviewAfter:** true  
**allowedAutoContinue:** false  
**Stop condition:** STOP for Michael + ChatGPT review. Do **not** approve or begin Books Stage 5.

## Goal

Build the controlled long-form drafting factory that turns an approved Book Bible + DraftingContextPackage into verified scene/chapter prose.

## Critical rule

**DRAFT != CANON**

- `DRAFT_PROPOSAL` does not mutate Stage 3 continuity
- `VERIFIED_DRAFT` does not mutate Stage 3 continuity
- Only `ACCEPTED_CANON` may update canon (via `mayMutateCanon` + `SCENE_ACCEPTANCE` / `CHAPTER_ACCEPTANCE`)
- Rejected drafts stay out of canon

## Pipeline delivered

Book Bible → DraftingContextPackage → Scene Plan → Draft Proposal → Independent Verification → Repair (bounded) → Verified Draft → Acceptance → Canon Update → Chapter Assembly → Chapter Verification

## Lifecycle

`PLANNED_SCENE → DRAFTING → DRAFT_PROPOSAL → VERIFYING → REPAIR_REQUIRED | VERIFIED_DRAFT → ACCEPTED_CANON | REJECTED`

## Modules

| Area | Paths |
|------|--------|
| Contracts | `src/lib/rick-books/stage4-contracts.ts` |
| Persistence | `src/lib/rick-books/drafting-persistence.ts` (`.hermes/memory/books/stage4-store.json`) |
| Gates | `src/lib/rick-books/drafting-gates.ts` |
| Scene plan/draft | `scene-plan.ts`, `scene-draft.ts` |
| Verify/repair/accept | `draft-verify.ts`, `draft-repair.ts`, `draft-accept.ts` |
| Chapter | `chapter-draft.ts`, `chapter-assembly.ts` |
| Factory | `drafting-factory.ts`, `drafting-obsidian.ts` |
| Tools | `pipeline.ts`, `src/lib/rick-core/tools.ts` |
| Workers | `src/lib/rick-workers/registry.ts` |
| Control Deck | `/rick/books/drafts`, `/scenes`, `/chapters` |

## Tools

`book_scene_draft` · `book_scene_verify` · `book_scene_repair` · `book_scene_accept` · `book_scene_reject`  
`book_chapter_draft` · `book_chapter_verify` · `book_chapter_repair` · `book_chapter_accept`  
`book_drafting_status` · `book_drafting_context`

## Worker separation

- **Writer:** may draft/repair; may **not** verify or accept as canon
- **Verification:** may verify; may **not** draft or accept
- No worker self-approves its own output as canon

## Safety (unchanged / enforced)

| Gate | State |
|------|--------|
| Autonomous publishing | DISABLED |
| KDP / retailer actions | DISABLED |
| Autonomous spending | DISABLED |
| Production deployment | DISABLED |
| Full-book one-shot | DISABLED |

Stage 4 **may create manuscript content**. It **may not publish** it.

## Tests

```bash
npm run smoke:books-stage4   # PASS
npm run audit:books-stage4   # includes Stage 1–3 + autonomy + security regressions
```

## Scores (honest)

| Capability | After Stage 4 |
|------------|---------------|
| Books Continuity | 76 (Stage 3 authority retained) |
| Books Drafting | ~80 |
| Books Overall | ~82 |

Not 90 — editorial (Stage 5), publishing prep, and live LLM drafting quality remain open.

## Next

- **Books Stage 5 — Editorial:** PLANNED / **NOT APPROVED**
- Auto-continue: **NO**
- Awaiting Michael + ChatGPT review of this packet
