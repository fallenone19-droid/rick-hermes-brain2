---
title: Money ledger
type: knowledge
project: income
status: live
updated: 2026-10-11
authority: read-only
owner: Michael
confidence: high
tags:
  - money-ledger
  - income
  - profit-and-loss
source: 01 Human/Goals.md
roadmap_item: income-money-ledger
task_id: rt_d873873a7a6a
live_vault_rel: 07 Knowledge/Skills/money-ledger.md
---

# Money ledger

`01 Human/Goals.md` is the job source. It is not in this git checkout. This note records the read-only ledger that job asked for.

The ledger is `control-center/lib/money-ledger.js`. It does not call platform APIs and it does not write the Control Deck database.

## What it shows

| Figure | Rule |
| --- | --- |
| Sales, views, revenue | By platform, from live or manual rows only |
| Profit and loss | Settled revenue minus spend, per avenue, when both numbers are known |
| Pending and estimated | Shown apart from revenue. They never become settled |
| Sample and fixture | Omitted |

## Where it shows up

Income, Money Goals, and Budget use the ledger when real rows exist. With no real rows those spots stay NO DATA.

Michael sets the monthly income target on Money Goals. The ledger does not invent that target.

## Walls

No spend authority, no publish, no token values in the ledger or on the page. Secret names may appear only as `[REDACTED]`.
