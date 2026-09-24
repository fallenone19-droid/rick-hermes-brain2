# Night Shift Defect Ledger — Full Debug + Stale Code Audit

**NIGHT_SHIFT_RUN_ID:** `night-shift-debug__2026-09-23T23-29-00Z`  
**BASE_MAIN:** `1866d1d02b0ed6c59896315bfdba890f55b8b2b1`  
**AUDIT_BRANCH:** `cursor/night-shift-full-debug-audit-f2fd`  
**MODE:** `NIGHT_SHIFT_DIAGNOSTIC_AND_BOUNDED_REPAIR`  
**MORNING_DEFERRED_STAGE2A3:** `YES`

---

## CRITICAL

### NS-H-001 — control_center hardcoded CURRENT
- **Area:** 4 Health / Status
- **Files:** `control-center/lib/sync-components.js`
- **Symptom:** Sync & Chat always showed `control_center: CURRENT` (“This process is serving Control Center”) even when `controlCenterStatus.current=NO`
- **Root cause:** Process-liveness semantic replaced manifest component
- **Impact:** False CURRENT; masked failed Windows CC sync
- **Stale/current:** Current defect
- **Repairability:** BOUNDED — **FIXED TONIGHT**
- **Risk class:** CRITICAL
- **Action taken:** Map `comps.controlCenter` via `normalizeState`

### NS-H-002 — Status never observed origin/main
- **Area:** 4 Health / Status
- **Files:** `control-center/lib/runtime-sync-status.js`, `control-center/lib/local-diagnostics/tools.js`
- **Symptom:** Aggregate `RUNTIME_STATUS` stayed UNKNOWN while Chat probes could report CURRENT
- **Root cause:** `observedCanonicalCommit` never wired into Status view
- **Impact:** Permanent aggregate UNKNOWN; Chat vs Status disagreement
- **Stale/current:** Current
- **Repairability:** BOUNDED — **FIXED TONIGHT** (`tryObserveOriginMainSha` reads local `refs/remotes/origin/main`, no fetch)
- **Risk class:** CRITICAL

---

## HIGH

### NS-M-001 — First parseable manifest wins (invalid masks valid)
- **Area:** 2 Manifests
- **Files:** `control-center/lib/runtime-sync-status.js` `loadRuntimeSyncManifest`
- **Symptom:** Invalid early candidate blocked later valid v2
- **Repairability:** BOUNDED — **FIXED TONIGHT** (continue until valid v2)
- **Risk class:** HIGH

### NS-H-003 / NS-H-007 — Mission strip “Runtime Ready” vs Home “Needs Attention”
- **Area:** 4
- **Files:** `control-center/lib/layout.js`, `control-center/lib/modern-home.js`
- **Symptom:** Sidebar OK when Discord NEEDS_ACTIVATION / UNKNOWN if chat READY
- **Repairability:** BOUNDED — **FIXED TONIGHT** (align missionStatusHtml with systemHealth rules)
- **Risk class:** HIGH

### NS-A10-001 — Night Shift hard-coded Discord CURRENT
- **Area:** 10 Discord reporting
- **Files:** `src/lib/rick-night-shift/status.ts`, `session-controller.ts`, SESSION/STATE JSON (+ hermes mirrors)
- **Symptom:** New sessions / walls defaulted `DISCORD_RUNTIME_STATUS=CURRENT` without gateway evidence
- **Repairability:** BOUNDED — **FIXED TONIGHT** (defaults → UNKNOWN; live SESSION/STATE walls corrected; activation state → INSTALLED_PENDING_VERIFICATION)
- **Risk class:** HIGH (false CURRENT)

### NS-A9-003 — Hermes fingerprint `.mirror.json` lag (78 vs 86)
- **Area:** 9 Night Shift
- **Files:** `.hermes/development/night-shift/NIGHT_SHIFT_COMPLETED_FINGERPRINTS.mirror.json`
- **Repairability:** BOUNDED — **FIXED TONIGHT** (non-destructive copy from canon; now 86 / range→312)
- **Risk class:** HIGH

### RC-CHAT-002 — Silent catch fallthrough on action/diagnostic errors
- **Area:** 5 Rick Chat
- **Files:** `control-center/lib/rick-chat.js`
- **Repairability:** BOUNDED — **FIXED TONIGHT** (fail-closed error replies when intent matched)
- **Risk class:** HIGH

### RC-ACT-004 — “control center status” → process_status action
- **Area:** 6 Action broker
- **Files:** `control-center/lib/local-actions/chat.js`
- **Repairability:** BOUNDED — **FIXED TONIGHT** (require process/running wording)
- **Risk class:** HIGH (wrong tool class)

---

## MEDIUM

### NS-M-008 — TS manifest readers reject UTF-8 BOM
- **Files:** `src/lib/rick-canonical-repo-runtime/runtime-sync-manifest.ts`
- **FIXED TONIGHT** — strip `\uFEFF`

### RC-ACT-007 — Start-script trust was suffix-based
- **Files:** `control-center/lib/local-actions/actions/handlers.js`
- **FIXED TONIGHT** — exact TRUSTED path allowlist

### RC-ACT-013 — Dead unreachable `mayAutoExecute` guard
- **Files:** `control-center/lib/local-actions/index.js`
- **FIXED TONIGHT** — removed

### NS-A9-002 — STATE top-level `runId` ≠ session id
- **FIXED TONIGHT** — aligned to `night-shift__2026-09-20T23-17-27Z`

### NS-A11-002 — `CANONICAL_BY_FOLDER_NAME` commit bind
- **Files:** `desktop/rick-control-center/src/pack-source-commit.js`
- **FIXED TONIGHT** — fail closed (`CANONICAL_BY_FOLDER_NAME_REFUSED`)

### NS-A1-001 — Fixture SHA exported as `OBSERVED_ORIGIN_MAIN_SHA`
- **Files:** `src/lib/rick-canonical-repo-runtime/wsl-native-wrapper-repair.ts`
- **FIXED TONIGHT** — renamed primary to `FIXTURE_OBSERVED_ORIGIN_MAIN_SHA_A2`; deprecated alias retained

### NS-M-002 — Triple freshness engines (TS / CC / PS)
- **DEFERRED** — unify later; not a one-file fix

### NS-M-003 — CC `isValidV2` looser than TS
- **DEFERRED** — align schemas in follow-up

### NS-M-005 — syncToolVersion 2.0.0-a2 vs 2.0.4-a2 drift
- **DEFERRED** — single canon version constant

### NS-M-006 — Sync writer always YES for windows/hermes
- **DEFERRED** — needs hash-gate in PowerShell writer (higher risk)

### NS-M-007 — Discord activate does not mirror WSL manifest
- **HUMAN_GATED / DEFERRED** — touches activate path; reporting-only tonight

### NS-H-004 — Discord NO → NEEDS_ACTIVATION not STALE
- **DEFERRED** — policy-sensitive mapping

### NS-H-006 — Chat vs `/runtime-sync` raw projection
- **PARTIALLY FIXED** via H-001/H-002; full single projection API deferred

### RC-ACT-003 — Chat short-circuits skip action audit
- **DEFERRED** — morning or next ordinary repair

### RC-ACT-006 — TS STAGE2A_ENABLED_ACTION_IDS hardcode vs catalog
- **DEFERRED**

### RC-DIAG-001 / RC-DIAG-002 — Loose process matchers / duplicated diagnostic regexes
- **DEFERRED**

---

## LOW / STALE_ONLY

### NS-M-010 — Dead `controlCenterSamePathSkip`
- **STALE_ONLY** — report; do not delete without sync script ownership pass

### NS-A7-002 — Hard-coded `CONTROL_CENTER_ALL_32_AGENTS_VISIBLE = true`
- **LOW** — live length check exists; deferred

### NS-A8-003 — Control Deck vs Control Center migration docs
- **STALE_ONLY** — separate DBs; documented divergence

### NS-A11-003 — Electron 34 pin age
- **LOW** — plan bump; not Night Shift-critical

### RC-ACT-005 / RC-ACT-010 / RC-ACT-011 / RC-ACT-012 — NL hash matcher, undocumented aliases, unused diag tools, forbidden-param list drift
- **LOW** — hygiene; deferred

---

## HUMAN_GATED

### NS-A9-001 — Frozen ACTIVE session `night-shift__2026-09-20T23-17-27Z`
- Lease expired ~72h; task WAITING_MERGE PR #313; ACTIVE-PHASE still projects session
- **Do not close tonight without explicit human session-close authorization**
- Walls Discord CURRENT corrected; session status left ACTIVE for human closeout

### NS-A9-004 — Hermes backlog mirrors obsolete (NS-P65 era)
- **HUMAN_GATED** to choose authoritative backlog sync policy

### NS-A9-005 — Lease/task phase+PR desync; parked-human split brain
- **HUMAN_GATED** session reconcile

### NS-A9-006 — Obsolete tip stack SHAs in STATE (#228 / 61ced4c)
- **HUMAN_GATED** refresh vs historical-only labeling

### NS-H-005 — Discord NO excluded from aggregate STALE
- **HUMAN_GATED** policy (Discord non-blocking by design?)

### RC-ACT-001 / RC-ACT-002 — Stage 2A.3 SAFE_LOCAL labels + chat auto-exec separation
- **MORNING_DEFERRED_STAGE2A3 = YES** — not implemented tonight

### RC-CHAT-001 — POST chat lifecycle (~24s / flash / scroll / no working indicator)
- **HUMAN_GATED** — needs dedicated Chat UX stage (broad UI)

### NS-A11-001 — Production signing NOT_CONFIGURED
- Expected; keep fail-closed

### NS-A8-001 / NS-A8-002 — Migration v3 skip; silent JSON rewrite
- Report; no destructive migration

### LIVE_AUTHORITY / BOG / Discord activate / merge / spend / publish
- Walls remain CLOSED / NOT_AUTHORIZED / NOT_RUN

---

## FALSE_POSITIVE / CLEAN

| Area | Verdict |
|------|---------|
| Git base vs expected `1866d1d` | CLEAN — exact match |
| `gitPullAllowedInWindowsRuntime` fail-closed | CLEAN |
| Sync cannot set Discord CURRENT=YES | CLEAN |
| 32-agent unique IDs / Chat+CC readers connected | CLEAN |
| `GIT_PUSH_CAPABILITY=DEFERRED_STAGE_2B` | CLEAN |
| Stage 2A.1/2A.2 / negation / field routing | CLEAN (no regression) |
| HOURLY_UNATTENDED_POLLING=OFF | CLEAN |
| Desktop updater fail-closed NOT_CONFIGURED | CLEAN |
| Prior #340–#350 conceptual areas | No intentional regression found |

---

## FIXED TONIGHT (summary IDs)

NS-H-001, NS-H-002, NS-M-001, NS-H-003/007, NS-A10-001, NS-A9-002, NS-A9-003, NS-M-008, RC-CHAT-002, RC-ACT-004, RC-ACT-007, RC-ACT-013, NS-A11-002, NS-A1-001 (+ focused tests)

## DEFERRED / MORNING

Stage 2A.3 (RC-ACT-001/002), Chat UX (RC-CHAT-001), freshness engine unify, sync writer YES gates, Discord activate WSL mirror, session closeout NS-A9-001, backlog mirror NS-A9-004, audit short-circuits RC-ACT-003
