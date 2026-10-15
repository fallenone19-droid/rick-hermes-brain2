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

Draft **proposals**, a **pricing test** ($300–$1,500 setup; $30–$150/mo care with updates/monitoring/maintenance), and **one outreach batch** for Michael. **Rick does not send email.**

## Commands

```bash
npm run build:local-sites-proposals
npm run smoke:income-local-sites-proposals
```

## Review

Open `rick/income/local-sites-proposals/generated/batch-001-approval.md`. Confirm CAN-SPAM footer (real sender, postal address, opt-out). Contracts and final pricing need Michael before any prospect sees a number.

## Private config

Copy `config/sender.private.json.example` → `sender.private.json` with your real CAN-SPAM identity. Real prospect outreach uses `outreach-batch.private.json` (gitignored); output lands in `generated-private/`.
