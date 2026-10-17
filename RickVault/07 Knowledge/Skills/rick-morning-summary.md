---
title: Morning summary (8am Discord)
type: knowledge
project: rick
status: live
updated: 2026-10-15
source: 01 Human/Goals.md
roadmap_item: rick-morning-summary
---

# Morning summary

Daily **8:00** (America/New_York) Discord post: what landed overnight, **one batch link** for approvals, money in/out (read-only ledger), and today's plan from Goals.md **Today** or the worker queue.

**Ships switched OFF** until `RICK_MORNING_SUMMARY.json` has `"enabled": true`. Weekly opportunity content stays on **Sundays** on Command Center → Opportunities (the morning post only points there on Sunday).

Watch script: `scripts/rick-morning-summary-watch.mjs` (runs from `rick-phone-alert-watch.mjs` on each gate poll). The installed copy under `%LOCALAPPDATA%\\hermes\\scripts` loads `control-center/lib/morning-summary.js` from `RICK_WINDOWS_RUNTIME`, then `C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain`, then the WSL mount path — not from Hermes scripts alone (L-044). Set `RICK_PHONE_PUBLIC_ORIGIN` in Hermes `.env` for a clickable batch URL. Successful posts also land in `rick-app-alerts/inbox.json` (`kind: morning`).
