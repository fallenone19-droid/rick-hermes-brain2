# RICK HANDOFF — Stale WSL production staging nav markers

**Stage:** rick-windows-desktop-app / DEPLOY_THEN_START staging validation  
**RunId:** stale-wsl-deploy-nav-markers  
**Timestamp:** 2026-09-22T23-35-27Z  
**Status:** PR open (not merged)

## Summary

Production `buildWslDeployScript` still grepped for `Chat with Rick`. Installed V11 nav uses `href: "/chat", label: "Rick"` (PR #333), so WSL staging validation failed closed (`GREP_NO_MATCH` / `RUNTIME_DEPLOY_FAILED`) before backend launch. Replaced the stale chat needle only. Stale system marker `href: "/system", label: "System"` was **not** present in the production staging block.

## Files changed

- `desktop/rick-control-center/src/runtime-payload.js`
- `desktop/rick-control-center/test/runtime-payload.test.js`
- this handoff

## Behavior

1. Staging grep requires `href: "/chat", label: "Rick"` (aligned with `MODERN_MARKERS`).
2. Script no longer requires `Chat with Rick`.
3. Other staging greps (`/multi-ai`, `/tasks`, `/approvals`) unchanged.
4. Preserve/`mv` deploy sequence unchanged; JS fail-closed deploy for invalid payloads unchanged.

## Tests

```
cd desktop/rick-control-center
node --test --test-concurrency=1 test/runtime-payload.test.js
# tests 18, pass 18, fail 0

npm test
# tests 75, pass 75, fail 0
```

## Report

```
PR_NUMBER = 336
BRANCH = cursor/fix-stale-wsl-deploy-nav-markers-fd81
BASE_MAIN = f785686c938bf57a3af751ef0bfb4dd30514f275
CURRENT_HEAD = c1af541016fda35411939e515dcc483c5e1da4f7

ROOT_CAUSE_FIXED = YES
STALE_CHAT_MARKER_FIXED = YES
STALE_SYSTEM_MARKER_PRESENT = NO
STALE_SYSTEM_MARKER_FIXED = N/A

FILES_CHANGED = runtime-payload.js, runtime-payload.test.js (+ handoff)

FOCUSED_TESTS = runtime-payload.test.js (18 pass)
FULL_DESKTOP_TESTS = npm test (75 pass)
TOTAL_TESTS = 75
PASSED = 75
FAILED = 0

SECURITY_LOGIC_CHANGED = NO
DATA_PRESERVATION_CHANGED = NO
UPDATER_LOGIC_CHANGED = NO

COMMIT_CREATED = YES
COMMIT_SHA = c1af541016fda35411939e515dcc483c5e1da4f7

INSTALLER_REBUILT = NO
MERGED = NO
OPENAI_FINAL_REVIEW_RUN = NO
```

HUMAN ATTENTION REQUIRED: YES (merge PR #336; then rebuild/reinstall Windows desktop so production DEPLOY_THEN_START picks up the fixed staging greps)
NEXT ACTION: Merge PR #336, then rebuild the Windows installer from main and verify DEPLOY_THEN_START no longer fails on V11 nav.
