# CONTINUE — Control Deck + Rick (saved for next session)

**Saved:** 2026-09-07  
**Branch:** `main` (pushed to `tmp`)  
**Last commits:** Control Deck Stage 1 rebuild + UI smoke audit

## Where we left off

Stage 1 **Control Deck rebuild + Rick Command Center** is **PASS**. Stopped per Stage 1 stop condition (no platform writes / publish / spend / production deploy).

### Running locally (this VM)

| App | URL | Notes |
|-----|-----|-------|
| Rick | http://127.0.0.1:3847 | Next.js |
| Control Deck | http://127.0.0.1:3849 | Sibling app under `control-deck/` |

**Control Deck demo login:** `control-deck-demo-password`

### Key paths

```text
/workspace/control-deck/          # separate Node app (not inside Rick UI)
/workspace/src/lib/rick-control-deck-analytics/   # Rick bridge (existing)
CONTROL_DECK_REBUILD_STAGE_1_{REPORT,AUDIT}.md
control-deck/audit.md             # UI smoke PASS
CONTROL_DECK_UI_SMOKE_AUDIT.md
```

### Honest status

```text
LIVE PLATFORM DATA VERIFIED:        NO
LIVE CONTROL DECK → RICK VERIFIED:  YES (localhost SAMPLE/FIXTURE → bridge)
PLATFORM WRITES:                    DISABLED
```

**Biggest remaining gap:** real platform OAuth / live Etsy·YouTube·TikTok·Facebook acceptance.

### Env setup (Cloud)

- Proposed: `install: npm ci`, `start: npm run dev`
- Draft build succeeded: `bld-20260907-292e5a27-3a42-4f9e-9d68-859b0b546f50`
- User may still need to **Save** in Environment panel if not already saved.

### Do NOT do next without Michael + review

- Platform write actions
- Autonomous posting / ad spend / payments
- Production deployment
- 200B-specific work

### Sensible next session picks

1. Confirm env Save + Control Deck still boots
2. Real platform connection acceptance (read-only) when credentials available
3. Only then consider later stages (approvals write path, attribution, Lemon Squeezy)

## Leave alone

- Untracked `RICK_PASSIVE_INCOME_CAPABILITY_AUDIT.md`
- `vault/RICK/Opportunities/`
- Secrets / `.env` / `control-deck/data/*.db`
