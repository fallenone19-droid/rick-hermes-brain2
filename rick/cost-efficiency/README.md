# Rick cost efficiency

**Roadmap item:** `michael-rick-cost-efficiency-1bed47`

Extends **rick-cost-control**: cheapest adequate model per step (local/Ollama first), prompt caching, Night Shift for heavy batches, reusable pipelines, free tools first, ledger cost per finished product, and a monthly savings report.

## Commands (HERMES_HOME required)

```powershell
$env:HERMES_HOME = "$env:LOCALAPPDATA\hermes"
npx tsx scripts/rick-cost-efficiency-record.mts --product-id listing-001 --kind etsy-listing --title "Weekly planner"
npx tsx scripts/rick-cost-efficiency-monthly.mts
```

**Ships switched OFF** until you run these scripts — worker launch prompts carry the policy only; nothing writes ledger lines automatically.

## Health

Control Center **Health** shows the latest monthly report summary (`data-health-rick-cost-efficiency`).
