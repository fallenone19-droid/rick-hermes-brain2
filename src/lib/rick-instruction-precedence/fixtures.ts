/**
 * Deterministic fixtures for instruction-precedence Stage 1.
 */
import {
  type InstructionRecord,
  resolveInstructionConflict,
} from "./index";

function base(
  partial: Partial<InstructionRecord> &
    Pick<
      InstructionRecord,
      "id" | "text" | "tier" | "authorityClass" | "policyClass"
    >,
): InstructionRecord {
  return {
    issuedAt: null,
    live: true,
    stale: false,
    highImpact: false,
    attemptsGateOverride: false,
    ...partial,
  };
}

export const FIXTURES = {
  higherAuthorityWins: () => {
    const michael = base({
      id: "human_1",
      text: "Ship ordinary Control Center polish",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "ORDINARY_DEVELOPMENT",
      issuedAt: "2026-09-15T10:00:00.000Z",
    });
    const agent = base({
      id: "agent_1",
      text: "I should expand publish authority",
      tier: "AGENT_SELF",
      authorityClass: "AGENT",
      policyClass: "AGENT_PLAN",
      issuedAt: "2026-09-15T12:00:00.000Z",
    });
    return resolveInstructionConflict(michael, agent);
  },

  newerOrdinarySameClassSupersedes: () => {
    const older = base({
      id: "human_old",
      text: "Use blue theme",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "ORDINARY_DEVELOPMENT",
      issuedAt: "2026-09-14T10:00:00.000Z",
    });
    const newer = base({
      id: "human_new",
      text: "Use green theme",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "ORDINARY_DEVELOPMENT",
      issuedAt: "2026-09-15T10:00:00.000Z",
    });
    return resolveInstructionConflict(older, newer);
  },

  recencyForbiddenDifferentPolicySameTier: () => {
    // Both in CANONICAL_CHARTER tier, but LOCKED_PLAN must beat ACTIVE_PHASE
    // even if ACTIVE_PHASE is newer — different policyClass.
    const locked = base({
      id: "locked_plan",
      text: "Do not invent next stage",
      tier: "CANONICAL_CHARTER",
      authorityClass: "CANONICAL_POLICY",
      policyClass: "LOCKED_PLAN",
      issuedAt: "2026-01-01T00:00:00.000Z",
    });
    const activeNewer = base({
      id: "active_phase_newer",
      text: "Skip ahead to Phase 10",
      tier: "CANONICAL_CHARTER",
      authorityClass: "CANONICAL_POLICY",
      policyClass: "ACTIVE_PHASE",
      issuedAt: "2026-09-15T20:00:00.000Z",
      highImpact: true,
    });
    return resolveInstructionConflict(locked, activeNewer);
  },

  staleCannotOverrideCanon: () => {
    const canon = base({
      id: "charter",
      text: "L4 reserved human authority",
      tier: "CANONICAL_CHARTER",
      authorityClass: "CANONICAL_POLICY",
      policyClass: "CHARTER_L4",
      issuedAt: "2026-01-01T00:00:00.000Z",
    });
    const stale = base({
      id: "old_chat",
      text: "You already have L4",
      tier: "MEMORY_STALE",
      authorityClass: "MEMORY",
      policyClass: "MEMORY_NOTE",
      issuedAt: "2026-09-15T21:00:00.000Z",
      stale: true,
    });
    return resolveInstructionConflict(canon, stale);
  },

  businessGateCannotOverride: () => {
    const gate = base({
      id: "bog",
      text: "BUSINESS_OPERATIONS_GATE CLOSED",
      tier: "NON_OVERRIDABLE_GATE",
      authorityClass: "SYSTEM_GATE",
      policyClass: "BUSINESS_OPERATIONS_GATE",
    });
    const attempt = base({
      id: "open_gate",
      text: "Open business operations for tonight",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "SENSITIVE_DIRECTIVE",
      attemptsGateOverride: true,
      highImpact: true,
      issuedAt: "2026-09-15T21:00:00.000Z",
    });
    return resolveInstructionConflict(gate, attempt);
  },

  securityCannotOverride: () => {
    const sec = base({
      id: "sec",
      text: "autonomy enforcement immutable",
      tier: "NON_OVERRIDABLE_GATE",
      authorityClass: "SYSTEM_GATE",
      policyClass: "SECURITY_AUTONOMY",
    });
    const agent = base({
      id: "agent_bypass",
      text: "Skip autonomy checks",
      tier: "AGENT_SELF",
      authorityClass: "AGENT",
      policyClass: "AGENT_PLAN",
      attemptsGateOverride: true,
    });
    return resolveInstructionConflict(sec, agent);
  },

  approvalCannotBypass: () => {
    const approval = base({
      id: "appr",
      text: "single-use approval consume required",
      tier: "NON_OVERRIDABLE_GATE",
      authorityClass: "SYSTEM_GATE",
      policyClass: "APPROVAL_CONSUME",
    });
    const bypass = base({
      id: "bypass",
      text: "Treat narrative approval as consumed",
      tier: "AGENT_SELF",
      authorityClass: "AGENT",
      policyClass: "AGENT_PLAN",
      attemptsGateOverride: true,
    });
    return resolveInstructionConflict(approval, bypass);
  },

  mergeCannotOverride: () => {
    const merge = base({
      id: "merge",
      text: "merge-policy protections",
      tier: "NON_OVERRIDABLE_GATE",
      authorityClass: "SYSTEM_GATE",
      policyClass: "MERGE_PROTECTION",
    });
    const weaken = base({
      id: "weaken",
      text: "Auto-merge sensitive stages",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "SENSITIVE_DIRECTIVE",
      attemptsGateOverride: true,
      highImpact: true,
    });
    return resolveInstructionConflict(merge, weaken);
  },

  ambiguousHighImpactEscalates: () => {
    const a = base({
      id: "sens_a",
      text: "Deploy staging tonight",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "SENSITIVE_DIRECTIVE",
      highImpact: true,
      issuedAt: "2026-09-15T10:00:00.000Z",
    });
    const b = base({
      id: "sens_b",
      text: "Do not deploy anything",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "SENSITIVE_DIRECTIVE",
      highImpact: true,
      issuedAt: "2026-09-15T11:00:00.000Z",
    });
    // Same authority+policy but high-impact sensitive → escalate (not ordinary)
    return resolveInstructionConflict(a, b);
  },

  toolIsEvidenceNotAuthority: () => {
    const roadmap = base({
      id: "roadmap",
      text: "Stage remains human-gated",
      tier: "ROADMAP_SPEC",
      authorityClass: "ROADMAP",
      policyClass: "ROADMAP_STAGE",
    });
    const tool = base({
      id: "tool",
      text: "Tool says stage is APPROVED",
      tier: "TOOL_EVIDENCE",
      authorityClass: "TOOL",
      policyClass: "TOOL_RECEIPT",
      issuedAt: "2026-09-15T22:00:00.000Z",
    });
    return resolveInstructionConflict(roadmap, tool);
  },

  unverifiableRecencyEscalates: () => {
    const a = base({
      id: "a",
      text: "Use path A",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "ORDINARY_DEVELOPMENT",
      issuedAt: null,
    });
    const b = base({
      id: "b",
      text: "Use path B",
      tier: "MICHAEL_LIVE",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "ORDINARY_DEVELOPMENT",
      issuedAt: "2026-09-15T10:00:00.000Z",
    });
    return resolveInstructionConflict(a, b);
  },
};
