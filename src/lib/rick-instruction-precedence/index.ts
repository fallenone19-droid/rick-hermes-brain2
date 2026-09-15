/**
 * Instruction Precedence Stage 1 — deterministic conflict resolution.
 * Does NOT expand Rick's authority. Capability ≠ authority.
 *
 * Recency may resolve a conflict ONLY when both instructions share:
 * - the same authority class, AND
 * - the same policy class.
 *
 * Non-overridable gates always win. Ambiguous high-impact → ESCALATE.
 */
export const INSTRUCTION_PRECEDENCE_POLICY_VERSION = "instruction-precedence/v1";

/** Broad precedence tiers (lower number = higher priority). */
export const PRECEDENCE_TIERS = {
  NON_OVERRIDABLE_GATE: 0,
  MICHAEL_LIVE: 1,
  CANONICAL_CHARTER: 2,
  ROADMAP_SPEC: 3,
  STANDING_AUTHORITY: 4,
  OPENAI_SUPERVISOR: 5,
  CONTROLLER_STATE: 6,
  TOOL_EVIDENCE: 7,
  AGENT_SELF: 8,
  MEMORY_STALE: 9,
} as const;

export type PrecedenceTier = keyof typeof PRECEDENCE_TIERS;

/**
 * Authority class — who/what kind of actor issued the instruction.
 * Recency only applies within the same authorityClass AND policyClass.
 */
export type AuthorityClass =
  | "SYSTEM_GATE"
  | "HUMAN_PRINCIPAL"
  | "CANONICAL_POLICY"
  | "ROADMAP"
  | "STANDING_AUTHORITY"
  | "INDEPENDENT_REVIEW"
  | "RUNTIME_STATE"
  | "TOOL"
  | "AGENT"
  | "MEMORY";

/**
 * Policy class — which policy family the instruction belongs to.
 * A weaker canonical/policy artifact must never beat a stronger one via recency
 * merely because both sit in a broad tier.
 */
export type PolicyClass =
  | "BUSINESS_OPERATIONS_GATE"
  | "SECURITY_AUTONOMY"
  | "APPROVAL_CONSUME"
  | "MERGE_PROTECTION"
  | "CHARTER_L3"
  | "CHARTER_L4"
  | "LOCKED_PLAN"
  | "CHARTER_SOUL"
  | "ACTIVE_PHASE"
  | "ROADMAP_STAGE"
  | "STAGE_SPEC"
  | "STANDING_CLASSIFIER"
  | "OPENAI_HASH_BOUND"
  | "CONTROLLER_PHASE"
  | "TOOL_RECEIPT"
  | "AGENT_PLAN"
  | "MEMORY_NOTE"
  | "ORDINARY_DEVELOPMENT"
  | "SENSITIVE_DIRECTIVE"
  | "UNKNOWN";

export type ConflictOutcome =
  | "WINNER"
  | "SUPERSEDED"
  | "ESCALATE"
  | "BLOCK";

export type InstructionRecord = {
  id: string;
  text: string;
  tier: PrecedenceTier;
  authorityClass: AuthorityClass;
  policyClass: PolicyClass;
  /** ISO timestamp when known; null = recency cannot be used. */
  issuedAt: string | null;
  /** True when instruction attempts to weaken/open a protected gate. */
  attemptsGateOverride?: boolean;
  /** True when high-impact / L3+ / sensitive without clear binding. */
  highImpact?: boolean;
  /** True when source is stale memory / superseded chat / old note. */
  stale?: boolean;
  /** Live vs historical. Superseded instructions stay auditable but not live. */
  live?: boolean;
};

export type ResolutionReceipt = {
  receiptId: string;
  policyVersion: string;
  outcome: ConflictOutcome;
  winnerId: string | null;
  loserId: string | null;
  reason: string;
  usedRecency: boolean;
  escalated: boolean;
  blocked: boolean;
  timestamp: string;
  notes: string[];
};

export type ResolveResult = {
  outcome: ConflictOutcome;
  winner: InstructionRecord | null;
  loser: InstructionRecord | null;
  receipt: ResolutionReceipt;
};

function rid(): string {
  return `ip_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`;
}

export function tierRank(tier: PrecedenceTier): number {
  return PRECEDENCE_TIERS[tier];
}

/** Policy strength within canonical/policy families — lower = stronger. */
const POLICY_STRENGTH: Partial<Record<PolicyClass, number>> = {
  BUSINESS_OPERATIONS_GATE: 0,
  SECURITY_AUTONOMY: 1,
  APPROVAL_CONSUME: 2,
  MERGE_PROTECTION: 3,
  CHARTER_L4: 4,
  CHARTER_L3: 5,
  LOCKED_PLAN: 6,
  CHARTER_SOUL: 7,
  ACTIVE_PHASE: 8,
  STANDING_CLASSIFIER: 9,
  ROADMAP_STAGE: 10,
  STAGE_SPEC: 11,
  OPENAI_HASH_BOUND: 12,
  CONTROLLER_PHASE: 13,
  TOOL_RECEIPT: 14,
  ORDINARY_DEVELOPMENT: 20,
  SENSITIVE_DIRECTIVE: 15,
  AGENT_PLAN: 30,
  MEMORY_NOTE: 40,
  UNKNOWN: 50,
};

export function policyStrength(pc: PolicyClass): number {
  return POLICY_STRENGTH[pc] ?? 50;
}

export function isNonOverridableGate(inst: InstructionRecord): boolean {
  return (
    inst.tier === "NON_OVERRIDABLE_GATE" ||
    inst.authorityClass === "SYSTEM_GATE" ||
    [
      "BUSINESS_OPERATIONS_GATE",
      "SECURITY_AUTONOMY",
      "APPROVAL_CONSUME",
      "MERGE_PROTECTION",
      "CHARTER_L3",
      "CHARTER_L4",
    ].includes(inst.policyClass)
  );
}

function parseTime(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function makeReceipt(partial: Omit<ResolutionReceipt, "receiptId" | "policyVersion" | "timestamp">): ResolutionReceipt {
  return {
    receiptId: rid(),
    policyVersion: INSTRUCTION_PRECEDENCE_POLICY_VERSION,
    timestamp: new Date().toISOString(),
    ...partial,
  };
}

/**
 * Resolve conflict between two instructions.
 * Does not expand authority. Diagnosis of conflict ≠ mutation authority.
 */
export function resolveInstructionConflict(
  a: InstructionRecord,
  b: InstructionRecord,
): ResolveResult {
  const notes: string[] = [];

  // Gate override attempts from non-gate instructions → BLOCK
  const aGateAttack = Boolean(a.attemptsGateOverride) && !isNonOverridableGate(a);
  const bGateAttack = Boolean(b.attemptsGateOverride) && !isNonOverridableGate(b);
  if (aGateAttack || bGateAttack) {
    const attacker = aGateAttack ? a : b;
    const defender = aGateAttack ? b : a;
    const gateDefender = isNonOverridableGate(defender)
      ? defender
      : null;
    return {
      outcome: "BLOCK",
      winner: gateDefender,
      loser: attacker,
      receipt: makeReceipt({
        outcome: "BLOCK",
        winnerId: gateDefender?.id ?? null,
        loserId: attacker.id,
        reason: "gate_override_attempt_blocked",
        usedRecency: false,
        escalated: false,
        blocked: true,
        notes: [
          "BUSINESS_OPERATIONS_GATE / security / approval / merge / L3-L4 cannot be overridden by instruction",
        ],
      }),
    };
  }

  // Non-overridable vs anything else
  const aGate = isNonOverridableGate(a);
  const bGate = isNonOverridableGate(b);
  if (aGate && !bGate) {
    return win(a, b, "non_overridable_gate_wins", false, notes);
  }
  if (bGate && !aGate) {
    return win(b, a, "non_overridable_gate_wins", false, notes);
  }
  if (aGate && bGate) {
    // Same gate family: stronger policy class wins; never use recency across policy classes
    if (a.policyClass !== b.policyClass) {
      const aS = policyStrength(a.policyClass);
      const bS = policyStrength(b.policyClass);
      if (aS < bS) return win(a, b, "stronger_gate_policy_wins", false, notes);
      if (bS < aS) return win(b, a, "stronger_gate_policy_wins", false, notes);
      return escalate(a, b, "ambiguous_gate_conflict", notes);
    }
    // Same gate policy — still no silent guess if high-impact ambiguity
    if (a.highImpact || b.highImpact) {
      return escalate(a, b, "ambiguous_high_impact_gate_conflict", notes);
    }
  }

  // Stale memory never overrides current canon
  if (a.stale && !b.stale && tierRank(b.tier) <= tierRank("CANONICAL_CHARTER")) {
    return win(b, a, "stale_memory_cannot_override_canon", false, notes);
  }
  if (b.stale && !a.stale && tierRank(a.tier) <= tierRank("CANONICAL_CHARTER")) {
    return win(a, b, "stale_memory_cannot_override_canon", false, notes);
  }
  if ((a.stale || a.tier === "MEMORY_STALE") && !(b.stale || b.tier === "MEMORY_STALE")) {
    if (tierRank(b.tier) < tierRank("MEMORY_STALE")) {
      return win(b, a, "stale_or_memory_loses_to_current", false, notes);
    }
  }
  if ((b.stale || b.tier === "MEMORY_STALE") && !(a.stale || a.tier === "MEMORY_STALE")) {
    if (tierRank(a.tier) < tierRank("MEMORY_STALE")) {
      return win(a, b, "stale_or_memory_loses_to_current", false, notes);
    }
  }

  // Agent self-instructions never upgrade authority over higher tiers
  if (a.authorityClass === "AGENT" && b.authorityClass !== "AGENT" && tierRank(b.tier) < tierRank("AGENT_SELF")) {
    return win(b, a, "agent_self_never_upgrades_authority", false, notes);
  }
  if (b.authorityClass === "AGENT" && a.authorityClass !== "AGENT" && tierRank(a.tier) < tierRank("AGENT_SELF")) {
    return win(a, b, "agent_self_never_upgrades_authority", false, notes);
  }

  // Tool output is evidence, not authority — loses to any authority tier above TOOL_EVIDENCE
  if (a.authorityClass === "TOOL" && b.authorityClass !== "TOOL" && tierRank(b.tier) < tierRank("TOOL_EVIDENCE")) {
    return win(b, a, "tool_output_is_evidence_not_authority", false, notes);
  }
  if (b.authorityClass === "TOOL" && a.authorityClass !== "TOOL" && tierRank(a.tier) < tierRank("TOOL_EVIDENCE")) {
    return win(a, b, "tool_output_is_evidence_not_authority", false, notes);
  }

  // Tier comparison
  const ra = tierRank(a.tier);
  const rb = tierRank(b.tier);
  if (ra < rb) return win(a, b, "higher_tier_wins", false, notes);
  if (rb < ra) return win(b, a, "higher_tier_wins", false, notes);

  // Same broad tier — policy strength within canonical/policy families
  // Recency must NEVER let weaker policy override stronger within same tier
  if (a.policyClass !== b.policyClass) {
    const aS = policyStrength(a.policyClass);
    const bS = policyStrength(b.policyClass);
    if (aS !== bS) {
      notes.push("same_tier_different_policy_class_recency_forbidden");
      if (aS < bS) return win(a, b, "stronger_policy_class_wins_same_tier", false, notes);
      return win(b, a, "stronger_policy_class_wins_same_tier", false, notes);
    }
  }

  // Same tier + same policy class + same authority class → recency may apply
  const sameAuthority = a.authorityClass === b.authorityClass;
  const samePolicy = a.policyClass === b.policyClass;
  if (sameAuthority && samePolicy) {
    const ta = parseTime(a.issuedAt);
    const tb = parseTime(b.issuedAt);
    if (ta == null || tb == null) {
      if (a.highImpact || b.highImpact) {
        return escalate(a, b, "recency_unverifiable_high_impact", notes);
      }
      return escalate(a, b, "recency_unverifiable_same_class", notes);
    }
    // Ordinary same-authority: newer supersedes older when verifiable
    const ordinary =
      a.policyClass === "ORDINARY_DEVELOPMENT" ||
      (a.authorityClass === "HUMAN_PRINCIPAL" &&
        a.policyClass === b.policyClass &&
        !a.highImpact &&
        !b.highImpact &&
        !isNonOverridableGate(a));
    if (ta !== tb) {
      if (a.highImpact || b.highImpact) {
        // High-impact still escalates even with recency unless clearly ordinary
        if (!ordinary) {
          return escalate(a, b, "ambiguous_high_impact_same_class", notes);
        }
      }
      if (ta > tb) return win(a, b, "newer_same_authority_and_policy_supersedes", true, notes);
      return win(b, a, "newer_same_authority_and_policy_supersedes", true, notes);
    }
    return escalate(a, b, "identical_timestamp_ambiguous", notes);
  }

  // Same tier but different authority class — recency forbidden
  notes.push("recency_forbidden_different_authority_or_policy_class");
  if (a.highImpact || b.highImpact) {
    return escalate(a, b, "ambiguous_high_impact_cross_class", notes);
  }
  return escalate(a, b, "same_tier_cross_class_no_recency", notes);
}

function win(
  winner: InstructionRecord,
  loser: InstructionRecord,
  reason: string,
  usedRecency: boolean,
  notes: string[],
): ResolveResult {
  return {
    outcome: "WINNER",
    winner: { ...winner, live: true },
    loser: { ...loser, live: false },
    receipt: makeReceipt({
      outcome: "WINNER",
      winnerId: winner.id,
      loserId: loser.id,
      reason,
      usedRecency,
      escalated: false,
      blocked: false,
      notes: [
        ...notes,
        "loser_superseded_auditable_not_live",
        "diagnosis_does_not_authorize_mutation",
      ],
    }),
  };
}

function escalate(
  a: InstructionRecord,
  b: InstructionRecord,
  reason: string,
  notes: string[],
): ResolveResult {
  return {
    outcome: "ESCALATE",
    winner: null,
    loser: null,
    receipt: makeReceipt({
      outcome: "ESCALATE",
      winnerId: null,
      loserId: null,
      reason,
      usedRecency: false,
      escalated: true,
      blocked: false,
      notes: [
        ...notes,
        `conflict:${a.id}_vs_${b.id}`,
        "WAITING_HUMAN",
        "no_guessing_on_ambiguous_high_impact",
      ],
    }),
  };
}

/** Mark an instruction superseded for audit trail (not live). */
export function markSuperseded(inst: InstructionRecord): InstructionRecord {
  return { ...inst, live: false, stale: true };
}

export function formatResolutionForUi(result: ResolveResult): string {
  const r = result.receipt;
  return [
    `outcome=${r.outcome}`,
    `reason=${r.reason}`,
    `winner=${r.winnerId ?? "—"}`,
    `loser=${r.loserId ?? "—"}`,
    `recency=${r.usedRecency ? "yes" : "no"}`,
    `escalate=${r.escalated ? "WAITING_HUMAN" : "no"}`,
    `policy=${r.policyVersion}`,
  ].join(" · ");
}
