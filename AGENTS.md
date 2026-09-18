# Rick Hermes Brain — for Cursor agents

Michael’s Hermes agent is named **Rick**. This repo is the brain.

**LOCKED PLAN (canon):** `rick/LOCKED-PLAN.md` + `rick/ACTIVE-PHASE.md`. Phase-by-phase only — no skipping. Active = Phase 9 Opportunity Engine (on Phase 0–8). Flag STRAY if work jumps to Phase 10+, one-shot long videos, factory dumps, random MMO lists, or whole-book dumps.

Brain priority (see `rick/BUSINESS-PLAN.md`): **Cursor** (director) → **Claude** (craft) → **Hermes/Rick** (execute on PC).

## Already done on his PC

- Hermes installed
- Ollama Cloud available
- Prefer model: **glm-5.3**
- Hermes home: `%LOCALAPPDATA%\hermes` (not `~\.hermes`)

## Your job as Cursor

1. Edit identity/skills/docs/config templates **in this repo**
2. Commit + push
3. Tell him to run on Windows (Desktop folder is **not** the Git source checkout — sync only):

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

## Important paths

- Identity: `rick/SOUL.md` → `%LOCALAPPDATA%\hermes\SOUL.md`
- Skills: `.hermes/skills/`
- Windows sync: `scripts/sync-hermes.ps1`
- Status check: `scripts/rick-status.ps1`
- Setup guide: `START.md`

## Permanent run handoff (every Cursor/Rick run)

Every run — PASS, WAITING_HUMAN, BLOCK, ESCALATE, provider failure, merge waiting, post-merge, registration, review-packet — must emit **exactly one** canonical repository-tracked Markdown handoff:

`rick/reviews/<stageId>/RICK_HANDOFF__<stageId>__<runId>__<timestamp>.md`

Post-merge closeout naming:

`rick/reviews/<stageId>/RICK_HANDOFF__<stageId>__postmerge__<runId>__<timestamp>.md`

Night Shift naming:

`rick/reviews/night-shift/RICK_NIGHT_SHIFT_HANDOFF__<sessionStart>__<sessionEnd>.md`

**One handoff per run.** Do **not** also create a second generic “Rick Run Handoff” for the same run. Supporting docs (`*_HUMAN_DECISION_PACKET.md`, `*_CLOSEOUT.md`, `*_AUDIT.*`, design docs, test evidence) are allowed and are **not** handoffs.

An `/opt/cursor/artifacts/` copy of that **same** canonical file is optional. Artifact generation must **not** alter reviewed source diff/hash. Prefer `writeRickRunHandoff` / `writeRickRunAudit` only when they write/mirror the single canonical handoff — never a parallel second handoff. End-of-run print:

```
HANDOFF FILE: <exact unique .md path>
HUMAN ATTENTION REQUIRED: YES/NO
CURRENT STAGE: <stageId/status>
NEXT ACTION: <one-line next action>
```
## Do not

- Commit API keys or accept keys pasted in chat
- Point him at local Ollama unless he asks
- Use `qwen3.8-max` (not in his picker) — use **glm-5.3**
- Rename Rick back to Hermes/Jeeves unless he asks
- Write to `~\.hermes` on Windows

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
