# rick-research

Phase 2 Research & Market Intelligence Engine for Rick.

## When to use

- Score a niche / opportunity with evidence
- Compare niches
- Promote a Phase 0 queued research question into a real run
- Write research notes to the shared Obsidian vault (approve-to-apply)

## Tools

| Tool | Purpose |
|------|---------|
| `research_run` | Full pipeline (default `mode=fixture`) |
| `research_score` | One niche → opportunity card |
| `research_compare` | Two niches by long-term score |
| `research_promote_queue` | Phase 0 queue → Phase 2 run |
| `queue_research` | Phase 0 enqueue only (no fetch) |
| `list_research_queue` | List queued asks |

## Pipeline (locked)

```
Question → sources → collect → dedupe → credibility → extract → patterns → score → recommend
```

## Safety

- No invented metrics or testimonials
- Cite sources or mark confidence low
- Recommendation must **not** start Book/Video/Etsy factories (STRAY until those phases)
- Vault writes: propose first; `approved=true` only after Michael says so

## Modes

- `fixture` — offline curated notes under `vault/RICK/Research/fixtures/` (default for smoke)
- `live` — registered web sources (may fail offline)
- `mixed` — fixtures + web

## Output shape

```
NICHE: …
DEMAND: …
COMPETITION: …
PRODUCTION COST: …
RPM POTENTIAL: …
REPEATABILITY: …
IP POTENTIAL: …
MERCHANDISING: …
BOOK SPINOFF: …
LONG TERM SCORE: x/10
```
