# Control Deck UI Smoke Audit

**Date:** 2026-09-07  
**Source:** Manual browser smoke via computer-use agent  
**App:** http://127.0.0.1:3849  
**Login:** local demo password (preconfigured SAMPLE instance)

```text
CONTROL DECK UI SMOKE AUDIT:
PASS

Login page (preconfigured, not setup redirect):  PASS
Dashboard login:                                 PASS
Overview branding:                               PASS
SAMPLE data banner / labels:                     PASS
Revenue + Orders metrics present:                PASS
Contribution profit honesty (UNKNOWN):           PASS
Ads ROAS = UNKNOWN (not invented):               PASS
Rick Command Center reachable:                   PASS
Rick status honest (CONNECTED / real counts):    PASS
Connections LIVE PLATFORM DATA VERIFIED: NO:     PASS
Mobile viewport (~400px) usable:                 PASS

PLATFORM WRITES:                                 DISABLED
LIVE PLATFORM DATA VERIFIED:                     NO
```

## Evidence screenshots

| Page | Artifact |
|------|----------|
| Login | `/opt/cursor/artifacts/screenshots/cd-login-computeruse.webp` |
| Overview | `/opt/cursor/artifacts/screenshots/cd-overview-computeruse.webp` |
| Ads | `/opt/cursor/artifacts/screenshots/cd-ads-computeruse.webp` |
| Rick | `/opt/cursor/artifacts/screenshots/cd-rick-computeruse.webp` |
| Connections | `/opt/cursor/artifacts/screenshots/cd-connections-computeruse.webp` |
| Overview mobile | `/opt/cursor/artifacts/screenshots/cd-overview-mobile-computeruse.webp` |

## Verdict

UI smoke confirms Stage 1 Control Deck is runnable locally with honest SAMPLE labeling, UNKNOWN ROAS without attribution, and no live platform verification claimed.
