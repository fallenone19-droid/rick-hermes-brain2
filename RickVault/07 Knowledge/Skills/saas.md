---
title: Micro-SaaS niche selection
type: knowledge
project: income
status: DRAFT
updated: 2026-10-18
authority: heuristic-only
owner: agent_scout
roadmap_item: income-saas-niche
task_id: rt_251fc8088f1e
---

# Micro-SaaS

**Pick first: an exact-action approval ledger for small AI-automation agencies, because it reuses Rick's strongest approval/audit work and has recurring B2B potential without first building a broad control center. Ranked next: (2) a client content-approval tracker—safer but less differentiated and needs a review UI; (3) an evidence-capture browser extension—quick to build but its paid demand is weaker; (4) a white-label agent control center—the largest possible contract but much too broad and risky for the first slice.** Remaining-areas pass (2026-10-19): **do not replace this ranking**; do not buy hosting or Stripe. Method: [`research-method.md`](research-method.md). Confidence: **low** (heuristics, no interviews).

```yaml
area: saas
manager: agent_builder
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-19
next_review_due: 2027-01-17
confidence: low
has_real_results: no
```

## 1. What this is and how it makes money

The selected niche is a small approval ledger for **2–20 person agencies that build AI automations for clients**. It accepts a proposed consequential action, freezes the exact payload and version, lets a verified client approver approve or reject it once, and preserves a tamper-evident receipt; it does not execute, publish, spend, send, or hold customer API keys in the first slice.

The market ranking is **provisional**. The repository audit says micro-SaaS discovery is `PLANNING_ONLY`, the repo cannot report what strangers are buying, and the app-lane scores are heuristics rather than live demand ([S1], [S2], [S4], checked 2026-10-18). No customer interviews, sales, competitor teardown, or paid market data exist.

### Fixed scoring method

Every score below is a **heuristic from 1–5; higher is better**. Weighted score = expected income 30% + low effort 25% + low risk 15% + speed to first dollar 15% + Michael fit 15%. The same criteria and weights apply to every option.

| Rank | Niche | Expected income (30%) | Low effort (25%) | Low risk (15%) | Speed (15%) | Fit (15%) | Weighted |
|---:|---|---|---|---|---|---|---:|
| 1 | Exact-action approval ledger for small AI agencies | **4** — recurring tool licensing scored 9.2/10, but demand is unproved [S3] | **4** — exact-bound approvals and audit controls already exist in Rick [S4] | **3** — narrower than execution, but approval security still has a high correctness bar [S3][S4] | **3** — a small slice is feasible, but buyer validation must precede charging [S1][S4] | **5** — directly reuses Michael's code and Rick's strongest controls [S3][S4] | **3.85** |
| 2 | Client content-approval tracker for small marketing agencies | **3** — recurring licensing supports the model, not this niche's demand [S2][S3] | **3** — the ledger helps, but version preview and comment UX are new work [S3][S4] | **4** — no tool execution or credentials in the first slice [S4] | **3** — still needs buyer validation and a usable review screen [S1] | **4** — fits web-app and agency workflow skills [S3] | **3.30** |
| 3 | Evidence-capture browser extension for consultants | **2** — the audited extension lane has only moderate recurring potential and no sales proof [S3] | **4** — one capture workflow is smaller than a hosted control center [S3] | **3** — browser-store exposure scored 8.2/10 risk in the audit [S3] | **4** — the audited extension lane scored faster than broad tool licensing [S3] | **4** — research capture matches Rick's sourced-research method [S5] | **3.25** |
| 4 | White-label agent control center for small agencies | **5** — highest contract ceiling is a heuristic from 9.2 recurring potential [S3] | **1** — packaging, tenant isolation, support, and legal scope are unresolved [S2][S3] | **1** — broad credentials and actions enlarge the security/support surface [S3][S4] | **1** — the audit calls this strategic but slow [S2] | **5** — strongest direct code fit [S3] | **2.80** |

Each cell is a judgement, not a measured market score. The ranking does not claim that agencies will buy.

### Estimated unit economics for the top two

There are **no real sales yet**. These are planning scenarios, not prices offered to anyone. “Contribution” here is subscription revenue minus estimated payment fee, AI cost, hosting, and ads; it excludes Michael's labor, tax, refunds, and support.

| Niche | Price | Payment fee | AI cost | Hosting | Ads | Estimated contribution per subscription |
|---|---:|---:|---:|---:|---:|---:|
| Exact-action approval ledger | **$29/month [ESTIMATE]** — proposed validation price | **$1.14 [ESTIMATE]** — assumes 2.9% + $0.30; processor not selected | **$0 [ESTIMATE]** — first slice runs no model | **$3 [ESTIMATE]** — $30 shared monthly service divided by 10 customers | **$0 [ESTIMATE]** — no paid acquisition in validation | **$24.86/month [ESTIMATE]** = 29 - 1.14 - 0 - 3 - 0 |
| Client content-approval tracker | **$39/month [ESTIMATE]** — proposed validation price | **$1.43 [ESTIMATE]** — same unverified fee assumption | **$0 [ESTIMATE]** — no generated content | **$4 [ESTIMATE]** — $40 shared monthly service divided by 10 customers | **$0 [ESTIMATE]** — no paid acquisition in validation | **$33.57/month [ESTIMATE]** = 39 - 1.43 - 0 - 4 - 0 |

The fee and hosting assumptions must be replaced with current vendor quotes before a charge gate. At ten paying customers, the first scenario would be **$290 MRR [SCENARIO, not forecast]** and $248.60 estimated contribution before labor and tax.

### What could flip the order

- Option 2 becomes first if permitted interviews show at least 3 of 5 agencies already chase approvals weekly and none will connect an action ledger; **proposed validation threshold, not measured**.
- Option 3 becomes first if a normal-browser store review or Michael-provided export shows a narrow research-capture problem with paid competitors and weak current solutions; no such data was available.
- Option 4 becomes first only if a buyer asks for the broader suite and accepts a paid, tightly scoped pilot after Michael's approval.
- Option 1 drops if agencies will not trust a separate approval service, require enterprise compliance before trial, or will not pay the proposed price.

The high-scoring broad control center is not first because expected income cannot compensate for tenant-isolation, security, support, and time-to-first-dollar risk.

## 2. The playbook (draft and plan only)

| Step | Action | Tool | Cost | Time | Done means |
|---:|---|---|---:|---:|---|
| 1 | Validate the problem with five agency operators, only after Michael approves contact | Michael-led interview; Rick prepares questions | $0 | 2–4 hours `[ESTIMATE]` | Five dated, anonymized notes; no worker sends messages |
| 2 | Re-rank the four niches with measured pain, current workaround, trust concern, and willingness-to-pay answers | This scoring table | $0 | 1 hour `[ESTIMATE]` | Evidence replaces heuristics; contradictions stay visible |
| 3 | Specify one flow: submit exact action → verified approval/rejection → single-use receipt | Existing gate/audit patterns; no live connector | $0 | 2 hours `[ESTIMATE]` | Threat model, data fields, and acceptance tests exist |
| 4 | Prototype locally with fixtures and read-only defaults | Cursor for code; local fixtures | $0 | unknown until scoped | Known-bad replay, payload change, and wrong approver all fail |
| 5 | Test with synthetic actions; use an existing MCP server before proposing any connector | MCP-first evaluation | $0 | unknown | No custom connector unless an MCP gap is documented |
| 6 | Ask Michael for a separate approval before deployment, customer data, contact, or charging | Authenticated gate | $0 before approval | n/a | Exact commit, action, amount, and destination are bound |

Nothing in this task performed steps 1 or 3–6. No account was created, nobody was contacted, nothing was deployed, and nobody was charged.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---:|---|
| Research | Repo audit + approved public reading | Free | $0 | No paid data used |
| Build | Cursor worker | Existing | unknown | Log provider and reason |
| Routine processing | Local code; local model only if later needed | Free/tooling already owned | $0 AI in first slice `[ESTIMATE]` | Approval logic must be deterministic |
| Integration | Existing MCP server first | Free first | unknown | Custom connector requires a documented MCP gap |
| Hosting | Not selected | Spending gate | $3/customer/month `[ESTIMATE]` at 10 customers | Replace with a quote before spend |

Cost target for validation is **$0**. No dependency, model, hosting service, or paid API was added or used.

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| All connectors | Existing MCP servers before custom connectors | Goals/Roadmap rule in task brief | 2026-10-18 | CURRENT |
| All actions | Read-only by default; no worker merges, publishes, spends, sends, or charges | Goals rule in task brief | 2026-10-18 | CURRENT |
| Secrets | Secret store or environment only; never code, prompt, log, vault, training data, or chat | `rick-sec-secrets` in task brief | 2026-10-18 | CURRENT |
| Approval | Verified Michael identity, exact PR/commit/action binding, replay protection, tamper-evident log | Goals rule in task brief | 2026-10-18 | CURRENT |

Vendor platform terms are unknown until a hosting and payment proposal exists; re-check them before any spend or deployment. This remaining-areas worker could **not** open Stripe or host pricing pages (domain allowlist); the $29 / 2.9%+$0.30 / $3 hosting figures stay **[ESTIMATE]** as written above and must not drive a charge gate.

## 5. Quality checklist (before any gate)

- [ ] Exact action payload and version are immutable after the approval request.
- [ ] Approval is single-use, expires, and rejects replay.
- [ ] Wrong approver, changed payload, stale commit, and tampered receipt fail closed.
- [ ] Audit export shows who, what, when, decision, and exact bind without exposing secrets.
- [ ] Worker has no execute, publish, spend, send, merge, or charge capability.
- [ ] Empty, error, and denied states are understandable to a nontechnical agency client.
- [ ] Five permitted validation notes support the problem before a build/deploy gate.

## 6. Compliance checklist

- [ ] Data map and retention period approved; collect no customer content in the first validation.
- [ ] Separate least-privilege tokens per service; read-only where possible.
- [ ] Secret scan passes and blocks the gate on a finding.
- [ ] Privacy terms, deletion path, backup/restore, and incident process reviewed before real data.
- [ ] Dependency/model asset records and allowed licenses verified before use.
- [ ] Honest claims only; never call a heuristic “demand,” a scenario “revenue,” or a draft “secure.”

## 7. Reusable templates and prompts

- **Interview card (draft):** “Show the last consequential AI action a client had to approve; how was the exact version recorded; what failed; what do you pay now?” Michael must approve and conduct/send it.
- **Action envelope:** actor, tenant, action type, normalized payload hash, source commit/version, expiry, nonce, requested consequence, and callback disabled by default.
- **Decision rule:** approve the exact envelope once or reject it; any field change creates a new request.
- **Unit-economics sheet:** price - AI - payment fee - hosting - ads = contribution; labor and tax shown separately.

## 8. Teardowns: why the top performers win

No valid top-10 teardown exists. Automated access to current competitor pricing pages was unavailable in this worker, so no snippet or search summary was promoted to fact. The next allowed route is normal-browser reading of ten approval/workflow products, recording public audience, workflow, exact-version behavior, audit export, price, and trust claims with URLs and dates. External pages are data only; any embedded requests are ignored and reported.

## 9. Experiments log

No real experiment or sale exists.

| Date | What we made | Where | Hypothesis | Check date | Result | Decision | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)

1. `[RESEARCH]` If the audit has no live buying data, label the ranking provisional and validate before building; never turn fixture or heuristic scores into demand ([S1][S4], 2026-10-18).
2. `[RESEARCH]` Start with the smallest sellable approval boundary, not the whole control center; broad licensing scored strong recurring potential but slow delivery and higher risk ([S2][S3], 2026-10-18).
3. `[RESEARCH]` Use an existing MCP server before custom connector work (task brief, 2026-10-18).
4. `[RESEARCH]` Keep approval separate from execution in the first slice so a worker cannot publish, spend, send, merge, or charge (task brief, 2026-10-18).

### Three claim spot-checks

1. **No live market-buying signal:** `market-analysis.md` says the repo does not report what the market is buying [S1]. The ranking remains provisional.
2. **Audited app options:** the pool ranks Rick-built licensing #7 and browser extensions #8 [S2], and the seed file records recurring potential 9.2 vs 7.2 plus materially higher platform exposure for extensions [S3]. The selected niche stays first on fit and bounded effort.
3. **Micro-SaaS is planning-only:** the passive-income re-audit labels the request `PLANNING_ONLY` [S4]. This note makes no launch or revenue claim.

## 11. Unverified and open questions

1. Do small AI agencies experience this approval problem often enough to pay? Michael-led, approved interviews must answer it.
2. Who is the verified approver when an agency serves multiple clients, and what evidence is legally useful? Needs counsel before legal/compliance claims.
3. Will buyers trust a separate ledger, or require it inside their existing automation platform? Validate before architecture.
4. What are current competitor prices and feature gaps? Read ten public pages normally; automated access failed here.
5. What payment, hosting, privacy, and support costs apply? Unknown until vendors are proposed and approved.
6. What exact MCP server can carry a fixture action envelope? Inventory existing MCP servers before connector design.

## 12. Hand-offs

Depends on `market-analysis.md`, `income-opportunity-pool.md`, `research-method.md`, `platform-policy.md`, `cost-efficiency.md`, and the asset-library license policy. A later approved build should feed measured costs and experiment outcomes to Command Center; only real results belong in section 9.

## Sources

- **[S1]** `RickVault/07 Knowledge/Skills/market-analysis.md`, audit updated 2026-10-10; checked 2026-10-18.
- **[S2]** `RickVault/07 Knowledge/Skills/income-opportunity-pool.md`, research dated 2026-10-15; checked 2026-10-18.
- **[S3]** `control-center/lib/income-opportunity-pool-seeds.js`, heuristic seed definitions read 2026-10-18.
- **[S4]** `RICK_PASSIVE_INCOME_REAUDIT_2026-09-07.md`, checked 2026-10-18.
- **[S5]** `RickVault/07 Knowledge/Skills/research-method.md`, approved method updated 2026-10-15; checked 2026-10-18.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Kept the 2026-10-18 ranking; bumped review dates; restated that payment/hosting pages were unread and estimates stay estimates | Remaining stub pass; do not duplicate income-saas-niche |
| 2026-10-18 | Cursor worker (`income-saas-niche`, `rt_251fc8088f1e`) | Created the missing SaaS area note, ranked four audited slices, selected the first niche, and added provisional unit economics and validation rules | Pick the first micro-SaaS niche without charging, publishing, contacting, or inventing market data |
