# OpenAI Supervisor Handoff — control_center_last_probed_status_age

**Task:** `control_center_last_probed_status_age` (composite complete-set repair)  
**Result:** `PASS`  
**Generated:** `2026-09-24T23:00:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**PR:** **365** (DO NOT MERGE)  
**Previous reviewed identity:** `REVIEWED_HEAD=e7586ec0d1f007148739040c8cbbe3b8e06dc814` / `REVIEWED_DIFF_HASH=e6797ddb69597fc29440d390f3908006070819cd727f9ee28d7767348a883aa9`

This file is the complete Cursor → OpenAI Supervisor continuation packet. Do not rely on Cursor chat history.

---

## 1. Task / bounded scope

**Name:** Add trustworthy **Last probed** timestamp/age to existing Control Center status cards backed by Stage 1 diagnostic observations — with **complete-set composite freshness** for multi-tool cards.

**Defect repaired (OpenAI REQUEST_CHANGES on PR #365):** Composite “Last probed” previously used the **newest/max** timestamp among tools that support the card, which overstated freshness. Example: git.head/origin_main at 1 min + git.status at 30 min incorrectly claimed “1 min ago”. Trustworthy composite freshness is limited by the **least-recent required constituent** (“30 min ago”). Missing / malformed / impossible-future constituents fail closed → `unavailable`.

**In scope:**
- Shared age/timestamp formatter
- Shared trusted observation metadata path (diagnostic audit)
- Shared **complete-set composite observation** aggregation (`completeSetCompositeObservation`)
- Reusable card rendering via `buildSyncRepairView` / `statusCardProbeMetaHtml`
- Home System Sync + `/system/sync` surfaces
- Focused + regression tests
- Dedicated PR (DO NOT MERGE)

**Out of scope / NOT implemented:**
- Roadmap item #3 and later
- Broad Control Center redesign / unrelated styling
- New automatic probe mechanism
- Polling / timers to keep age moving
- Stage 2A / writes / repairs / shell / authority expansion
- Weakening PR #364 once-per-session / cooldown protections

---

## 2. Starting point

| Field | Value |
|---|---|
| Repository | rick-hermes-brain2 |
| Starting branch | `main` |
| BASE_COMMIT (verified `origin/main`) | `0344b1271f1d58beef8e7da3ed6ca01fd5fb8a06` |
| Work branch | `cursor/last-probed-status-age-12f1` |
| PR #364 | Merged; real-machine acceptance PASS (session-open Stage 1 probes) |
| PREVIOUS_REVIEWED_HEAD | `e7586ec0d1f007148739040c8cbbe3b8e06dc814` |

---

## 3. Architecture / root cause

**Root cause (original):** Sync status cards stamped **"Last checked" / "Checked" with `new Date().toISOString()` at page render** — render time, not probe time.

**Root cause (composite defect):** Multi-tool cards took the **max** trusted timestamp across tools → overstated freshness when constituents were staggered.

**Stage 1 probes already produce trusted clocks:** each `appendDiagnosticAudit` writes `timestamp` + `ldiag_*` `requestId` + `toolName` to `local-diagnostics-audit.jsonl`.

### Exact trust model for `Last probed`

> The most recent time Rick actually obtained the trusted Stage 1 observation represented by that card — from genuine diagnostic audit evidence. For composite cards, that means the complete required set is present and freshness is limited by the oldest latest-per-tool observation.

| Source | Allowed? |
|---|---|
| Audit entry `timestamp` for matching `toolName` with `ldiag_*` requestId | **YES** |
| Page render / browser load / app startup / system clock alone | **NO** |
| Cached UI without evidence | **NO** |
| Ordinary LLM output | **NO** |
| Manifest `syncedAt` (sync-tool write time) | **NO** (different event) |

**Fail-closed:** missing / null / malformed / future-beyond-skew → `Last probed: unavailable` (never a fabricated fresh age).

### COMPOSITE_AGGREGATION_RULE (class-level)

For a required tool set:

1. Find the **latest trusted observation for EACH required tool independently**.
2. **Require every tool** in the set to have a valid trusted observation.
3. If any required tool is missing, malformed, impossible-future, or otherwise not trusted → composite observation = **unavailable** (`null`).
4. If all present → composite timestamp = **MINIMUM / OLDEST** timestamp among those latest-per-tool observations.
5. Preserve the limiting observation’s `requestId` / `toolName` as metadata.

**Never** use the newest/max observation across the tool set.

### Component → tools

| Card | Required tools | Aggregation |
|---|---|---|
| Canonical Repo | `git.head`, `git.origin_main`, `git.status` | complete-set → oldest of latest-per-tool |
| Windows Runtime / Hermes / Control Center / Discord Rick | `runtime.manifests` | single-tool latest trusted |
| System Sync section | `git.head`, `git.origin_main`, `git.status`, `runtime.manifests` | complete-set → oldest of latest-per-tool |

Age may be formatted relative to `now` at SSR from the evidence timestamp; the underlying probe time remains evidence-derived. No polling.

---

## 4. Exact implementation

| Piece | Path |
|---|---|
| Formatter | `control-center/lib/observation-age.js` — `parseTrustedProbeTimestamp`, `formatRelativeProbeAge`, `lastProbedLabel`, `attachLastProbedMeta` |
| Audit lookup | `latestDiagnosticObservation` (single-tool), `completeSetCompositeObservation` (multi-tool), `latestObservationForSyncComponent`, `SYNC_COMPONENT_PROBE_TOOLS`, `SYNC_SECTION_PROBE_TOOLS` in `audit-log.js` |
| Card seam | `buildSyncRepairView(opts)` + `statusCardProbeMetaHtml` in `sync-components.js` |
| Surfaces | `modern-home.js` System Sync; `stage-a-pages.js` `systemSyncPageHtml` |

Replaced misleading **Last checked: &lt;render ISO&gt;** with **Last probed: &lt;age\|unavailable&gt;**; exact ISO available as `title` / `data-last-probed-at` when present. Check Again remains a page refresh cache-bust only.

---

## 5. Every changed file

1. `control-center/lib/observation-age.js` (**new**)
2. `control-center/lib/local-diagnostics/audit-log.js` (complete-set composite)
3. `control-center/lib/local-diagnostics/index.js`
4. `control-center/lib/sync-components.js`
5. `control-center/lib/modern-home.js`
6. `control-center/lib/stage-a-pages.js`
7. `control-center/test/last-probed-status-age.test.js` (**new** + complete-set C1–C9)
8. `openai.md` (this file)
9. `rick/reviews/control-center/RICK_HANDOFF__control-center__last-probed-status-age__2026-09-24T22-12-38Z.md`
10. `rick/reviews/control-center/RICK_HANDOFF__control-center__last-probed-complete-set-repair__2026-09-24T22-53-23Z.md`

---

## 6. Tests run and exact counts

| Suite | Count | Result |
|---|---|---|
| Focused last-probed class | **28** | **PASS** |
| Stage 1 diagnostics (3 files) | **55** | **PASS** |
| PR #364 session-open regression | **13** | **PASS** |
| Stage 2A (local-actions + rick-chat stage2a) | **158** | **PASS** |
| Zero-test verdict suite | **26** | **PASS** |
| Full Control Center `npm test` | **447** | **PASS** |

**ZERO_TEST_RUNS:** none reported as PASS (verdict suite confirms zero-test cannot present green).

Focused coverage: formatter fail-closed; single-tool runtime cards; **C1–C9 complete-set aggregation** (staggered oldest, missing, malformed, future, head-alone does not freshen, full-set advances, section four-tool complete-set, missing manifests → section unavailable, single-tool cards remain correct); HTTP walls; PR #364 intact; no Stage 2A.

---

## 7. Authority / wall confirmation

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
LIVE_SECRET_ROTATION=NO
LIVE_SPEND_EXECUTION=NO
LIVE_PUBLISH_EXECUTION=NO
NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY=PARKED_HUMAN
HOURLY_UNATTENDED_POLLING=OFF
STAGE2A_ADDED=NO
WRITE_OR_REPAIR_ADDED=NO
ROADMAP_ITEM_3_STARTED=NO
```

---

## 8. Explicit: roadmap item #3 and later NOT implemented

Only this Last probed status-age item + composite complete-set repair. No further roadmap items started.

---

## 9. Remaining risks

- Cards show `unavailable` until the complete required Stage 1 set has audit evidence — honest, not a bug.
- Relative age is computed at SSR; without a client ticker, age text does not advance until page refresh (by design — no polling).
- Discord Rick card uses `runtime.manifests` probe time (same probe that carries discord fields); no dedicated discord probe yet.

---

## 10. Exact verification instructions

1. Ensure Stage 1 probes have run for the required tools (session-open or manual).
2. Open `/` or `/system/sync`.
3. Confirm Canonical Repo “Last probed” equals the **oldest** of the three latest git probes (not the newest).
4. Confirm System Sync section equals the **oldest** of the four acceptance tools.
5. Confirm no `Last checked: <fresh ISO>` render-time stamp.
6. Confirm Check Again still refreshes the page only (no new auto-probe system).

---

## 11. Branch / commits / PR

| Field | Value |
|---|---|
| BRANCH | `cursor/last-probed-status-age-12f1` |
| PR_NUMBER | **365** |
| PR URL | https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/365 |
| BASE_COMMIT | `0344b1271f1d58beef8e7da3ed6ca01fd5fb8a06` |
| PREVIOUS_REVIEWED_HEAD | `e7586ec0d1f007148739040c8cbbe3b8e06dc814` |
| MERGED | **NO** |

Identity below is the pre-annotation content tip. STOP packet / supervisor review uses the post-annotation COMPLETE remote tip + COMPLETE diff hash.

---

## 12. Machine-readable summary

```
TASK=control_center_last_probed_status_age
RESULT=PASS
BASE_COMMIT=0344b1271f1d58beef8e7da3ed6ca01fd5fb8a06
BRANCH=cursor/last-probed-status-age-12f1
PREVIOUS_REVIEWED_HEAD=e7586ec0d1f007148739040c8cbbe3b8e06dc814
PR_NUMBER=365
FOCUSED_TESTS=28/PASS
STAGE1_TESTS=55/PASS
PR364_REGRESSION_TESTS=13/PASS
STAGE2A_REGRESSION_TESTS=158/PASS
FULL_CONTROL_CENTER_TESTS=447/PASS
ZERO_TEST_RUNS=0
COMPOSITE_AGGREGATION_RULE=latest-per-required-tool → complete-set validation → oldest timestamp of that complete latest set
CANONICAL_REPO_REQUIRED_TOOLS=git.head,git.origin_main,git.status
SYSTEM_SYNC_REQUIRED_TOOLS=git.head,git.origin_main,git.status,runtime.manifests
MISSING_CONSTITUENT_BEHAVIOR=Last probed: unavailable
STAGE2A_ADDED=NO
WRITE_OR_REPAIR_ADDED=NO
AUTHORITY_EXPANSION=NO
ROADMAP_ITEM_3_STARTED=NO
OPENAI_MD_COMPLETE=YES
READY_FOR_OPENAI_SUPERVISOR=YES
MERGED=NO
FINAL_REMOTE_HEAD=d0d7d6f4dd8308af9beeaaea9ecd471fcfbb1bcd
FINAL_DIFF_HASH=2c45b59ab4ab6f6c8ce97764093900f5d17c5c1c496e4aab7e568c270cc1f66f
```

---

## 13. Authoritative remote identity

Content tip (pre hash-annotation): `d0d7d6f4dd8308af9beeaaea9ecd471fcfbb1bcd`  
Diff hash (base..content tip): `2c45b59ab4ab6f6c8ce97764093900f5d17c5c1c496e4aab7e568c270cc1f66f`  

Post-annotation COMPLETE tip + COMPLETE diff hash are carried by the agent STOP packet after the hash-fill commit lands.
