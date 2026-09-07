# Rick Hermes Brain

Cursor-operated brain for **Rick** (Hermes Agent on Ollama Cloud).

**Read [`START.md`](START.md) first** — clean restart path.  
**Business plan / brain priority:** [`rick/BUSINESS-PLAN.md`](rick/BUSINESS-PLAN.md)

## Defaults

- Agent: **Rick** (`rick/SOUL.md`)
- Provider: **Ollama Cloud**
- Model: **glm-5.3**
- Hermes home (Windows): `%LOCALAPPDATA%\hermes`
- Work: books, YouTube, major coding

## Quick sync (Windows)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
# put fresh key in %LOCALAPPDATA%\hermes\.env — never in chat
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
hermes model   # Ollama Cloud → glm-5.3
hermes chat
```

## Layout

| Path | Purpose |
|------|---------|
| `START.md` | Clean start-over checklist |
| `AGENTS.md` | Instructions for Cursor |
| `rick/SOUL.md` | Rick identity |
| `.hermes/skills/` | Hermes skills |
| `scripts/sync-hermes.ps1` | Apply repo → `%LOCALAPPDATA%\hermes` |
| `scripts/verify-ollama.ps1` | Test Ollama Cloud auth (no key print) |
| `hermes/` | Config templates |
| `src/` | Optional cockpit UI |

**Locked plan:** [`rick/LOCKED-PLAN.md`](rick/LOCKED-PLAN.md) · active phase [`rick/ACTIVE-PHASE.md`](rick/ACTIVE-PHASE.md)

## Foundation (Phases 0–9)

```bash
npm install
npm run smoke:foundation   # phase0–8 (core … etsy)
npm run smoke:phase4       # Video Intelligence only
npm run smoke:phase5       # Content Repurposing only
npm run smoke:phase6       # Coding Engine only
npm run smoke:phase7       # Website Intelligence only
npm run smoke:phase8       # Etsy Business Engine only
npm run smoke:phase9       # Opportunity Engine only
npm run dev                # cockpit http://127.0.0.1:3847
```

Phase 2 Research: `research_run` / `research_score` / `research_compare` (fixture-first).  
Rick Eyes Stage 3: live `GENERAL_WEB_SEARCH` via Brave when `BRAVE_SEARCH_API_KEY` is set (`npm run smoke:eyes-stage3`).  
Brave Activation Stage 1: security-gated provider status + live path (`npm run smoke:brave-stage1`; live key → `npm run test:brave-live`).  
Rick Eyes Stage 4: `PAGE_FETCH` opens search result URLs, extracts text, keeps search snippets separate (`npm run smoke:eyes-stage4`).  
Rick Eyes Stage 5: contextual source credibility + evidence quality bands (`npm run smoke:eyes-stage5`).  
Rick Eyes Stage 6: claim extraction + evidence linking; truth stays `NOT_EVALUATED` (`npm run smoke:eyes-stage6`).  
Rick Eyes Stage 7: multi-source evidence-backed synthesis; no truth/winner selection (`npm run smoke:eyes-stage7`).  
Rick Eyes Stage 8: query planning & research decomposition (`npm run smoke:eyes-stage8`).  
Rick Eyes Stage 9: durable ResearchRun persistence & history (`npm run smoke:eyes-stage9`).  
Rick Eyes Stage 10: shared Obsidian research projection (`npm run smoke:eyes-stage10`).  
Rick Eyes Stage 11: freshness & historical reuse control (`npm run smoke:eyes-stage11`).  
Rick Eyes Stage 12: conflict detection & reconciliation (`npm run smoke:eyes-stage12`).  
Rick Eyes Stage 13: research completeness / verification gate (`npm run smoke:eyes-stage13`).  
Rick Eyes × Opportunity Integration Stage 1: evidence-backed opportunity ranking (`npm run smoke:eyes-opportunity`).  
Control Deck Analytics Bridge Stage 1: READ-ONLY CD → Analytics ingest (`npm run smoke:control-deck-analytics-stage1`; live URL via `CONTROL_DECK_ANALYTICS_URL`, never expose token).  
Phase 3 Books: `book_discover` → one chapter at a time.  
Phase 4 Video: `video_discover` → many short scenes (never one-shot 30-min).
Phase 5 Repurpose: `repurpose_start` → multi-channel package (never auto-post).
Phase 6 Coding: `code_start` → … → `code_loop` (write→run→test→inspect→fix→retest; never auto-deploy).
Phase 7 Websites: `site_start` → … → launch/maintain (never website-factory dump / auto-publish).
Phase 8 Etsy: `etsy_start` → … → publish/monitor/improve (never etsy-factory dump / auto-publish / invented revenue).
Phase 9 Opportunities: `opp_start` → … → dashboard/track (never random MMO lists / invented revenue / auto-start factories).
Phase 10 AI Lab: `ailab_start` → … → monitor (never AI-factory dump / auto-deploy / invented accuracy).
Phase 11 Model Manager: `model_list` / `model_route` / prefs / health (never forever-lock to one model). Phase 12+ remain STRAY.

```bash
npm run smoke:phase10
npm run smoke:phase11
npm run audit:phase11
```


## Phase 15 — Command Center

Dashboard at `/command` — active projects, market intelligence, Rick recommends.

```bash
npm run smoke:phase15
npm run audit:phase15
npm run dev   # http://127.0.0.1:3847/command
```
