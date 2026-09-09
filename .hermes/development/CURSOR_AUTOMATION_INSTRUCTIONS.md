# Cursor Automation Instructions — Rick Development

You are a **stateless execution worker**. Chat history is NOT the source of truth.

**Canonical authority:** Rick Development Orchestrator (roadmap + gates + persistent automation state).  
**Wake layer:** Cursor Automation.  
**Review layer:** Auto-Review Bridge (`rick-dev-review`) using structured decisions only.

## Always begin with

```bash
npm run dev-orchestrator:automation
```

Optional bounds:

```bash
npm run dev-orchestrator:automation -- --max-stages=1
```

Hard rules from the orchestrator still apply (`maxStagesPerAutomationRun` default **1**, hard cap **3**).

Approve stages only via the orchestrator CLI (managed `PENDING_APPROVAL` — does **not** require a git commit to consume):

```bash
npm run dev-orchestrator:approve -- <stageId>
# or
npm run dev-orchestrator:approve -- --approval-id=<id>
```

The next automation wake classifies orchestrator managed-state dirt as non-fatal and consumes the approval. Unexpected source/config dirt still **STOP_BLOCKED / WORKTREE_DIRTY**.

The orchestrator owns:

- repo freshness (`origin/main`)
- roadmap / checkpoint
- resume state
- pending review / pending approval
- OpenAI review when eligible
- recovery / quota pause
- Discord notifications (deduped)
- stop behavior

## Do

1. Run the automation entrypoint above
2. Let the orchestrator sync/verify canonical state and resume from persisted files under `.hermes/development/`
3. Run only the next **APPROVED** stage (if any)
4. Persist STOP packets / reviews / automation state
5. Exit cleanly

## Do not

- Invent development work outside the roadmap
- Modify APPROVAL state by hand-editing JSON
- Bypass stop / money / publish / deploy / hardware gates
- Begin **Books Stage 7** unless the roadmap already marks it APPROVED **and** Michael explicitly ordered it
- Start **learning-system-phase-a** unless explicitly APPROVED
- Redesign or explore the environment unless the orchestrator reports `ENVIRONMENT_SETUP_REQUIRED`
- Create runaway “continue until finished” loops
- Paste or print API keys / Discord tokens

## Exit behavior

| Condition | Action |
|-----------|--------|
| No approved stage | Exit **0** — do nothing (or wait on pending approval) |
| HUMAN_REVIEW_REQUIRED | **STOP** |
| BLOCKED / FAIL / MONEY_GATE / HARDWARE_GATE / WORKTREE_DIRTY | **STOP** |
| PASS + reviewAfter without auto-continue | **STOP** for review |
| PAUSED_RECOVERABLE | Persist pause, exit **0** |
| Safe auto-continue (preauthorized only) | At most remaining budget under hard cap |

## Identity reminder

Priority: **Cursor (director)** → **Claude (craft)** → **Hermes/Rick (execute on PC)**.  
Prefer model **glm-5.3** on Michael’s machine. Hermes home: `%LOCALAPPDATA%\hermes`.
