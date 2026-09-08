# RICK DEVELOPMENT AUTOMATION — LIVE DISCORD ACCEPTANCE REPORT

**Status: FAIL until webhook secret is injected**

## Required secret

| Name | Where |
|------|--------|
| `DISCORD_ORCH_WEBHOOK_URL` | Cursor Cloud environment **Secrets** (not chat) |

Optional fallback: `DISCORD_WEBHOOK_URL` (prefer ORCH name).

## Command

```bash
npm run smoke:dev-automation-live-discord
```

## Expected live message

```
RICK AUTOMATION LIVE TEST

Status: PASS

Cursor Automation → Rick Orchestrator → Auto Review → Discord delivery completed successfully.

No business action was performed.
No publishing or spending was enabled.
```

## Books

- Stage 5: do not rerun
- Stage 6: PLANNED / NOT APPROVED
