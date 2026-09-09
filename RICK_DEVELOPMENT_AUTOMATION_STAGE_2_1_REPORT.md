# RICK DEVELOPMENT AUTOMATION STAGE 2.1 — REPORT

```
RICK DEVELOPMENT AUTOMATION STAGE 2.1
APPROVAL / WORKTREE DEADLOCK FIX

IMPLEMENTATION:
PASS

ROOT CAUSE:
Canonical approve CLI (approve <stageId>) mutated RICK_BUILD_ROADMAP.json
(tracked static config). The next automation wake treated that porcelain dirt
as WORKTREE_DIRTY and STOP_BLOCKED — deadlocking on its own approval write.
Runtime files (AUTOMATION_STATE / LAST_RUN / …) were also unignored.

MANAGED STATE CLASSIFICATION:
PASS

UNEXPECTED DIRTY PROTECTION:
PASS

APPROVAL RESUME:
PASS

SAFE TEST STAGE:
PASS (wake_b67e7c3af647 — stagesRun=1, no WORKTREE_DIRTY on approve)

SOURCE FRESHNESS:
PASS (origin/main fetch + ahead/behind; managed-state dirt non-fatal)

PERSISTENT STATE:
PASS

CHAT-INDEPENDENT RESUME:
PASS

OPENAI REVIEW:
PASS (APPROVE applied)

DETERMINISTIC VALIDATION:
PASS (smoke/audit fixture + review path)

DISCORD DEDUPE:
PASS

SECURITY:
PASS (audit:cyber-stage1)

AUTONOMY:
PASS (smoke:autonomy-enforcement)

BOOKS STAGE 7 EXECUTED:
NO

LEARNING SYSTEM PHASE A EXECUTED:
NO

SAFETY GATES:
UNCHANGED

KNOWN LIMITATIONS:
- Mid-wake consume still writes RICK_BUILD_ROADMAP.json; that dirt blocks the
  *next* wake until the stage result is landed as a source commit (intentional).
- SCORECARD.json and RICK_DEVELOPMENT_CHECKPOINT.md remain non-managed.
- Hard reset to origin/main still refused when only managed-state is dirty
  (preserves PENDING_APPROVAL).
```

## What changed

- `managed-state.ts` — exact-path / tight-prefix allowlist + structural validation
- `repo-freshness.ts` — `MANAGED_STATE_DIRTY` vs `UNEXPECTED_DIRTY` / `MANAGED_STATE_INVALID`
- `approveStageForAutomation` — CLI approve writes `PENDING_APPROVAL` only (no roadmap mutate)
- CLI `--approval-id` defaults to mark-only; `--consume` opt-in
- `.gitignore` runtime managed-state files
- `fixture:*` commands resolve synthetically without `--fixture`
- Ahead-of-origin/main (fast-forward) allowed; behind/diverged still gate

## Commands

```bash
npm run smoke:dev-automation-stage2-1
npm run audit:dev-automation-stage2-1
npm run dev-orchestrator:approve -- automation-test-safe-stage
npm run dev-orchestrator:automation
```
