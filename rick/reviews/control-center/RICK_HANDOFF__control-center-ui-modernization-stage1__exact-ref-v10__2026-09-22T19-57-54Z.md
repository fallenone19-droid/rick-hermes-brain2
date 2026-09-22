# RICK HANDOFF — Control Center Exact Reference V10

**Stage:** `control-center-ui-modernization-stage1` / exact-ref-v10  
**Run ID:** `exact-ref-v10`  
**Timestamp:** `2026-09-22T19-57-54Z`  
**Verdict:** `WAITING_HUMAN` — owner visual review required; Origin git push blocked

---

## Status

| Field | Value |
|-------|-------|
| PR_NUMBER | 333 |
| BRANCH | `cursor/rick-command-center-ui-modernization-stage1-d930` |
| V9_BASE | `33b2c5b55613659222288bf86f4678756ba872aa` |
| LOCAL_V10_HEAD | *(see tip after this handoff commit — recovery manifest is source of truth)* |
| REMOTE_PR_HEAD (last owner-confirmed) | `33b2c5b55613659222288bf86f4678756ba872aa` |
| REMOTE_HEAD_MATCH | **NO** (hosted Origin token rejected; V10 not pushed) |
| ARTWORK_LOCKED | YES |
| NEW_ART_GENERATED | NO |
| OPENAI_FINAL_EXACT_TIP_REVIEW_RUN | NO |
| PR_MERGED | NO |
| OWNER_VISUAL_REVIEW_REQUIRED | YES |

### Preexisting styles.css (before V10 edits)

| Field | Value |
|-------|-------|
| PREEXISTING_STYLES_DIFF_PRESENT | YES |
| PREEXISTING_STYLES_DIFF_CLASSIFICATION | A — intended V9/V10 visual work |
| PREEXISTING_STYLES_DIFF_SUMMARY | Unfinished V9 desk-height consistency (`--desk-h` / `.lab-fg-desk` 90px → 84px) so Quick Actions stays above the desk band. Deliberately included in V10. |

### Local V10 commits (on V9 base; unpushed)

1. `730f21579d5200eecdd551cd5fb5f90c2bade890` — feat: V10 cleanup (ghost text / machine chassis)
2. `4c8fe14e55d5f4932963705d3c29a5c6cac4601a` — fix: strengthen ghost-text masks
3. `ace7b1ff20ad761dc94ded55c6df153253120c5b` — fix: kill mid-header ghost glyphs
4. `cf27d194c1629f1c7ece8fffd8ae07c26a19ff67` — fix: final ghost scrub on header/Rick
5. `1b68ea24fd8e55a907cd715adaa95e8e238c4c9c` — fix: suppress portal-plane mid-header glyphs

Plus this handoff commit.

---

## What changed (cleanup/parity only, locked art)

1. **Ghost / baked text** — hide duplicate scene header/portal layers; edge-only left header art; near-opaque text scrim; opaque `.lab-mount` chips; sidebar bg opacity ↓ + opaque nav rows; crop agent art top/bottom name glyphs; hide Rick science-board; tight Rick face window
2. **Header** — keep lab richness (left pipes + soft portal glow + mounts); one readable copy of brand / motto / Garage Lab / Rick / safety walls
3. **Sidebar** — environmental edge only; DOM nav labels sole authority
4. **Orchestration** — shared chassis backplate + continuous top/bottom rails + energy line; bay dividers as chassis seams (not separate cards)
5. **Rick** — two-zone split kept; soft radial blend into console; no picture frame
6. **Right column** — chamber/frame edge-only; cards stay readable
7. **Lower panels** — instrument rails/grid/spacing polish only; truthful empties
8. **Desk** — V9 84px placement retained

REAL_DATA_ONLY preserved. No fake tasks/events/metrics.

---

## Tests

| Suite | Result |
|-------|--------|
| Stage 1 UI modernization | **PASS** (2/2) |
| Control Center full `test/*.test.js` | **63/64 PASS** — 1 fail in `approvals.test.js` (`refuses unbound, money-gated, and replayed APPROVE`) — **unrelated to V10 CSS/UI**; no backend rewrite |

Log: `/opt/cursor/artifacts/cc_exact_ref_v10_tests.log`

---

## Screenshots (1672×941)

| Artifact | Path |
|----------|------|
| HOME | `/opt/cursor/artifacts/cc_exact_ref_v10_home.png` |
| COMPARE | `/opt/cursor/artifacts/cc_exact_ref_v10_compare.png` |
| OVERLAY | `/opt/cursor/artifacts/cc_exact_ref_v10_overlay.png` |
| HEADER | `/opt/cursor/artifacts/cc_exact_ref_v10_header.png` |
| SIDEBAR | `/opt/cursor/artifacts/cc_exact_ref_v10_sidebar.png` |
| AGENTS | `/opt/cursor/artifacts/cc_exact_ref_v10_agents.png` |
| RICK | `/opt/cursor/artifacts/cc_exact_ref_v10_rick.png` |
| RIGHT | `/opt/cursor/artifacts/cc_exact_ref_v10_right_column.png` |
| LOWER | `/opt/cursor/artifacts/cc_exact_ref_v10_lower_panels.png` |
| DESK | `/opt/cursor/artifacts/cc_exact_ref_v10_bottom_desk.png` |

---

## Self-review (strict)

| Grade | Value |
|-------|-------|
| GHOST_TEXT_REMOVED | PARTIAL |
| DUPLICATE_LABELS_REMOVED | PARTIAL |
| HEADER_CLEAN | PARTIAL |
| SIDEBAR_CLEAN | PASS |
| ORCHESTRATION_ONE_MACHINE | PARTIAL |
| RICK_INTEGRATION | PASS |
| RIGHT_FRAME_CLEAN | PASS |
| LOWER_PANEL_CLEAN | PASS |
| ONE_VIEWPORT_MATCH | PASS |
| REFERENCE_LAYOUT_MATCH | PARTIAL |
| REFERENCE_COLOR_MATCH | PARTIAL |
| REFERENCE_DENSITY_MATCH | PARTIAL |
| REFERENCE_ART_ASSET_MATCH | PASS |
| REFERENCE_LAB_DETAIL_MATCH | PARTIAL |
| REFERENCE_AGENT_VISUAL_MATCH | PARTIAL |
| REFERENCE_RICK_PANEL_MATCH | PARTIAL |

Residual notes (honest): agent crop art still carries faint decorative markings; header mid-band art suppressed enough that lab richness is quieter than the exact reference painting; orch reads more as one chassis than V9 but stations remain visible.

---

## Safety walls

| Gate | Value |
|------|-------|
| REAL_DATA_ONLY | YES |
| BACKEND_REWRITE | NO |
| SECOND_CONTROL_CENTER | NO |
| SECOND_MULTI_AGENT_RUNTIME | NO |
| BUSINESS_OPERATIONS_GATE | CLOSED |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| SPEND / PUBLISH / DEPLOY | DISABLED |
| PR #314 / #315 | UNTOUCHED |
| PERMISSION_BOUNDARY_VERIFICATION_STARTED | NO |
| AI_FACTORY_STARTED | NO |

---

## Recovery (Origin push blocked)

ONE canonical V10 set (regenerated at final tip including this handoff):

- `/opt/cursor/artifacts/pr333-v10-CANONICAL-recovery.bundle`
- `/opt/cursor/artifacts/pr333-v10-CANONICAL-recovery.bundle.b64.txt`
- `/opt/cursor/artifacts/pr333-v10-CANONICAL-commits.patch` (+ `.txt` twin)
- `/opt/cursor/artifacts/pr333-v10-CANONICAL-manifest.txt`

Apply on authenticated WSL from V9 tip `33b2c5b…`:

```powershell
git fetch origin cursor/rick-command-center-ui-modernization-stage1-d930
git checkout cursor/rick-command-center-ui-modernization-stage1-d930
git pull --ff-only
# confirm at 33b2c5b… then:
git bundle verify .\pr333-v10-CANONICAL-recovery.bundle
git fetch .\pr333-v10-CANONICAL-recovery.bundle HEAD:refs/heads/tmp-v10
git merge --ff-only tmp-v10
# or: git am .\pr333-v10-CANONICAL-commits.patch
git push origin cursor/rick-command-center-ui-modernization-stage1-d930
```

---

## Next action

Michael reviews V10 against exact reference (`RICK_CONTROL_CENTER_EXACT_REFERENCE.png` / art pack), then pushes the canonical V10 tip via authenticated WSL if Origin auth remains blocked here.

**STOP** — no V11, no OpenAI exact-tip, no merge unless Michael asks.
