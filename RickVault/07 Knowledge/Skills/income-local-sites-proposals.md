---
title: Local site proposals & outreach batch
type: knowledge
project: income
status: draft
owner: agent_automation
source: 01 Human/Goals.md
roadmap_item: income-local-sites-proposals
task_id: rt_fb5b5b0483aa
human_contact: Michael
outreach_approval: Michael required before any contact
---

# Local site proposals (pricing test + batch 001)

Draft **proposals**, a **pricing test** (setup and care prices follow websites.md 2B: Site Starter $1,200 ($750 founding), Site Plus $2,200 ($1,500), Redesign from $900 ($600); care $75/mo, founding $49/mo for 6 months; Care Plus $150/mo; the $30 Monitor tier was dropped by Michael 2026-10-15), and **one outreach batch** for Michael. **Rick does not send email.**

## Commands

```bash
npm run build:local-sites-proposals
npm run smoke:income-local-sites-proposals
```

## Review

Open `rick/income/local-sites-proposals/generated/batch-001-approval.md`. Confirm CAN-SPAM footer (real sender, postal address, opt-out). Contracts and final pricing need Michael before any prospect sees a number.

## Private config

Copy `config/sender.private.json.example` → `sender.private.json` with your real CAN-SPAM identity. Real prospect outreach uses `outreach-batch.private.json` (gitignored); output lands in `generated-private/`.
