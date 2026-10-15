# Local site proposals & outreach (draft only)

Sales **proposals**, a **pricing test** ($300–$1,500 setup + $30–$150/mo care), and **one outreach batch** for Michael's approval. Rick never sends email.

## Authority

- **Pricing and contracts:** Michael approves every quote and contract change.
- **Send:** Michael sends manually from his own mailbox after approving `*-approval.md`.
- **CAN-SPAM:** Real sender, physical address in footer, honest subject, opt-out honored (see generated self-checks).

## Config

| File | Purpose |
| --- | --- |
| `config/sender.fixture.json` | Committed placeholder identity for fixture builds |
| `config/sender.private.json` | Your real CAN-SPAM identity (gitignored) — copy from `.example` |
| `config/outreach-batch.fixture.json` | Batch 001 tied to demo fixture prospects |
| `config/outreach-batch.private.json` | Real prospect batch (gitignored) |

Research prospects come from the demos bundle (`prospects.fixture.json` or `prospects.private.json`).

## Commands

```bash
npm run build:local-sites-proposals
npm run smoke:income-local-sites-proposals
```

Fixture output: `generated/` (tracked). Real batches: `generated-private/` (gitignored).

## After build

1. Open `generated/batch-001-approval.md` and review all messages.
2. Edit tiers in outreach JSON if needed, rebuild, then confirm pricing with Michael.
3. When approved, Michael sends; log `sent_by_michael` in the prospect log.
4. Honor opt-out via `RickVault/07 Knowledge/Skills/local-business-do-not-contact.csv`.

Source: `01 Human/Goals.md` · `roadmap_item=income-local-sites-proposals`
