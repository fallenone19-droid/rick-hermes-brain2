# Rick Software Verification Stage 2 — Report

**Status:** PASS  
**Updated:** 2026-09-07  
**Module:** `src/lib/rick-software-verification/`

## Purpose

Close the gap where Rick could build/package local MVPs but could not verify real localhost browser/UI workflows. Stage 2 adds:

```text
SoftwareProject → Acceptance → Start local app (127.0.0.1)
→ Health → Localhost browser workflows → Observe
→ Repair via Execution Engine → Re-test → SOFTWARE_VERIFIED_LOCAL
```

## Architecture (extends existing — no second factory)

| Piece | Role |
|-------|------|
| Software Factory | `UI_VERIFICATION_REQUIRED` for WEB_APP/MICRO_SAAS/DESKTOP after local ready |
| Execution Engine | App start classification, repair `WRITE_FILE`, artifacts, feedback |
| Verification engine | Orchestrates start → health → workflows → repair → gate |
| Chrome CDP | System Chrome headless; no Playwright/Puppeteer |
| Control Deck events | JSONL under `.hermes/memory/software-verification/` |
| Tools | `verify_run`, `verify_status` |

## Commands

```bash
npm run smoke:software-verification-stage2
npm run audit:software-verification-stage2
```

## Acceptance gates

| Result | Meaning |
|--------|---------|
| `SOFTWARE_VERIFIED_LOCAL` | Critical workflows pass; no unresolved CRITICAL/HIGH; build/test gate ok |
| `SOFTWARE_VERIFIED_WITH_WARNINGS` | Noncritical defects / HIGH console noise documented |
| `SOFTWARE_NOT_VERIFIED` | App start fail, critical workflow fail, build fail, repair limit |
| `BROWSER_VERIFICATION_BLOCKED` | No Chrome/CDP available |
| `STALE_VERIFICATION` | Code hash changed after prior pass |

## Security / scope

- Bind: `127.0.0.1` only; `0.0.0.0` blocked
- Browser: localhost / 127.0.0.1 only → `EXTERNAL_NAVIGATION_BLOCKED`
- No production deploy / publish / spend / external account automation
- `TECHNICALLY_VERIFIED ≠ MARKET_VALIDATED`

## Smoke coverage (78–96)

CRUD web PASS · UI-fail NOT_VERIFIED · build-fail NOT_VERIFIED · console + secret redaction · API 500 · mobile · persistence · validation · repair loop · repair limit · external nav block · stale hash · API/CLI without browser · crash recovery · events · feedback tech≠market

## Honest re-score

| Capability | Before | After | Gap to 90 |
| ---------- | -----: | ----: | --------: |
| Software Development | 72 | **80** | 10 |
| Automation | 60 | **66** | 24 |
| Autonomy | 55 | **58** | 32 |
| Feedback Loops | 81 | **82** | 8 |

Software Development rises because Rick can now verify real user workflows locally, not only unit/build output. Automation/Autonomy rise moderately (local verify loop + tools). Feedback gains a thin technical lesson path from verification failures without market-demand inflation.

## Biggest remaining software verification gap

No multi-browser matrix, no full visual regression baselines, no keyboard/a11y depth beyond basics, and no authenticated multi-page app fixtures — Stage 2 is localhost Chrome CDP + fixture CRUD/API/CLI only.

## STOP

Do **not** add production deployment, autonomous publishing, payments, live ads, business-account mutation, unrestricted external browser automation, or privilege escalation.

Michael + ChatGPT review before the next stage.
