# Rick Passive-Income Capability Re-Audit

**Date:** 2026-09-07  
**Baseline:** `RICK_PASSIVE_INCOME_CAPABILITY_AUDIT.md` (same day, pre–Eyes rebuild scores)  
**Scope:** Rick as implemented in `/workspace` TODAY  
**Method:** Code + test verification only. Plans, stubs, mocks, and uncredentialed adapters do **not** count as live capability.  
**Code changes:** None (audit-only).

**Verified since baseline:**
- Rick Eyes Stages 0–13 — smoke/audit PASS (re-checked in prior session; adapters present)
- Opportunity / Passive-Income Integration Stage 1 — `npm run smoke:eyes-opportunity` PASS
- Canonical autonomy enforcement — `npm run smoke:autonomy-enforcement` PASS; `audit:autonomy-enforcement` PASS
- `BRAVE_SEARCH_API_KEY`: **UNSET** in this environment (policy: deferred)

---

# PART 1 — EXECUTIVE VERDICT

Rick is **meaningfully stronger as a research-and-judgment cockpit** than at the original audit.

He is **still not** a passive-income business operator.

| Dimension | Verdict |
|-----------|---------|
| Find / brainstorm ideas | WORKS (fixture-heuristic Opportunity Engine) |
| Research with Eyes architecture | WORKS on fixtures; PAGE_FETCH live-capable; Brave search **not live here** |
| Validate with evidence honesty | MUCH STRONGER (Stage 13 + HEURISTIC labels + kill criteria) |
| Build assets / products | MOSTLY PLANNING_ONLY |
| Operate / publish / spend | BLOCKED or MOCK — gate prevents silent execution |
| Improve from real revenue | REQUIRES_MANUAL_INPUT (Learn loop) |

**autonomyGate:** RESOLVED / BLOCKING via `runAgent` → `executeRickTool` → `executeToolWithPolicy`.  
**Live market search:** architecture ready; **credentialed operation: NO**.

---

# PART 2 — ORIGINAL VS CURRENT HEADLINE SCORES

| Score type | Original | Current | Δ |
|------------|---------:|--------:|--:|
| **A. CURRENT REAL CAPABILITY** | **38** | **46** | **+8** |
| **B. ARCHITECTURAL POTENTIAL** | **78** | **86** | **+8** |
| **C. BUSINESS-READY CAPABILITY** | **12** | **18** | **+6** |

| Extra (new section) | Score |
|---------------------|------:|
| **ACTION SAFETY / AUTONOMY ENFORCEMENT** | **82 / 100** |

**Same scoring discipline as baseline:** current-real weights what Michael can use *today*; potential credits strong unfinished wiring; business-ready weights live data, execution, publish, analytics, scheduling, payments, safety.

---

# PART 3 — CATEGORY BEFORE/AFTER TABLE

| Category | Original | Current | Change | Reason |
|----------|---------:|--------:|-------:|--------|
| Natural-language understanding | 45 | 45 | 0 | Still LLM + regex STRAY/intent; no adaptive discovery engine |
| Planning | 72 | 78 | +6 | Stage 8 research plans (subquestions, budgets, capability honesty) on top of already-strong phase plans |
| Research | 35 | 54 | +19 | Eyes 1–13 engine; Brave adapter wired but **uncredentialed**; fixture+PAGE_FETCH usable |
| Trend analysis | 15 | 28 | +13 | Freshness/currentness/conflict modules exist; live trend pull still blocked without Brave |
| Opportunity discovery | 40 | 58 | +18 | Eyes bridge, Stage 13 gate, HEURISTIC vs RESEARCH_EVIDENCE, validation briefs; scan/score still fixture |
| Books | 55 | 56 | +1 | `book_market` can call `runResearch`; publishing still absent |
| Video | 42 | 42 | 0 | Plan/package pipeline unchanged; no render/upload API |
| Social media | 30 | 30 | 0 | Repurpose packages only; no posting/scheduling |
| Etsy | 38 | 44 | +6 | PACKAGE_ONLY language + capability honesty + gated mock publish; no OAuth/API |
| Software development | 35 | 35 | 0 | `code_loop` still fixture narrative (`ran: "fixture: …"`) |
| Automation | 10 | 10 | 0 | No scheduler / job runner / overnight loops |
| Analytics | 20 | 20 | 0 | No platform sales/revenue ingest |
| Feedback loops | 40 | 50 | +10 | ResearchRun persistence + historical reuse + validation/kill criteria; Learn still manual metrics |
| Multi-agent orchestration | 8 | 8 | 0 | Still single `runAgent` loop |
| Cloud/local architecture | 70 | 75 | +5 | Stage 9 per-deployment research store + Stage 10 Obsidian projection; `.hermes` not auto-synced |
| Autonomy | 25 | 44 | +19 | Gate enforced in executor; still L0 Advisor — safe ≠ autonomous operator |
| Verification | 65 | 88 | +23 | Stage 13 gate + Eyes audits + autonomy enforcement tests |
| Business strategy | 48 | 64 | +16 | Evidence-backed assessments, unknowns, conflicts, kill criteria when research linked |

---

# PART 4 — DETAILED CATEGORY REVIEW

## Natural-language understanding — **45** (was 45)

**What works:** Ollama tool-calling; `classifyIntent`; hard `isFactoryStray` before model; brainstorm acceptance reply.  
**What does not:** Adaptive multi-turn discovery for “I want to make money online”; structured budget preference intake.  
**Why unchanged:** Eyes/Opportunity/autonomy did not replace intent layer.

## Planning — **78** (was 72)

**What works:** Phase plans across books/video/etsy/coding/websites; Stage 8 `createResearchPlan` with subquestions, query budgets, unavailable-capability surfacing.  
**What does not:** Plans do not auto-execute to published products.  
**Why +6:** Stage 8 planning is real and tested (`smoke:eyes-stage8`).

## Research — **54** (was 35)

**What works (implemented / wired / tested):**
- Research planning, search routing, credibility, evidence quality, claims, synthesis
- Persistent ResearchRun (Stage 9), Obsidian projection (Stage 10)
- Freshness (Stage 11), conflict (Stage 12), verification gate (Stage 13)
- `GENERAL_WEB_SEARCH` → Brave adapter; `PAGE_FETCH` → HTTP fetch with SSRF guards
- Default `research_run` mode **fixture** works without keys
- Live mode **fails closed** without Brave key (no silent fixture-as-live)

**What does not:**
- **Brave live search is not operational here** (`BRAVE_SEARCH_API_KEY` unset)
- Marketplace-native adapters (Etsy/YouTube research APIs) absent
- Freshness/conflict not always auto-attached inside every `runResearch` path (modules exist; opportunity bridge force-attaches Stage 13)

**Why +19:** Enormous engine quality gain; **not** scored as fully live market research.

**Distinction (required):**

| Layer | Status |
|-------|--------|
| Research engine architecture | STRONG |
| Mocked Brave tests | Engineering readiness |
| Credentialed live Brave search | **NOT ACTIVE** |
| Fixture research | USABLE TODAY |

## Trend analysis — **28** (was 15)

**What works:** Freshness assessments, currentness validators, conflict temporal resolution, TREND purpose in planning.  
**What does not:** Pulling current trend corpora from the open web without Brave credentials.  
**Why +13:** Structural trend *handling* improved; operational trend *discovery* still limited.

## Opportunity discovery — **58** (was 40)

**What works:**
- `opp_start` → scan → collect → score → rank → challenge → experiment → dashboard → track
- `oppLinkResearch` + Stage 13 `mayEvidenceBackedRank`
- Score basis `HEURISTIC` | `RESEARCH_EVIDENCE` | `EXPERIMENT_DATA`
- Validation briefs with **required kill criteria**
- Capability honesty: Etsy/YouTube native unavailable
- Revenue goals stored as constraints, not forecasts
- Sort policy: research-ready beats high heuristic IDEA_ONLY

**What does not:**
- `buildScan` / `buildScore` still emit **hardcoded fixture candidates and numeric scores** (`workflow.ts`)
- 100→30→10→3 funnel not a live market funnel
- No auto-spend from recommendations (correctly gated)

**Why +18:** Honesty + verification integration, not live discovery magic.

## Books — **56** (was 55)

**What works:** Discover→market→outline→chapter workflow; vault propose.  
**What does not:** KDP upload, sales feedback, Eyes auto-wired into every book step (only market research can call `runResearch`).  
**Why +1:** Marginal Eyes touchpoint only.

## Video — **42** (was 42)

**What works:** Scene/script/package planning.  
**What does not:** Render, audio assembly, YouTube API; `youtube_upload` is PACKAGE_ONLY / mock.  
**Why unchanged:** Eyes did not add media production.

## Social media — **30** (was 30)

Repurpose packages only; no schedule/post/analytics APIs.

## Etsy — **44** (was 38)

**What works:** Full plan pipeline; publish package; explicit `STATUS: PACKAGE_ONLY`; autonomy blocks live `execute`/`live` without approval; mock only after approval.  
**What does not:** OAuth, listing create, native metrics, sales optimization loop.  
**Why +6:** Safety/honesty, not marketplace power.

## Software development — **35** (was 35)

`code_loop` records fixture “ran” strings — not filesystem/compiler/test execution. Deploy tools remain plans.

## Automation — **10** (was 10)

No cron, queue workers, overnight research, resume-unattended publish/spend. Autonomy enforcement is **safety**, not automation capacity.

## Analytics — **20** (was 20)

No automatic ingest of sales, revenue, conversion, views, CTR, retention, CAC, profit, or platform APIs.

## Feedback loops — **50** (was 40)

**What works:** Phase 14 Learn (manual metrics); ResearchRun history; historical reuse controls; validation/kill criteria.  
**What does not:** Automatic business-performance feedback from money platforms.  
**Why +10:** Research memory loops are real; revenue loops are not.

## Multi-agent orchestration — **8** (was 8)

Single agent, `MAX_TOOL_ROUNDS = 8` in `src/lib/agent.ts`. No Researcher/Builder/Analyst workers.

## Cloud/local architecture — **75** (was 70)

**What works:** Cloud/local Ollama modes; hybrid classifier; shared vault path policy; Stage 9 research store (configurable root); Stage 10 Obsidian projection.  
**What does not:** Automatic `.hermes/memory` Cloud↔Local sync daemon.  
**Why +5:** Research projection architecture clearer; sync still ops discipline.

## Autonomy — **44** (was 25)

**Safety side (strong):**
```text
runAgent → executeRickTool → executeToolWithPolicy → handler iff ALLOW/APPROVED
```
- Consequence registry; UNKNOWN fail-closed
- Param-hash single-use approvals
- Wrapper cannot bypass (`safe_wrapper` re-enters gate)
- Bypass flags ignored
- Default `currentLevel: 0`
- Live publish/spend/deploy → APPROVAL_REQUIRED even at high levels

**Execution side (still weak):** L0 Advisor; no unattended consequential ops; autonomy level not increased by this work.

**Why +19:** Soft gate → hard runtime enforcement. Not scored near 100 because broad autonomous *capability* remains low.

## Verification — **88** (was 65)

Now among Rick’s **strongest** capabilities:
- Eyes stage smoke/audits 1–13
- Stage 13 readiness ≠ completed; answer gate
- Conflict/freshness validators
- Opportunity integration honesty tests
- Autonomy enforcement smoke (handler-call counters, param escalation, secret redaction)

**Why +23:** Verification moved from “phase culture” to “research completeness + action policy” enforcement.

## Business strategy — **64** (was 48)

**What works when Eyes research is linked and READY:** dimension assessments, UNKNOWN unsupported dims, warnings, conflict-aware pricing language, validation experiments, kill criteria, no revenue guarantees in tool copy.  
**What does not:** Strategy still often sits on HEURISTIC fixtures without live evidence; Michael must supply experiment results.  
**Why +16:** Integration Stage 1 is real and tested — not docs-only.

---

# PART 5 — 10 REAL-WORLD REQUEST TESTS

| # | Request | Status | Why |
|---|---------|--------|-----|
| 1 | Find me a passive-income idea | **WORKS** / **FIXTURE_ONLY** | `opp_start`/`opp_scan` generates lane-tied candidates from fixtures |
| 2 | Research whether it is viable | **PARTIAL** | Fixture/`mixed` research works; credentialed live Brave **BLOCKED**; Stage 13 can mark NEEDS_MORE_RESEARCH |
| 3 | Compare competitors | **PARTIAL** / **FIXTURE_ONLY** | `research_compare` / opp rank; not live competitor scrape |
| 4 | Find a YouTube niche with strong potential | **PARTIAL** / **FIXTURE_ONLY** | Video discover + research fixtures; no YouTube Data API |
| 5 | Is an Etsy digital store worth starting? | **PARTIAL** | Etsy evaluation + capability honesty (“native unavailable”); no live Etsy stats |
| 6 | Find a micro-SaaS opportunity | **PLANNING_ONLY** | Opp lane + coding plans; no real scrape/build/run |
| 7 | Compare five opportunities and rank them | **WORKS** (heuristic) / **PARTIAL** | Rank works; research-ready sorting works when linked; numbers often HEURISTIC |
| 8 | Build a 30-day validation plan | **WORKS** | Validation brief + experiment tools; **no scheduled execution** |
| 9 | Analyze experiment results and tell me what to change | **REQUIRES_MANUAL_INPUT** | Learn loop needs Michael-supplied metrics |
| 10 | Find a new opportunity we haven’t considered | **PARTIAL** / **FIXTURE_ONLY** | Re-scan regenerates similar fixture shapes; cannot truly scan open web without Brave |

---

# PART 6 — CURRENT PASSIVE-INCOME WORKFLOW

Prompt: **“Find me a passive-income opportunity using AI.”**

### What Rick can do automatically (tools exist)

1. Accept ask (not STRAY if phrased as opportunity search)
2. `opp_start` → fixture candidates across etsy/video/books/apps
3. Score/rank with **HEURISTIC** labels
4. Optionally `research_run` (default **fixture**)
5. Link ResearchRun; Stage 13 may block evidence-backed rank if not READY
6. Emit validation brief + kill criteria
7. Refuse auto-spend / auto-publish (gate)

### Where fixture/mock appears

- Opportunity candidates, evidence stubs, numeric scores in `workflow.ts`
- Research default mode fixture
- Command Center intel seeds

### Where external access fails

- `research_run` mode=`live` without `BRAVE_SEARCH_API_KEY` → FAILED/UNAVAILABLE, no fixture fallback

### Where approval is required

- Consequential tools: live publish, spend, send, delete, deploy, UNKNOWN tools

### Where execution stops

- After plans/packages/validation briefs
- Before marketplace listing, upload, spend, deploy, overnight loops

---

# PART 7 — WHAT RICK CAN DO WITHOUT MICHAEL

- Structure conversation + tool calls (when Ollama available)
- Run fixture research / opportunity / books / video / etsy **planning** workflows
- Persist ResearchRuns and project JSON
- Propose vault notes
- Block many factory STRAY asks
- Block unapproved consequential tool handlers
- Label heuristic vs evidence-backed opportunity claims (when wired)

---

# PART 8 — WHAT STILL REQUIRES MICHAEL

- Provide Brave API key (when he chooses) for live web search
- Act as researcher for any live judgment beyond fixtures/PAGE_FETCH
- Create real creatives (covers, renders, mockups)
- Publish to Etsy / YouTube / KDP
- Spend / ads / payments
- Deploy production software
- Supply analytics / experiment results into Learn
- Operate Cloud↔Local vault/`.hermes` consistency
- Approve vault writes and consequential tool approvals
- Resume long pipelines past 8 tool rounds

---

# PART 9 — ORIGINAL CRITICAL GAP STATUS

| # | Gap | Status | Evidence |
|--:|-----|--------|----------|
| 1 | Live market data adapters | **PARTIALLY RESOLVED** | Brave + PAGE_FETCH implemented/wired; Brave **uncredentialed**; marketplace APIs absent |
| 2 | Platform publish adapters | **STILL OPEN** | PACKAGE_ONLY / mock only; no OAuth |
| 3 | Wire autonomyGate into runAgent | **RESOLVED** | `executeToolWithPolicy` in `executeRickTool`; smoke/audit PASS |
| 4 | Real analytics ingest | **NOT STARTED** | Capability awareness admits native metrics unavailable |
| 5 | Ban unsupported $ projections | **PARTIALLY RESOLVED** | Tool copy + HEURISTIC labels + kill criteria; LLM can still narrate $ |
| 6 | Asset generation | **NOT STARTED** | No image/video/audio gen APIs in pipelines |
| 7 | Scheduler / job runner | **NOT STARTED** | Explicitly deferred in CONTINUE / ACTIVE-PHASE |
| 8 | Browser automation | **NOT STARTED** | No Playwright/Puppeteer in `src/` |
| 9 | Budget-aware planning | **PARTIALLY RESOLVED** | Constraints (`budgetLimitUsd`, revenue goals as constraints) exist; not a full optimizer |
| 10 | Coding engine writes/runs code | **STILL OPEN** | `code_loop` fixture “ran” strings |
| 11 | Payments integration | **NOT STARTED** | Stripe planned text; no payments adapter |
| 12 | Longitudinal research compare | **PARTIALLY RESOLVED** | Stage 9 history + Stage 11 reuse/refresh; not full auto market-diff product |
| 13 | Multi-agent workers | **NOT STARTED** | Single agent |
| 14 | Notification bus | **NOT STARTED** | — |
| 15 | Adaptive NL discovery | **NOT STARTED** | Intent still regex |
| 16 | Cover/thumbnail pipelines | **NOT STARTED** | — |
| 17 | Deduped opportunity memory | **PARTIALLY RESOLVED** | Project store + research link history; scan still regenerates similar fixtures |
| 18 | Richer live source registry | **PARTIALLY RESOLVED** | Brave + page fetch + fixtures; marketplace sources still capability stubs |
| 19 | Command Center live feeds | **STILL OPEN** | Fixture-seeded intel (`seedCommandStore`) |
| 20 | Production observability | **NOT STARTED** | No prod observability stack |

---

# PART 10 — ORIGINAL RED FLAG STATUS

| Red flag | Status | Evidence |
|----------|--------|----------|
| Hardcoded opportunity scores | **PARTIAL** | Still hardcoded in `buildScore`; now labeled HEURISTIC / FIXTURE in outputs |
| Unsupported revenue language | **PARTIAL** | Tool/policy bans + goal-as-constraint; LLM free text can still speculate |
| Autonomy gate not enforced | **RESOLVED** | Canonical gated executor |
| API keys in browser localStorage | **OPEN** | `brain-cockpit.tsx` still persists `apiKey` to localStorage |
| Fixture mistaken as live | **PARTIAL** | Live fails closed; labels improved; chat UX still depends on model surfacing mode |
| Session memory injection | **OPEN** | `memoryContextBlock` still omits `session` scope |
| Stale command-center intel | **OPEN** | Fixture seeds without Eyes freshness stamps |
| Execution-like tool names | **PARTIAL** | PACKAGE_ONLY status language + gate; names still sound like execution |
| 8 tool-round cap | **OPEN** | `MAX_TOOL_ROUNDS = 8` unchanged |
| Cloud/Local state divergence | **OPEN** | No `.hermes` sync protocol |
| Duplicate fixture rows | **OPEN** | Command seed/smoke hygiene unchanged |
| Architecture appearing more capable than reality | **PARTIAL** | Eyes+gate reduce the lie; fixture scores + tool names still risk false confidence |

---

# PART 11 — ACTION SAFETY / SECURITY REVIEW

## ACTION SAFETY / AUTONOMY ENFORCEMENT — **82 / 100**

| Control | Grade |
|---------|-------|
| Canonical gating in executor | Strong |
| Approval + parameter binding + single-use | Strong |
| UNKNOWN fail-closed | Strong |
| Tool-to-tool / wrapper protection | Strong (trusted re-entry pattern) |
| Post-condition verification hook | Present (basic) |
| Audit decision records | Strong |
| Secret scrubbing in autonomy records | Strong |
| Model cannot skip gate | Strong |
| Host/network cybersecurity | **Not in scope of this score** |

**Deductions:** browser localStorage secrets; approval-store test isolation not cleared with decision log (flaky if leftover approvals); consequential handlers still *exist* as mocks (safe only because gated); vault `approved` still a separate handler-level path.

---

# PART 12 — CYBERSECURITY / NETWORK SECURITY STATUS

```text
Cybersecurity / firewall / network hardening:
NOT YET BUILT / TODO
```

Inspected (report only — **not modified**):

| Area | Status |
|------|--------|
| Firewalling / inbound hardening | NOT BUILT in Rick app |
| Outbound allowlists | Not app-enforced (Brave/PAGE_FETCH intended when keyed) |
| Open ports | Dev server pattern (e.g. 3847); no production hardening stage |
| Remote access / service exposure | No dedicated Rick access-control product |
| Local/private segmentation | NOT BUILT |
| Cloud/Local communication security | Model endpoints + shared vault ops; no hardened sync channel |
| API credential storage | Env preferred; **UI still localStorage** for Ollama key |
| Logging / intrusion monitoring | Minimal (`RickError`, progress log) — not IDS |
| Rate limiting | Not a product feature |
| Sandboxing / process isolation | No coding sandbox; no browser sandbox |

**Do not confuse** action-policy autonomy (stronger now) with host/network cybersecurity (still TODO).

---

# PART 13 — CURRENT BIGGEST BOTTLENECK

**Single bottleneck:**

> **Credentialed live market search is unavailable (`BRAVE_SEARCH_API_KEY` intentionally deferred), so Eyes cannot deliver current open-web evidence in this environment — Opportunity/validation remain fixture-heuristic at the point of market truth.**

Everything else (publish, schedule, analytics) still blocks *operation*, but the Eyes rebuild’s remaining unlock for *informed* passive-income decisions is live search credentials under a hardened outbound policy.

---

# PART 14 — TOP 10 NEXT PRIORITIES

**Do not implement here — ranking only.**

1. **Cybersecurity / network hardening stage** (firewall posture, outbound policy, secret storage, logging) — before expanding live egress and spend surfaces  
2. **Controlled Brave key activation** + live research acceptance tests (fail-closed already exists)  
3. **Move API keys out of browser localStorage** to server-only env  
4. **Auto-attach freshness + conflict into default `runResearch`** when missing (modules exist)  
5. **Harder $ / revenue output validators** on final chat answers (not only tool strings)  
6. **Analytics CSV/manual ingest → Learn** (before platform APIs)  
7. **Job scheduler** for recurring research + validation reminders (not auto-spend)  
8. **Coding sandbox that writes/runs tests** (`code_loop` reality gap)  
9. **Asset generation** (mockups/thumbnails) for Etsy/video CTR tests  
10. **Approval-gated platform draft APIs** (Etsy draft listing / YT draft) — only after 1–2 and Michael review  

---

# PART 15 — NEW HEADLINE SCORES

## A. CURRENT REAL CAPABILITY — **46 / 100**

Michael can today: plan, fixture-research, Eyes-structured research (non-Brave), honesty-labeled opportunity ranking, validation briefs, vault propose, and **cannot silently publish/spend**.

He cannot today: trust live market numbers from Rick, auto-publish, auto-earn, or run unattended business loops.

## B. ARCHITECTURAL POTENTIAL — **86 / 100**

Eyes 0–13 + Opportunity bridge + enforced autonomy make the skeleton much closer to an AI business *advisor/operator platform* — adapters and schedulers can plug in without discarding core.

## C. BUSINESS-READY CAPABILITY — **18 / 100**

Safer advisor than before (+gate, +labels, +verification).  
Still **not** trustworthy for autonomous real-money operations. Live data, publish, analytics, schedule, payments remain absent or mock.

## ACTION SAFETY / AUTONOMY ENFORCEMENT — **82 / 100**

Runtime policy is real. Host cybersecurity is not.

---

# PART 16 — FINAL VERDICT

```text
CURRENT REAL CAPABILITY:              46 / 100
ARCHITECTURAL POTENTIAL:              86 / 100
BUSINESS-READY CAPABILITY:            18 / 100
ACTION SAFETY / AUTONOMY ENFORCEMENT: 82 / 100
```

### Original → Current

```text
CURRENT REAL CAPABILITY:   38 → 46  (+8)
ARCHITECTURAL POTENTIAL:   78 → 86  (+8)
BUSINESS-READY CAPABILITY: 12 → 18  (+6)
```

### Clear answers

| Question | Answer |
|----------|--------|
| Has Rick become meaningfully more capable? | **YES** |
| Has Rick become business-ready? | **PARTIALLY** (safer planning/research advisor; not money operator) |
| Can Rick safely run passive-income businesses unattended today? | **NO** |

### Why YES on capability

Evidence: Eyes Stages 1–13; Opportunity Integration Stage 1 (`smoke:eyes-opportunity`); autonomy enforcement (`executeToolWithPolicy`); HEURISTIC labeling; Stage 13 blocking evidence-rank without readiness.

### Why PARTIALLY / NO on business-ready & unattended

Evidence: Brave unset; hardcoded opp fixtures remain; no scheduler; no platform publish APIs; no analytics ingest; `code_loop` fixture; L0 Advisor; mocks only after approval.

### Biggest architectural risk (unchanged in kind, reduced in severity)

**Confusing a stronger research/safety architecture with a live business operator.** Fixture scores and execution-like tool names still exist — mitigated by labels + gate, not eliminated.

### Before real money is at risk (updated)

1. Keep consequential paths approval-gated (done)  
2. Activate live data only under network/secret hardening  
3. Never treat HEURISTIC fixture LTS as market validation  
4. Require Michael execution for money actions until Business-Ready ≫ 18  
5. Build analytics feedback before raising autonomy levels  

---

## Score-change explanations (>10 points)

| Category | Δ | Cause |
|----------|--:|-------|
| Research | +19 | Eyes 0–13 engine + Brave/PAGE_FETCH architecture (live Brave not active) |
| Trend analysis | +13 | Freshness/currentness/conflict modules |
| Opportunity discovery | +18 | Research bridge, Stage 13 rank gate, validation/kill criteria, honesty labels |
| Feedback loops | +10 | ResearchRun persistence + reuse + validation loops (not revenue APIs) |
| Autonomy | +19 | Canonical `executeToolWithPolicy` enforcement |
| Verification | +23 | Stage 13 + Eyes audits + autonomy enforcement tests |
| Business strategy | +16 | Evidence-backed assessments with unknowns/conflicts/kill criteria |

---

## Evidence index (primary)

- Agent: `src/lib/agent.ts` (`MAX_TOOL_ROUNDS = 8`)
- Gate: `src/lib/rick-autonomy/enforcement.ts`, `consequence.ts`, `action-approvals.ts`
- Tools: `src/lib/rick-core/tools.ts` (`executeRickTool` → `executeToolWithPolicy`)
- Brave: `src/lib/rick-research/adapters/brave-search.ts` (`BRAVE_SEARCH_API_KEY`)
- Eyes verification: `src/lib/rick-research/verification/`
- Opportunity bridge: `src/lib/rick-research/research-opportunity-bridge.ts`
- Fixture scores: `src/lib/rick-opportunity/workflow.ts` `buildScore`
- Reports: `RICK_AUTONOMY_ENFORCEMENT_REPORT.md`, `RICK_EYES_OPPORTUNITY_INTEGRATION_REPORT.md`
- Baseline: `RICK_PASSIVE_INCOME_CAPABILITY_AUDIT.md`

---

*End of re-audit. AUDIT ONLY — no code, keys, providers, schedulers, or security hardening changes were made.*
