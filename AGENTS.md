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
- Skill notes (playbooks): `RickVault/07 Knowledge/Skills/` — repo copy is the source of truth; read `README.md` there and merge into the existing area note, never write a parallel one
- Setup guide: `START.md`

## Permanent run handoff (every Cursor/Rick run)

**Exception: Rick worker jobs.** If your prompt starts with `[Rick worker job]`, do NOT create or edit `rick/reviews/control-center/RICK_HANDOFF__CURRENT.md` in your pull request. Every worker pull request editing that one file made each landing conflict with the rest; Rick writes the handoff. Everything below is for people and for Cursor sessions that are not worker jobs.

```
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
PERMANENT_PREFERENCE=ONE_MD_HANDOFF_PER_ACTIVE_RUN
OWNER=MICHAEL
```

For each active development run / stage / PR workflow, maintain **exactly one** human-readable Markdown handoff.

**Preferred path (active run):**

`rick/reviews/control-center/RICK_HANDOFF__CURRENT.md`

**Alternate (only if stage-specific path required):**

`rick/reviews/<stageId>/RICK_HANDOFF__<stageId>__<runId>.md`

Night Shift sessions may use:

`rick/reviews/night-shift/RICK_NIGHT_SHIFT_HANDOFF__CURRENT.md`

(or one session file updated in place — not a new file per transition).

### Rules

1. **One `.md` handoff per active run.** Update that same file as the run progresses (WAITING_SUPERVISOR → WAITING_HUMAN → MERGED → POSTMERGE → WINDOWS_SYNC → LIVE_E2E → COMPLETE). Do **not** create a new Markdown file at every transition.
2. Put **all** human-readable status in that file (sections as applicable): Current Status; Exact Bind; PR/Branch/Base/HEAD; COMPLETE Artifact Bind; OpenAI Supervisor Review; Human Decision Gate; Authorization Status; Discord Human Gate; Merge Receipt; Post-Merge Verification; Windows Runtime/Sync; Discord Activation; E2E Proof; Tests; Authority Walls; Open Blockers; Superseded/Stale Binds; Durable Gate/Execution Receipt; Next Exact Action; Commands Michael Must Run; Final Closeout.
3. **Do not** create separate human-readable Markdown files for the same run such as `*_HUMAN_DECISION_PACKET.md`, `*_MERGE_RECEIPT.md`, `*_STATUS.md`, `*_PASS_RECEIPT.md`, `*_ACTIVATION_PACKET.md`, `*_TRANSPORT_PACKET.md`, `*_POSTMERGE_HANDOFF.md`, `*_BOOTSTRAP_REVIEW.md`. Those sections belong in the one canonical handoff.
4. If values go stale: update the canonical file and mark them inside it as `SUPERSEDED` / `STALE` / `REUSE_FORBIDDEN` — do **not** create another `.md` file.
5. **Machine evidence may remain separate** (not human handoffs): `COMPLETE.patch` / `.b64`, manifests, Supervisor raw JSON, durable gate JSON, execution receipt JSON, test logs, hash/runtime evidence. The canonical Markdown should **reference** their paths.
6. At any moment report: `CANONICAL_HANDOFF_FILE=<one exact .md path>` — that file is the human-readable source of truth. Chat output: that path + concise current status / next action only — not a list of many handoff filenames.
7. An `/opt/cursor/artifacts/` copy of that **same** canonical file is optional. Artifact generation must **not** alter reviewed source diff/hash.

This does **not** weaken exact HEAD/SHA binding, Supervisor evidence, durable approvals, merge receipts, postmerge verification, Discord gates, audit history, or restart recovery — it only consolidates human-readable documentation.

End-of-run print:

```
CANONICAL_HANDOFF_FILE: <exact .md path>
HUMAN ATTENTION REQUIRED: YES/NO
CURRENT STAGE: <stageId/status>
NEXT ACTION: <one-line next action>
```

## Standing rules (Michael, 2026-10-15)

- **Open-source license rule:** only MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense or CC0 software and models in anything Rick builds, sells or hosts. No GPL/LGPL/AGPL, non-commercial, capped (LTX, Llama, HunyuanVideo, Gemma) or fair-code/source-available (n8n, BUSL, SSPL) licenses; MPL-2.0 only when the package is used unmodified (record `modifiedByUs: false`); weights are checked separately; unknown = not allowed. Record each new dependency or model in the asset library (`kind` software or model) before use. Code: `src/lib/rick-asset-library/license-policy.ts`.
- **Rick Studio and FFmpeg rule (Michael, 2026-10-19):** Rick Studio is for personal use only. FFmpeg (LGPL) is allowed only unmodified and only inside Rick Studio. Both are BANNED from any copy of Rick that could be sold or hosted; the sellable Rick stays MIT, Apache-2.0, BSD or ISC (MPL-2.0 unmodified). Before packaging, run `npx tsx scripts/rick-license-check-package.mts <folder>`: it must print SELLABLE_LICENSE_CHECK=PASS (any Rick Studio or FFmpeg file, folder or dependency fails it). If Rick is ever sold, a lawyer must look at it first. Code: `src/lib/rick-asset-library/sellable-package.ts`.
- **Hybrid compute rule:** local first for volume work once the dual-3090 PC exists, Cursor workers for code, Claude for hard problems and quality control; log provider and reason per job. Claude API credits are wired in only after Michael says he upgraded to Max 5x.

- **Quality over speed (Michael, 2026-10-16):** Rick must learn and get better with every task and never repeat a mistake. A task is DONE only when its work passes its quality check; work graded below a C goes back to READY with the improve notes (twice, then a person). Every graded task is saved as a scrubbed training example for Rick's own model. Lessons repeated 5+ times become a code check, not a note.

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
