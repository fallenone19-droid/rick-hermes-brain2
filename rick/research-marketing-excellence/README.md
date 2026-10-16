# Research & marketing excellence

**Roadmap item:** `michael-rick-research-marketing-excellence-b9cbcf`

Method-first tooling (no accounts required): competitor teardown scaffolds, per-platform marketing playbooks, weekly trend radar, and a post-metric scorecard once listings/posts exist.

## Commands

```powershell
npx tsx scripts/rick-research-marketing-teardown-init.mts --niche-id adhd-planner-printable --niche-label "ADHD weekly planner" --platform etsy
npx tsx scripts/rick-research-marketing-trend-radar.mts --force
npx tsx scripts/rick-research-marketing-record-post.mts --post-id yt-001 --platform youtube --views 1200 --lesson "Strong hook in first second"
npx tsx scripts/rick-research-marketing-scorecard.mts
```

Weekly trend radar **ships switched OFF** until `RICK_RESEARCH_MARKETING_TREND_RADAR_ENABLED=1` (or pass `--force` once).

Playbook and artifact root: `%LOCALAPPDATA%\hermes\rick-research-marketing-excellence\`.

Control Center **Health** shows trend radar + scorecard freshness (`data-health-rick-research-marketing`).

Skill note: `RickVault/07 Knowledge/Skills/income-sales-distribution-expert.md`.
