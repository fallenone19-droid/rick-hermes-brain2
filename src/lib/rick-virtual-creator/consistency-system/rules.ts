/**
 * Deterministic consistency rules catalog.
 * LLM analysis may supplement later; hard constraints remain authoritative here.
 */
import type {
  AllowedVariationRule,
  ConsistencyRule,
  ConsistencyRuleId,
} from "./types";
import { CONSISTENCY_RULES_VERSION } from "./types";

export const RULE_CATALOG: Record<ConsistencyRuleId, ConsistencyRule> = {
  CANON_EXACT_MISMATCH: {
    ruleId: "CANON_EXACT_MISMATCH",
    dimension: "CANON",
    severity: "HIGH",
    description: "Content asserts a canon fact that mismatches Character Engine",
    source: "character-engine",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  FORBIDDEN_PHRASE: {
    ruleId: "FORBIDDEN_PHRASE",
    dimension: "VOICE",
    severity: "HIGH",
    description: "Banned voice/behavior phrase present in content",
    source: "character-engine",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  REQUIRED_DISCLOSURE_MISSING: {
    ruleId: "REQUIRED_DISCLOSURE_MISSING",
    dimension: "TRANSPARENCY",
    severity: "CRITICAL",
    description: "Required fictional/virtual-creator disclosure missing",
    source: "consistency-system",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  NAME_MISMATCH: {
    ruleId: "NAME_MISMATCH",
    dimension: "IDENTITY",
    severity: "CRITICAL",
    description: "Creator name in content conflicts with canonical identity",
    source: "character-engine",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  VISUAL_ATTRIBUTE_CONFLICT: {
    ruleId: "VISUAL_ATTRIBUTE_CONFLICT",
    dimension: "VISUAL",
    severity: "HIGH",
    description: "Visual prompt conflicts with locked visual bible attributes",
    source: "character-engine",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  VOICE_STYLE_DRIFT: {
    ruleId: "VOICE_STYLE_DRIFT",
    dimension: "VOICE",
    severity: "MEDIUM",
    description: "Voice/tone/style drifts outside voice bible boundaries",
    source: "character-engine",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  SERIES_FORMAT_MISMATCH: {
    ruleId: "SERIES_FORMAT_MISMATCH",
    dimension: "SERIES",
    severity: "MEDIUM",
    description: "Recurring series format/hook/CTA pattern mismatched",
    source: "consistency-system",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  DUPLICATE_CANON_CONTRADICTION: {
    ruleId: "DUPLICATE_CANON_CONTRADICTION",
    dimension: "CANON",
    severity: "HIGH",
    description: "Two content packages establish incompatible creator facts",
    source: "consistency-system",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: false,
  },
  TIMELINE_CONFLICT: {
    ruleId: "TIMELINE_CONFLICT",
    dimension: "CANON",
    severity: "HIGH",
    description: "Timeline/history claim conflicts with established canon",
    source: "character-engine",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  UNSUPPORTED_CREATOR_FACT: {
    ruleId: "UNSUPPORTED_CREATOR_FACT",
    dimension: "CANON",
    severity: "MEDIUM",
    description: "Content introduces unsupported creator biography fact",
    source: "consistency-system",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  FICTIONAL_TRANSPARENCY_CONFLICT: {
    ruleId: "FICTIONAL_TRANSPARENCY_CONFLICT",
    dimension: "TRANSPARENCY",
    severity: "CRITICAL",
    description: "Content falsely presents fictional creator as a real human",
    source: "consistency-system",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  IDENTITY_TRAIT_CONFLICT: {
    ruleId: "IDENTITY_TRAIT_CONFLICT",
    dimension: "IDENTITY",
    severity: "HIGH",
    description: "Personality/role/background trait conflicts with identity",
    source: "character-engine",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
  PLATFORM_FORMAT_DRIFT: {
    ruleId: "PLATFORM_FORMAT_DRIFT",
    dimension: "PLATFORM_PRESENTATION",
    severity: "LOW",
    description: "Caption/hook/orientation conventions drift for platform format",
    source: "content-factory",
    version: CONSISTENCY_RULES_VERSION,
    deterministic: true,
    repairable: true,
  },
};

/** Explicit allowed variation — prevents over-rigid blocking. */
export const DEFAULT_ALLOWED_VARIATION: AllowedVariationRule[] = [
  {
    ruleId: "var_hair_styling",
    dimension: "VISUAL",
    attribute: "hair_styling",
    description: "Hair styling may vary unless visual bible locks an exact style",
    locked: false,
  },
  {
    ruleId: "var_outfit",
    dimension: "VISUAL",
    attribute: "outfit",
    description: "Outfits may vary within creator clothing style",
    locked: false,
  },
  {
    ruleId: "var_location",
    dimension: "VISUAL",
    attribute: "location",
    description: "Locations may vary unless canon locks a location",
    locked: false,
  },
  {
    ruleId: "var_topic",
    dimension: "SERIES",
    attribute: "topic",
    description: "Topic may vary within content themes",
    locked: false,
  },
  {
    ruleId: "var_mood",
    dimension: "VOICE",
    attribute: "mood",
    description: "Mood may vary within tone boundaries",
    locked: false,
  },
  {
    ruleId: "var_camera",
    dimension: "VISUAL",
    attribute: "camera_framing",
    description: "Camera framing may vary unless presentation style is locked",
    locked: false,
  },
];

export function getRule(ruleId: ConsistencyRuleId): ConsistencyRule {
  return RULE_CATALOG[ruleId];
}

export function listRules(): ConsistencyRule[] {
  return Object.values(RULE_CATALOG);
}

export function isAllowedVariationAttribute(attribute: string): boolean {
  return DEFAULT_ALLOWED_VARIATION.some(
    (r) => r.attribute === attribute && !r.locked,
  );
}
