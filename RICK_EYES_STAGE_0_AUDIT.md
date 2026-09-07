# RICK EYES — STAGE 0 AUDIT

**Plan:** Rick Needs Eyes — Live Research Engine Build Plan  
**Stage:** 0 — Audit the current research system  
**Date:** 2026-09-07  
**Constraint:** Read-only. No research code modified in this stage.  
**Verdict:** Phase 2 research exists and works as a **fixture-first, keyword-heuristic pipeline** with **one optional live Wikipedia page fetch**. It does **not** yet give Rick reliable multi-source eyes, provenance classes, claim/conflict synthesis, or live marketplace adapters.

---

## Executive summary

| Question | Answer |
|----------|--------|
| Does Rick have a research engine? | **Yes** — `src/lib/rick-research/` (Phase 2) |
| Default mode? | **`fixture`** everywhere (pipeline, tools, book/video wrappers, smokes) |
| Truly live sources today? | **1 static URL** — Wikipedia Children's literature (when `mode=live` or `mixed`) |
| Query-driven web search? | **No** |
| Provenance kinds LIVE / ESTIMATE / HEURISTIC / FIXTURE / CACHED / UNKNOWN? | **Not in types** — docs have `collectedAt` only; no DataKind |
| Scoring? | **Heuristic** regex extract + baseline/nudge formula (0–10 dims) |
| Who consumes the engine? | **Books + Video** call `runResearch`. Etsy, Opportunity, Coding, Command, Learn, AI Lab use **parallel fixture stubs** |
| API keys for research? | **None** |
| Ready for Stage 1? | **Yes** — extend types/contracts without rewriting Rick |

---

## 1. Existing research architecture

### Module root: `src/lib/rick-research/`

| File | Role | Key exports |
|------|------|-------------|
| `types.ts` | Shared contracts | `ResearchSource`, `CollectedDoc`, `ExtractedSignal`, `DimensionScore`, `OpportunityCard`, `ResearchRun` |
| `sources.ts` | Built-in registry + mode filter | `SOURCE_REGISTRY`, `getSource`, `sourcesForMode` |
| `collect.ts` | Fixture read / manual notes / HTML fetch | `collectFromSources` |
| `dedupe.ts` | Drop empty/failed + near-duplicates | `dedupeDocs` |
| `credibility.ts` | Tier weights + ranking | `credibilityWeight`, `rankDocsByCredibility` |
| `extract.ts` | Regex keyword → signals | `extractSignals`, `identifyPatterns` |
| `score.ts` | 8-dimension opportunity scoring | `scoreOpportunity` |
| `recommend.ts` | Advice + card format + compare | `makeRecommendation`, `formatOpportunityCard`, `compareOpportunities` |
| `pipeline.ts` | Orchestration + vault note body | `runResearch`, `promoteQueuedResearch`, `scoreNicheOnly`, `compareNiches`, `researchRunToVaultNote` |
| `index.ts` | Barrel re-exports | all of the above |

### Locked pipeline (`runResearch`)

```text
Question
  → sourcesForMode(mode)
  → collectFromSources
  → dedupeDocs
  → rankDocsByCredibility
  → extractSignals
  → scoreOpportunity
  → makeRecommendation
  → ResearchRun { docs, signals, card }
```

Default: `mode = opts.mode ?? "fixture"` in `pipeline.ts`.

### Phase 0 companion: `src/lib/rick-core/research.ts`

- Queue-only research asks (`queueResearchQuestion`, `listResearchQueue`, `markResearchDone`)
- `webResearchHook` — **stub**: `executed: false`, message that Phase 2 owns live fetch; queues the query
- Storage: `.hermes/memory/rick-research-queue.json`

### Skill / vault docs

- `.hermes/skills/rick-research/SKILL.md` — documents fixture/live/mixed; default fixture; STRAY guard
- `vault/RICK/Research/README.md` — fixtures / runs / queue path
- `vault/RICK/Market Intelligence/README.md` — placeholder only (no write path from tools)
- Spec/audit: `rick/core/PHASE-2-SPEC.md`, `rick/core/PHASE-2-AUDIT.md`

---

## 2. Existing source adapters

Registry lives in `sources.ts` (`SOURCE_REGISTRY`):

| id | kind | credibility | What it does |
|----|------|-------------|--------------|
| `fixture_preschool_patterns` | `fixture` | medium | Reads `vault/RICK/Research/fixtures/preschool-story-patterns.md` |
| `fixture_yt_kids_constraints` | `fixture` | high | Reads `kids-content-constraints.md` |
| `web_wikipedia_childrens_lit` | `web` | medium | `fetch` static URL `https://en.wikipedia.org/wiki/Children%27s_literature` |
| `manual_user` | `manual` | high | Only if `manualNotes` provided |

### Mode filter (`sourcesForMode`)

| Mode | Included kinds |
|------|----------------|
| `fixture` | fixture + manual |
| `live` | web + manual |
| `mixed` | all registry entries |

`kind: "queue"` exists on the type but **nothing is registered as queue**.

### Collection behavior (`collect.ts`)

- **Fixture:** local filesystem read
- **Manual:** text from caller
- **Web:** unauthenticated `fetch(url)` with `User-Agent: RickResearchBot/0.1`, 12s timeout, HTML stripped, truncated to 6000 chars
- **No** search API, no page ranking by query relevance, no query substitution into the Wikipedia URL

---

## 3. Which sources are actually live

| Source | Live? | Notes |
|--------|-------|-------|
| `web_wikipedia_childrens_lit` | **Yes, when mode=live/mixed** | Real HTTP fetch of one fixed page — **not** query-driven |
| Fixture markdown files | No | Offline curated smoke data |
| Manual notes | No | User-supplied ESTIMATE-like input (unlabeled today) |
| YouTube / Etsy / Trends / news / SERP | **None** | Not implemented |
| Phase 0 `web_research_hook` | **No fetch** | Explicit stub |

**Bottom line:** “Live mode” today means “fetch the one registered Wikipedia URL,” not “search the internet for the question.”

---

## 4. Which sources are fixtures

| Artifact | Path / id |
|----------|-----------|
| Preschool story patterns | `vault/RICK/Research/fixtures/preschool-story-patterns.md` |
| Kids content constraints | `vault/RICK/Research/fixtures/kids-content-constraints.md` |
| Registry entries | `fixture_preschool_patterns`, `fixture_yt_kids_constraints` |
| Etsy research (separate) | `fixture:etsy-niche-signals`, `fixture:search-trends-stub` in `rick-etsy/workflow.ts` |
| Opportunity engine (separate) | `fixture:opportunity-signals`, hardcoded `demand: 7` etc. in `rick-opportunity/workflow.ts` |
| Command Center seed intel | `source: "fixture:research-compare (phase-2)"` — not a live call |
| Coding market stub | hardcoded `longTermScore: 7.2` |

Fixtures are labeled in notes/README for Phase 2 registry; **downstream engines often say “fixture” in copy but never share a typed DataKind with the research engine.**

---

## 5. Which sources / outputs are heuristic

| Layer | Heuristic? | Evidence |
|-------|------------|----------|
| `extractSignals` | **Yes** | Regex keyword patterns; comment: “heuristic, no LLM” |
| `identifyPatterns` | **Yes** | Aggregates signal confidence by key |
| `scoreOpportunity` | **Yes** | Default baselines + presence nudges; kids_policy soft-caps RPM |
| Long-term score | **Yes** | Weighted blend of dimensions (demand, repeatability, IP, book spinoff, …) |
| Recommendation text | **Yes** | Rule thresholds on dimension scores |
| Credibility ranking | Lightweight tier map | high=1, medium=0.7, low=0.35, unknown=0.2 — not live authority scoring |

Fixture-only runs already warn: *“Fixture-only run — scores are pattern estimates, not live market proof.”* That warning is string-based, not a typed provenance field.

---

## 6. Current interfaces / types

From `src/lib/rick-research/types.ts`:

```text
CredibilityTier = high | medium | low | unknown

ResearchSource {
  id, name, url?, kind: fixture|web|manual|queue, credibility, notes?
}

CollectedDoc {
  sourceId, title, url?, text, collectedAt, ok, error?
}

ExtractedSignal {
  key, value, sourceId, confidence (0–1)
}

ScoreDimension =
  demand | competition | production_cost | rpm_potential |
  repeatability | ip_potential | merchandising | book_spinoff

DimensionScore {
  dimension, label, score (0–10), rationale, evidenceSourceIds[]
}

OpportunityCard {
  niche, lane?, dimensions[], longTermScore (0–10),
  recommendation, confidence high|medium|low,
  sources[], warnings[], createdAt
}

ResearchRun {
  id, question, lane?, mode: fixture|live|mixed,
  docs[], signals[], card, queueId?
}
```

### Gaps vs Eyes plan Stage 1 contract

Missing (among others):

- `ResearchMode` / DataKind covering LIVE, CACHED, FIXTURE, HEURISTIC, ESTIMATE, UNKNOWN (and plan’s LIVE FACT / REPORTED CLAIM / INFERENCE)
- `SourceType` (web, api, marketplace, social, news, …)
- `ResearchEvidence` with query, claims[], publishedAt, freshness, relevance, credibility scores as first-class fields
- Explicit separation of **raw evidence** vs **interpretation**
- Persistent research-run status machine (`planned|running|completed|partial|failed`)
- Conflict / unknown lists on the run object

---

## 7. Existing research tool names

### Phase 2 tools (`src/lib/rick-core/tools.ts`)

| Tool | Purpose | Default mode |
|------|---------|--------------|
| `research_run` | Full pipeline; optional vault propose/write | **fixture** |
| `research_score` | Niche → opportunity card text | **fixture** |
| `research_compare` | Two niches by long-term score | **fixture** |
| `research_promote_queue` | Phase 0 queue → `runResearch` | **fixture** |

Mode coercion: `args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture"`.

### Phase 0 tools

| Tool | Behavior |
|------|----------|
| `queue_research` | Enqueue only |
| `web_research_hook` | Stub; queues; `executed: false` |
| `list_research_queue` | List JSON queue |

### Related tools that call the engine

| Tool | Module |
|------|--------|
| `book_market` | `rick-books` → `runResearch` |
| `video_research` | `rick-video` → `runResearch` |

### Not present (Eyes plan Stage 22)

`research_search`, `research_fetch`, `research_source`, `research_claims`, `research_deep`, `research_refresh`, `research_status`, `research_history`, `research_market` — **absent**.

---

## 8. Existing storage format

| What | Where | Format |
|------|-------|--------|
| Runtime queue | `.hermes/memory/rick-research-queue.json` | `{ version: 1, requests: ResearchRequest[] }` |
| Fixtures | `vault/RICK/Research/fixtures/*.md` | Markdown + frontmatter `authority: fixture` |
| Run notes | `vault/RICK/Research/runs/${run.id}.md` | Only after propose + `approved=true` |
| Market Intelligence | `vault/RICK/Market Intelligence/` | README placeholder — **no tool writes here** |
| Vault root override | `RICK_VAULT_PATH` | `resolveVaultRoot()` in `obsidian.ts` |

### Vault note shape (`researchRunToVaultNote`)

Frontmatter: `title`, `authority: research-run`, `updated`, `run_id`, `mode`  
Body: question, opportunity card (text block), docs collected list, factory-gate reminder.

### Gate

`proposeVaultWrite` → `applyVaultWrite(..., { approved: true })`. Research never silently writes.

Shared Cloud ↔ Local vault architecture is intact and must be preserved.

---

## 9. Existing tests

| Script | npm | Coverage |
|--------|-----|----------|
| `scripts/phase2-research-smoke.ts` | `smoke:phase2` | Fixture run, promote, compare, tools, vault propose-not-apply |
| `scripts/phase2-capability-audit.ts` | `audit:phase2` | Modules, pipeline steps, card shape, tools, vault deny; **live mode PARTIAL** |
| Included in | `smoke:foundation` | |

Smoke header states fixture mode, no API key.

**Not covered today (Eyes Stage 20 gaps):**

- Live search returns evidence
- Failed live never becomes fixture silently
- Every live evidence has retrieval timestamp + provenance kind
- Conflict detection, freshness warnings, historical compare
- Opportunity ranking consuming live evidence

---

## 10. What can be reused

1. **Pipeline skeleton** — collect → dedupe → credibility → extract → score → recommend  
2. **Tool + queue + promote surface** — extend rather than replace  
3. **Opportunity card dimensions** — keep; add provenance labels  
4. **Fixture mode** — keep for offline smoke; must never masquerade as LIVE  
5. **`SOURCE_REGISTRY` / `sourcesForMode`** — natural extension point for capability-based registry  
6. **Approve-to-vault write** — keep propose → approve  
7. **STRAY / no-factory recommendation guard**  
8. **Book + Video adapters** already call `runResearch` — first consumers of real eyes  
9. **HTML strip + timeout fetch helper** in `collect.ts` — seed for page retrieval Stage 4  
10. **Shared Obsidian vault layout** under `vault/RICK/Research/`

---

## 11. What needs modification

1. **`types.ts`** — add evidence contract + DataKind / ResearchMode; extend `CollectedDoc`, signals, dimensions, cards, runs  
2. **`sources.ts`** — capability-based registry (GENERAL_WEB_SEARCH, …); live/cached flags; enable/disable; trust weight; key requirements  
3. **`collect.ts`** — query-driven collectors; never silent fixture fallback on live failure; explicit UNAVAILABLE  
4. **`extract.ts` / `score.ts`** — label outputs HEURISTIC; never claim LIVE for computed scores  
5. **`recommend.ts` / card format** — print evidence ledger + DataKind legend; separate facts vs interpretation  
6. **`pipeline.ts`** — persist evidence IDs, unknowns, conflicts; richer vault notes  
7. **`tools.ts` + system prompt + skill** — prefer live for real research; surface LIVE RESEARCH UNAVAILABLE correctly  
8. **Downstream stubs** — etsy / opportunity / coding / command should eventually consume the engine instead of parallel fixtures (Stage 15+, not Stage 1)  
9. **Market Intelligence vault path** — either wire writes or stop promising dual folders without implementation  
10. **`audit:phase2` / smokes** — add provenance + live integrity checks without breaking fixture smoke

---

## 12. What needs to be added

Aligned to the Eyes build plan (Stages 1+), not implemented in Stage 0:

| Capability | Plan stage |
|------------|------------|
| Universal `ResearchEvidence` contract + tests | 1 |
| Capability-based source registry / router | 2 |
| Genuine live web-search adapter (multi-result, LIVE-labeled) | 3 |
| Page retrieval / content extraction layer | 4 |
| Richer credibility dimensions | 5 |
| Claim extraction linked to evidence | 6 |
| Multi-source synthesis (agree / disagree / unknowns) | 7 |
| Research query planner / task graph | 8 |
| Persistent richer ResearchRun object | 9 |
| Vault Research subfolders (Runs/Markets/…) with propose→approve | 10 |
| Freshness policy + stale warnings | 11 |
| Duplicate / conflict detection | 12 |
| Standard market-research output format | 13 |
| Remove fake precision labeling across opportunity scores | 14 |
| Wire `rick-opportunity` to live evidence | 15 |
| Market-specific adapters (YouTube, Etsy, Books, SaaS) | 16+ |
| Research command surface expansion | 22 |
| Observability logs (no secrets) | 25 |
| Serious verification suite (15 tests) | 20 |

Also needed operationally:

- Optional research API keys via server-side env only (Stage 26)  
- Keep LLM analysis separate from data retrieval (Stage 27)

---

## Cross-cutting inspection notes

### Consumers of research (current)

| Module | Uses `rick-research`? | Notes |
|--------|----------------------|-------|
| `rick-books` | Yes | `runBookMarket` → `runResearch` |
| `rick-video` | Yes | `runVideoResearch` → `runResearch` |
| `rick-etsy` | No | Own fixture `buildResearch` |
| `rick-opportunity` | No | Hardcoded scores (`demand: 7`, …) |
| `rick-coding` | No | Hardcoded market stub |
| `rick-command` | No | Seed fixture intel strings |
| `rick-learn` | No | — |
| `rick-models` / `rick-hybrid` | No | Hybrid may *route* “deep research” to cloud; does not fetch |
| `agent.ts` | Indirect | LLM tools only |
| `intent.ts` | No research router | STRAY for factory dumps / scrape-market phrases |

### Environment / secrets

- Research: **no API keys**  
- Live web: plain `fetch`  
- Present env examples elsewhere: `OLLAMA_API_KEY`, `OLLAMA_BASE_URL`, optional `RICK_VAULT_PATH`  
- Do not store future research keys in vault notes / client JS / logs

### Intent / STRAY

Factory dumps, forever-locks, invented metrics remain blocked. Eyes work must not auto-start Book/Video/Etsy factories from a research recommendation.

---

## Stage 0 pass criteria

| Required report item | Status |
|----------------------|--------|
| 1. Existing research architecture | Covered §1 |
| 2. Existing source adapters | Covered §2 |
| 3. Which sources are actually live | Covered §3 |
| 4. Which sources are fixtures | Covered §4 |
| 5. Which sources are heuristic | Covered §5 |
| 6. Current interfaces/types | Covered §6 |
| 7. Existing research tool names | Covered §7 |
| 8. Existing storage format | Covered §8 |
| 9. Existing tests | Covered §9 |
| 10. What can be reused | Covered §10 |
| 11. What needs modification | Covered §11 |
| 12. What needs to be added | Covered §12 |

**Stage 0: PASS (audit complete). No implementation started.**

---

## Stop

Per build plan checkpoint:

> Start with STAGE 0 … Return the complete audit … Create `RICK_EYES_STAGE_0_AUDIT.md` … Then STOP.  
> Michael will review the Stage 0 results before implementation begins.

**Next (only when Michael orders):** Stage 1 — Research Data Contract.
