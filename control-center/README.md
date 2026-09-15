# Rick Control Center — Stage 1

Self-hosted **development control surface** for Michael. Separate from Control Deck (business dashboard) and from Rick’s Next.js brain UI.

```text
/workspace/                 # Rick application (Next.js)
/workspace/control-deck/    # Business dashboard
/workspace/control-center/  # This product — development Control Center
```

## What Stage 1 does

- Responsive shell (desktop + phone browser + installable PWA)
- Task Inbox / Queue / Active Jobs with durable canonical IDs
- Approvals with exact stage/task binding and single-use consume
- OpenAI Review + Status (read supervisor/orchestrator state)
- Logs + Receipts (requested / attempted / verified — no false claims)
- Projects + Settings (session/device list, remote sign-out)
- Auth required, HTTPS-ready cookies, no raw secrets in HTML

## What it does not do

No spend, publish, deploy, hardware, voice/camera, unrestricted shell, BUSINESS_OPERATIONS_GATE opening, approval-semantics weakening, or Linear-trigger removal.

## Run

```bash
cd control-center
node server.js
```

First visit `/setup` to set a password. Data lives in `control-center/data/` (gitignored).

Tests:

```bash
cd control-center && npm test
```

From repo root: `npm run smoke:rick-control-center-stage1`
