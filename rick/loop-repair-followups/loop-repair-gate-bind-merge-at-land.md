# Follow-up: merge-at-land full gate bind

**roadmap_item:** `loop-repair-gate-bind-merge-at-land`

**Why:** `michaelMergeGuard` in `src/lib/rick-security/gate-bind.ts` enforces full PR/head/base/diff bind, but the merge-at-land path must call it from the real merge guard (not only `security-regression.ts`).

**Done when:** Every land/merge path invokes `michaelMergeGuard` (or `guardPrMerge`) with live head and refuses when `bound_diff_sha256` or other bind fields are missing or mismatched.

**Opened from:** loop-repair-rick-sec-approvals (rt_391af8caebf7).
