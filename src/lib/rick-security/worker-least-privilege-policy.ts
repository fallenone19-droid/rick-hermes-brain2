/**
 * Canonical worker preamble — mirrors 01 Human/Goals.md (least privilege).
 */
export const WORKER_LEAST_PRIVILEGE_POLICY =
  "Each manager and worker gets only the tools and credentials its job needs. Read-only by default. No worker can merge, publish, spend, or send; those happen only through gates after Michael's Approve. Separate API tokens per service with the smallest scopes. Source: 01 Human/Goals.md.";
