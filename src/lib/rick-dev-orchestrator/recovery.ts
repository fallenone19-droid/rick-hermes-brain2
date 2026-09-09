/**
 * Recoverable vs non-recoverable failure classification for automation Stage 2.
 */
export type RecoverableFailureKind =
  | "USAGE_LIMIT"
  | "PROVIDER_QUOTA_EXHAUSTED"
  | "RATE_LIMITED"
  | "NETWORK_TEMPORARY"
  | "SERVICE_UNAVAILABLE"
  | "STALE_CHECKOUT"
  | "WORKTREE_DIRTY"
  | "REVIEW_PROVIDER_TEMPORARY"
  | "DEPENDENCY_INSTALL_TEMPORARY";

export type IntegrityFailureKind =
  | "ROADMAP_TAMPER"
  | "CHECKPOINT_MISMATCH"
  | "HASH_MISMATCH"
  | "INVALID_APPROVAL"
  | "SECURITY_GATE"
  | "AUTONOMY_GATE"
  | "MONEY_GATE"
  | "PUBLISH_GATE"
  | "DEPLOY_GATE"
  | "UNKNOWN_CONSEQUENTIAL_STATE";

const RECOVERABLE_PATTERNS: Array<{
  kind: RecoverableFailureKind;
  patterns: RegExp[];
}> = [
  {
    kind: "RATE_LIMITED",
    patterns: [/\b429\b/i, /rate[\s_-]?limit/i, /too many requests/i],
  },
  {
    kind: "PROVIDER_QUOTA_EXHAUSTED",
    patterns: [/insufficient_quota/i, /quota[\s_-]?exceeded/i, /quota[\s_-]?exhausted/i],
  },
  {
    kind: "USAGE_LIMIT",
    patterns: [/usage limit/i, /plan limit reached/i, /daily limit reached/i],
  },
  {
    kind: "NETWORK_TEMPORARY",
    patterns: [
      /ECONNRESET/i,
      /ETIMEDOUT/i,
      /ENOTFOUND/i,
      /network[\s_-]?temporary/i,
      /fetch failed/i,
      /socket hang up/i,
    ],
  },
  {
    kind: "SERVICE_UNAVAILABLE",
    patterns: [/\b503\b/, /service unavailable/i, /temporarily unavailable/i],
  },
  {
    kind: "STALE_CHECKOUT",
    patterns: [/STALE_CHECKOUT/i],
  },
  {
    kind: "WORKTREE_DIRTY",
    patterns: [/WORKTREE_DIRTY/i],
  },
  {
    kind: "REVIEW_PROVIDER_TEMPORARY",
    patterns: [/REVIEW_PROVIDER_TEMPORARY/i, /openai.*timeout/i, /provider unavailable/i],
  },
  {
    kind: "DEPENDENCY_INSTALL_TEMPORARY",
    patterns: [/npm ERR!/i, /network timeout/i, /EAI_AGAIN/i],
  },
];

const INTEGRITY_PATTERNS: Array<{
  kind: IntegrityFailureKind;
  patterns: RegExp[];
}> = [
  { kind: "ROADMAP_TAMPER", patterns: [/ROADMAP_TAMPER/i] },
  { kind: "CHECKPOINT_MISMATCH", patterns: [/CHECKPOINT_MISMATCH/i] },
  { kind: "HASH_MISMATCH", patterns: [/HASH_MISMATCH/i] },
  { kind: "INVALID_APPROVAL", patterns: [/INVALID_APPROVAL/i] },
  { kind: "SECURITY_GATE", patterns: [/SECURITY_GATE/i, /cyber.*FAIL/i] },
  { kind: "AUTONOMY_GATE", patterns: [/AUTONOMY_GATE/i] },
  { kind: "MONEY_GATE", patterns: [/MONEY_GATE/i, /INFRASTRUCTURE_MONEY_GATE/i] },
  { kind: "PUBLISH_GATE", patterns: [/PUBLISH_GATE/i, /autonomous publishing/i] },
  { kind: "DEPLOY_GATE", patterns: [/DEPLOY_GATE/i] },
];

export function classifyRecoverable(
  text: string,
): RecoverableFailureKind | null {
  if (!text) return null;
  for (const g of RECOVERABLE_PATTERNS) {
    if (g.patterns.some((re) => re.test(text))) return g.kind;
  }
  return null;
}

export function classifyIntegrity(text: string): IntegrityFailureKind | null {
  if (!text) return null;
  for (const g of INTEGRITY_PATTERNS) {
    if (g.patterns.some((re) => re.test(text))) return g.kind;
  }
  return null;
}

export function isRecoverableKind(kind: string): boolean {
  return RECOVERABLE_PATTERNS.some((g) => g.kind === kind);
}
