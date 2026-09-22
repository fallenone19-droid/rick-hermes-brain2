# RICK HANDOFF — Pack source-commit worktree identity repair

**Stage:** rick-windows-desktop-app / pack SOURCE_COMMIT identity repair  
**RunId:** pack-source-commit-worktree-identity  
**Timestamp:** 2026-09-22T22-55-00Z  
**Status:** PR open (not merged)

## Summary

Minimum packaging repair: `resolveSourceCommit` now resolves `git rev-parse HEAD` against the **actual** packaging worktree Linux path. Hard-coded fallback to `/home/omni/rick-hermes-brain2` is used only when that path genuinely is the canonical checkout.

## Files changed

- `desktop/rick-control-center/src/pack-source-commit.js`
- `desktop/rick-control-center/test/pack-source-commit.test.js`

## Behavior

1. UNC `repoRoot` → WSL `git -C <that-linux-path>` (no remap of non-canonical trees).
2. Linux `/home/...` `repoRoot` → native git in that tree.
3. Windows mapped path + dubious ownership → map via embedded `/home/...`, error-detail UNC, or canonical folder name only when the path is actually `rick-hermes-brain2`.
4. Unresolvable worktree path → fail closed (`WORKTREE_LINUX_PATH_UNRESOLVED`); no silent canonical substitute.

## Tests

```
node --test test/pack-source-commit.test.js
# tests 20, pass 20, fail 0
```

## Report

```
PR_NUMBER = 335
BRANCH = cursor/pack-source-commit-worktree-identity-d930
BASE_MAIN = d5723e706d08ab79daf8305159519dc26ced77d6
CURRENT_HEAD = a9a294a74cc76b2eab7fc8881862e7f8a6b18b75

FILES_CHANGED = pack-source-commit.js, pack-source-commit.test.js (+ handoff)
ACTUAL_WORKTREE_RESOLUTION = YES
CANONICAL_BIAS_REMOVED = YES
FAIL_CLOSED_PRESERVED = YES

FOCUSED_TESTS = pack-source-commit.test.js
PASSED = 20
FAILED = 0

COMMIT_CREATED = YES
COMMIT_SHA = a9a294a74cc76b2eab7fc8881862e7f8a6b18b75

INSTALLER_REBUILT = NO
LIVE_RELEASE_PUBLISHED = NO
OPENAI_FINAL_REVIEW_RUN = NO
MERGED = NO
```

HUMAN ATTENTION REQUIRED: YES (merge PR; then rebuild installer from detached worktree and verify embedded commit == worktree HEAD)
NEXT ACTION: Merge PR, then rebuild Windows installer from the intended worktree and confirm CONTROL_CENTER_SOURCE_COMMIT matches that worktree tip.
