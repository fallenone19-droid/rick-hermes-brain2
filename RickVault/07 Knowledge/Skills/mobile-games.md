---
title: Mobile games (local slice; store accounts gated)
type: knowledge
status: DRAFT
written_by: Cursor worker (skills-remaining-areas)
roadmap_item: michael-skills-remaining-areas-429dea
task_id: rt_86e806e78208
---

# Mobile games

**Decision:** build a **local Flappy-style slice** for tests only. **Do not** pay Apple or Google, **do not** publish, **do not** ship ads or IAP live. Paid $1–2 versus free+ads+IAP is a **later** experiment (`income-apps-games-store-expert`). This note is cheaper than a full utility app because one mechanic is enough to learn store math. Confidence: **low** for current store fees (official Apple/Google help **not on this worker's allowlist**). Method: [`research-method.md`](research-method.md).

```yaml
area: mobile-games
manager: agent_forge
owner_model: glm-5.3
status: DRAFT
last_verified: 2026-10-19
next_review_due: 2027-01-17
confidence: low
has_real_results: no
```

## 1. What this is and how it makes money

**What we make:** a small original game (one mechanic, kids-safe unless Michael says otherwise). **Who pays:** a player, via a paid download, IAP, or (later) ads — none of those are live.

**Profit per $0.99 IAP (planning only):**

| Piece | Amount | Source / date | Label |
|---|---|---|---|
| Player price (US tier 1) | $0.99 | Apple “App Store Pricing Matrix” PDF header **10/29/12**, retrieved 2026-10-19 (`d1y64ffhdtvco7.cloudfront.net/support/Pricing_matrix.pdf`) | FACT on that PDF; **[STALE]** (2012) |
| Developer proceeds on that PDF | $0.70 | Same matrix, US tier 1 | FACT on that PDF; **[STALE]** |
| Implied commission | 29¢ / $0.99 ≈ 29.3% | Arithmetic on the two cells | `[ESTIMATE]` from stale PDF |
| Third-party platform fee (publisher view) | 30% | Playtika 10-Q for the period ended **2024-06-30**, retrieved 2026-10-19 (`d1f19qmytqk9eo.cloudfront.net/edgar0105/2024/08/07/1828016/000182801624000029/document/playtika-20240630.htm`): “30% platform fee for third party platforms” vs “3-4%” DTC | FACT in that filing; **[STALE]** vs 90-day fee rule; **[SINGLE SOURCE]** |
| AI / art cost | $0 `[ESTIMATE]` | Code-generated + allowed local assets | Replace with ledger |
| Apple/Google **account** fee | **UNSOURCED this run** | developer.apple.com and support.google.com **rejected**. Task/Goals text says $99/year and $25 one-time as **spending gates** — treat as **planning placeholders**, not verified | Do not rank on them |
| **Contribution per sale** | **$0.70 minus $0 art `[ESTIMATE]` if the 2012 proceeds still held** | Would be replaced by the live proceeds column the day an account exists | **confidence LOW** |

Apple's FY2024 10-K (retrieved 2026-10-19) says Apple “retains a commission” on App Store sales but **does not state 15% or 30%** in the passage we read (`d1f19qmytqk9eo.cloudfront.net/edgar0105/2024/11/01/320193/000032019324000123/document/aapl-20240928.htm`). Do not claim Small Business Program 15% until that page is opened.

**Kill rules (proposed):**
- Kill store submit if COPPA/kids privacy forms are not filled (official COPPA page unread; treat kids as **high risk**, default **no kids category** until counsel).
- Kill paid UA before 50 organic installs with a real retention number (50 is a proposed sample size so ads are not the first teacher; not a measured optimum).
- Kill GPL game engines in a sold binary (license rule). Prefer MIT/Apache/BSD engines.

## 2. The playbook (step by step)

1. **One mechanic** (tap to flap, one obstacle type). Cursor for code. Cost $0. Done = playable on simulator/desktop.
2. **Tests that can fail:** crash on start, score does not increment, pause broken. Done = CI or local test FAIL on a known-bad stub.
3. **Store listing draft** (markdown): title, subtitle, privacy nutrition labels from `platform-policy.md` Apple/Google rows. Not submitted.
4. **IAP vs paid vs ads:** write one page comparing the stale $0.70 proceeds to “unknown ad RPM.” Do not pick ads until an ad-network ToS is read (unread here).
5. **Accounts:** Michael Approve + spend gate. Rick does not enroll.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Build | Cursor + MIT/Apache engine | Existing | $0 | Record engine in asset library |
| Art | Code/SVG | Free | $0 | |
| Store fee | Apple / Google | Paid | Gate | Unverified amounts this run |
| Ads SDK | none | — | — | Unknown license/privacy |

Cost target until submit: **$0**.

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| Apple App Store | Accurate privacy nutrition labels; misleading data claims risk rejection | `platform-policy.md` → https://developer.apple.com/app-store/review/guidelines/ (person re-read 2026-10-16; **this worker could not open the page**) | 2026-10-19 | CURRENT in catalog; `[SINGLE SOURCE]` |
| Google Play | Data safety form must match SDKs | `platform-policy.md` → https://support.google.com/googleplay/android-developer/answer/10787469 (2026-10-16) | 2026-10-19 | CURRENT in catalog; page “changes on every load” |
| Kids | Default off until COPPA/store kids rules re-read | FTC COPPA **unread** this run | 2026-10-19 | unknown |
| License | No GPL in sold app; no capped model weights | Goals license rule | 2026-10-19 | CURRENT policy |

## 5. Quality checklist (before any gate)

- [ ] Fun for 60 seconds without ads
- [ ] Original (no clone of a trademarked character or identical hit title)
- [ ] Privacy labels match actual data
- [ ] Known-bad build fails tests
- [ ] No loot-box language for kids

## 6. Compliance checklist

- [ ] Store privacy forms
- [ ] Asset-library record for engine and fonts
- [ ] Secret-scan
- [ ] IAP restore-purchases behavior if IAP exists
- [ ] Honest screenshots (real gameplay)

## 7. Reusable templates and prompts

- **Slice spec:** input, fail state, score, restart, no network.
- **Listing:** short title, what the player does in one line, age rating inputs.

## 8. Teardowns: why the top performers win

No top-10 App Store/Play listing teardown (store pages unread). Next allowed route: Michael screenshots of 10 games in the same mechanic (price, IAP ladder, icon, first screenshot, age rating, review complaints). Pattern only, no cloned art.

Playtika 10-Q (2024-06-30, retrieved 2026-10-19) is **third-party evidence** that large publishers still treat Apple/Google-class stores as ~**30%** take versus ~**3–4%** on their own checkout. Use it as a **fee caution**, not as our forecast.

## 9. Experiments log

| Date | What we made | Where | Hypothesis | Check date | Result (views, clicks, sales, payout) | Decision (scale, improve, kill) | Lesson |
|---|---|---|---|---|---|---|---|

## 10. What we have learned (rules)

1. `[RESEARCH]` If the official fee page cannot be read, do not rank on $99 / $25 / 15% (this run, 2026-10-19).
2. `[RESEARCH]` A 2012 pricing matrix still shows $0.99 → $0.70; treat as **[STALE]** until a current matrix is opened (PDF retrieved 2026-10-19).
3. `[RESEARCH]` Do not ship a GPL engine inside a product we sell (license rule).

## 11. Unverified and open questions

1. Current Apple Developer Program price and Small Business Program rate — Michael opens developer.apple.com.
2. Current Google Play registration fee and service-fee tiers — support.google.com.
3. Unity vs Godot vs web-wrapper license for a sold game.
4. Kids category: worth it vs too much COPPA surface.

## 12. Hand-offs

Depends on `research-method.md`, `platform-policy.md`, `asset-library.md`, `income-sales-distribution-expert.md`, `stock-research.md` (Playtika fee). Sibling: `mobile-apps.md`. Later item `income-apps-games-store-expert`. Command Center: no store adapter.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Created playbook; stale fee math; no publish | Remaining stub list |
