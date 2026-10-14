---
name: revenue-os
description: Passive and passive-income improvement loop — scorecards, experiments, no invented metrics.
---

# Revenue OS

## Rules

- Never invent views/RPM/revenue  
- Connecting billing/analytics APIs or changing monetization = **L3**  
- Analyzing numbers Michael pastes = L0/L1  
- One experiment at a time  
- Prefer cheap experiments (title/thumb/hook) before expensive ones  

## Income experiments

Track every product, video, and listing in Control Center **Experiments** (`/income-experiments`).

- Listings and products: check in **14 days**
- Videos: check in **7 days**
- On the check date: **scale**, **improve**, or **kill** — decision is stored and appended to that avenue's vault skill note (`07 Knowledge/Skills/*-experiments.md`)

CLI due list: `npx tsx scripts/rick-income-experiment-check.mts`

## Money ledger

Read-only ledger: `control-center/lib/money-ledger.js`.

- Sales, views, and settled revenue by platform
- Per-avenue profit and loss = settled revenue minus spend, and only when both numbers are real
- Pending and estimated never count as revenue
- Sample and fixture rows never count
- Income, Money Goals, and Budget show these figures when real rows exist
- Michael sets the monthly income target on Money Goals
- Never print API tokens

## After activity

Fill scorecard template (`kids-media/SCORECARD-TEMPLATE.md`).  
Promote lessons to git brain for Bridge A sync to Jeeves.

## Drills

Simulated scorecards must say **hypothetical-training**.
