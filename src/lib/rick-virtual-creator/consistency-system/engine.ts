/**
 * Virtual Creator — Consistency System engine.
 * Consumes Character Engine (canonical identity) + Content Factory packages.
 * Does not mutate Character Engine or Content Factory packages on evaluate.
 * No live platform / spend / publish / deploy.
 */
import { getCharacter } from "../engine";
import { loadCharacterStore } from "../store";
import type { ContentPackage as CFPackage } from "../content-factory/types";
import { getContentPackage } from "../content-factory/engine";
import {
  CONSISTENCY_RULES_VERSION,
  CONSISTENCY_SYSTEM_SAFETY,
  type ConsistencyCheck,
  type ConsistencyComparison,
  type ConsistencyContext,
  type ConsistencyDecision,
  type ConsistencyDimension,
  type ConsistencyDriftFinding,
  type ConsistencyHistoryEntry,
  type ConsistencyIssue,
  type ConsistencyProfile,
  type ConsistencyProvenance,
  type ConsistencyRepairAction,
  type ConsistencyRepairPlan,
  type ConsistencyRuleId,
  type ConsistencyScore,
  type ConsistencySnapshot,
} from "./types";
import {
  DEFAULT_ALLOWED_VARIATION,
  getRule,
  isAllowedVariationAttribute,
} from "./rules";
import {
  hashEntity,
  loadConsistencyStore,
  loadConsistencyStoreSafe,
  saveConsistencyStore,
  shortId,
} from "./store";

export { CONSISTENCY_SYSTEM_SAFETY };

const LIVE_PERSON_RE =
  /\b(real person|actually me|this is me|i'?m a real|living human|not (an? )?ai|not (a )?bot|real human)\b/i;
const DISCLOSURE_RE =
  /\b(fictional|virtual creator|#VirtualCreator|AI (character|creator)|not a real (person|human))\b/i;
const UNSUPPORTED_FACT_RE =
  /\b(my (real )?(birthday|ssn|passport|address) is|i was born in \d{4}|i live at)\b/i;

function nowIso(): string {
  return new Date().toISOString();
}

export function assertConsistencySafetyLocked(): void {
  if (CONSISTENCY_SYSTEM_SAFETY.livePlatformWrites !== "DISABLED") {
    throw new Error("livePlatformWrites must be DISABLED");
  }
  if (CONSISTENCY_SYSTEM_SAFETY.autonomousSpending !== "DISABLED") {
    throw new Error("autonomousSpending must be DISABLED");
  }
  if (CONSISTENCY_SYSTEM_SAFETY.autonomousPublishing !== "DISABLED") {
    throw new Error("autonomousPublishing must be DISABLED");
  }
  if (CONSISTENCY_SYSTEM_SAFETY.productionDeploy !== "DISABLED") {
    throw new Error("productionDeploy must be DISABLED");
  }
  if (CONSISTENCY_SYSTEM_SAFETY.directPlatformWritePath !== false) {
    throw new Error("directPlatformWritePath must be false");
  }
  if (CONSISTENCY_SYSTEM_SAFETY.mutatesCharacterEngine !== false) {
    throw new Error("must not mutate Character Engine");
  }
  if (CONSISTENCY_SYSTEM_SAFETY.mutatesContentFactoryOnEvaluate !== false) {
    throw new Error("evaluate must not mutate Content Factory");
  }
}

function packageText(pkg: CFPackage): string {
  return [
    pkg.script?.hook,
    pkg.script?.body,
    pkg.script?.cta,
    pkg.script?.title,
    pkg.script?.description,
    pkg.caption?.primary,
    ...(pkg.caption?.alternatives ?? []),
    pkg.imagePrompt?.prompt,
    pkg.videoPrompt?.prompt,
    ...(pkg.videoPrompt?.shotList ?? []),
  ]
    .filter(Boolean)
    .join("\n");
}

function mkIssue(
  ruleId: ConsistencyRuleId,
  detail: string,
  evidence: string[],
  targetField: string,
  constraintState:
    | "MATCH"
    | "MISMATCH"
    | "ALLOWED_VARIATION"
    | "UNKNOWN"
    | "NOT_CONSTRAINED" = "MISMATCH",
  severityOverride?: ConsistencyIssue["severity"],
): ConsistencyIssue {
  const rule = getRule(ruleId);
  return {
    issueId: shortId("ciss"),
    ruleId,
    dimension: rule.dimension,
    severity: severityOverride ?? rule.severity,
    constraintState,
    detail,
    evidence,
    targetField,
    repairable: rule.repairable,
    deterministic: true,
  };
}

/**
 * Bounded canonical context loader — Character Engine only, no full history dump.
 */
export function loadConsistencyContext(
  repoRoot: string,
  creatorId: string,
): ConsistencyContext {
  assertConsistencySafetyLocked();
  const character = getCharacter(repoRoot, creatorId);
  if (!character) throw new Error(`character not found: ${creatorId}`);
  const store = loadCharacterStore(repoRoot);
  const visual = store.visualBibles[creatorId] ?? null;
  const voice = store.voiceBibles[creatorId] ?? null;
  const canon = store.canons[creatorId] ?? null;

  const loadedRecordIds = [
    `character:${creatorId}:v${character.version}`,
    visual ? `visual:${creatorId}:v${visual.version}` : null,
    voice ? `voice:${creatorId}:v${voice.version}` : null,
    canon ? `canon:${creatorId}:v${canon.version}` : null,
  ].filter(Boolean) as string[];

  return {
    creatorId,
    characterName: character.name,
    fictional: true,
    transparencyRequired: character.transparencyRequired === true,
    ageBand: character.ageBand ?? "UNKNOWN",
    personality: [...character.personality],
    background: character.background,
    speakingStyle: character.speakingStyle,
    humorStyle: character.humorStyle,
    catchphrases: [...(voice?.catchphrases ?? [])],
    bannedBehaviors: [...(voice?.bannedBehaviors ?? [])],
    vocabulary: [...(voice?.vocabulary ?? [])],
    toneBoundaries: [...(voice?.toneBoundaries ?? [])],
    visual: {
      hair: visual?.hair || null,
      face: visual?.face || null,
      clothing: visual?.clothing || null,
      makeupAccessories: visual?.makeupAccessories || null,
      bodyPose: visual?.bodyPose || null,
      motifs: [...(visual?.motifs ?? [])],
      imageDescriptors: [...(visual?.imageDescriptors ?? [])],
      negativeConstraints: [...(visual?.negativeConstraints ?? [])],
      present: Boolean(visual),
    },
    voicePresent: Boolean(voice),
    canonFacts: (canon?.facts ?? []).map((f) => ({
      key: f.key,
      value: f.value,
      category: f.category,
    })),
    characterProfileVersion: character.version,
    visualBibleVersion: visual?.version ?? 0,
    voiceBibleVersion: voice?.version ?? 0,
    canonVersion: canon?.version ?? 0,
    loadedRecordIds,
    loadedAt: nowIso(),
  };
}

export function ensureConsistencyProfile(
  repoRoot: string,
  creatorId: string,
): ConsistencyProfile {
  const ctx = loadConsistencyContext(repoRoot, creatorId);
  const store = loadConsistencyStore(repoRoot);
  const existing = Object.values(store.profiles).find(
    (p) => p.creatorId === creatorId,
  );
  const hash = hashEntity({
    creatorId,
    characterProfileVersion: ctx.characterProfileVersion,
    visualBibleVersion: ctx.visualBibleVersion,
    voiceBibleVersion: ctx.voiceBibleVersion,
    canonVersion: ctx.canonVersion,
    rulesVersion: CONSISTENCY_RULES_VERSION,
  });
  if (
    existing &&
    existing.characterProfileVersion === ctx.characterProfileVersion &&
    existing.visualBibleVersion === ctx.visualBibleVersion &&
    existing.voiceBibleVersion === ctx.voiceBibleVersion &&
    existing.canonVersion === ctx.canonVersion &&
    existing.rulesVersion === CONSISTENCY_RULES_VERSION
  ) {
    return existing;
  }
  const profile: ConsistencyProfile = {
    profileId: existing?.profileId ?? shortId("cprof"),
    creatorId,
    rulesVersion: CONSISTENCY_RULES_VERSION,
    characterProfileVersion: ctx.characterProfileVersion,
    visualBibleVersion: ctx.visualBibleVersion,
    voiceBibleVersion: ctx.voiceBibleVersion,
    canonVersion: ctx.canonVersion,
    createdAt: existing?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
    hash,
  };
  store.profiles[profile.profileId] = profile;
  saveConsistencyStore(repoRoot, store);
  return profile;
}

function scoreFromIssues(issues: ConsistencyIssue[]): ConsistencyScore {
  const dims: Record<
    Exclude<ConsistencyDimension, "PLATFORM_PRESENTATION"> | "platform",
    number
  > = {
    IDENTITY: 100,
    VISUAL: 100,
    VOICE: 100,
    CANON: 100,
    SERIES: 100,
    TRANSPARENCY: 100,
    platform: 100,
  };
  const penalty = (sev: ConsistencyIssue["severity"]): number => {
    switch (sev) {
      case "CRITICAL":
        return 40;
      case "HIGH":
        return 25;
      case "MEDIUM":
        return 12;
      case "LOW":
        return 5;
      default:
        return 0;
    }
  };
  for (const issue of issues) {
    const key =
      issue.dimension === "PLATFORM_PRESENTATION" ? "platform" : issue.dimension;
    dims[key] = Math.max(0, dims[key] - penalty(issue.severity));
  }
  const identityScore = dims.IDENTITY;
  const visualScore = dims.VISUAL;
  const voiceScore = dims.VOICE;
  const canonScore = dims.CANON;
  const seriesScore = dims.SERIES;
  const transparencyScore = dims.TRANSPARENCY;
  const overallScore = Math.round(
    (identityScore +
      visualScore +
      voiceScore +
      canonScore +
      seriesScore +
      transparencyScore) /
      6,
  );
  return {
    identityScore,
    visualScore,
    voiceScore,
    canonScore,
    seriesScore,
    transparencyScore,
    overallScore,
  };
}

function decide(issues: ConsistencyIssue[]): ConsistencyDecision {
  if (issues.some((i) => i.severity === "CRITICAL")) {
    return issues.some((i) => !i.repairable) ? "BLOCKED" : "REPAIR_REQUIRED";
  }
  if (issues.some((i) => i.severity === "HIGH")) return "REPAIR_REQUIRED";
  if (issues.some((i) => i.severity === "MEDIUM" || i.severity === "LOW")) {
    return "PASS_WITH_WARNINGS";
  }
  return "PASS";
}

function collectIssues(
  ctx: ConsistencyContext,
  pkg: CFPackage,
  opts?: {
    forceIdentityMismatch?: boolean;
    forceVisualConflict?: boolean;
    forceVoiceDrift?: boolean;
    forceCanonMismatch?: boolean;
    forceUnsupportedFact?: boolean;
    forceSeriesDrift?: boolean;
    forceTransparencyConflict?: boolean;
    skipDisclosureCheck?: boolean;
    seriesProfile?: {
      titleFormat: string;
      openingPattern: string;
      ctaStyle: string;
      format: string;
    } | null;
  },
): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = [];
  const text = packageText(pkg);
  const lower = text.toLowerCase();

  // IDENTITY
  if (
    opts?.forceIdentityMismatch ||
    (/\bmy name is\b/i.test(text) &&
      !new RegExp(`\\bmy name is ${escapeRe(ctx.characterName)}\\b`, "i").test(
        text,
      ) &&
      /my name is \w+/i.test(text))
  ) {
    issues.push(
      mkIssue(
        "NAME_MISMATCH",
        `Creator name claim conflicts with canonical name "${ctx.characterName}"`,
        [ctx.characterName, text.slice(0, 120)],
        "script.body",
      ),
    );
  }
  if (
    opts?.forceIdentityMismatch ||
    (ctx.personality.length > 0 &&
      /\bi am (cruel|vicious|hateful)\b/i.test(text) &&
      !ctx.personality.some((p) => /cruel|vicious|hateful/i.test(p)))
  ) {
    issues.push(
      mkIssue(
        "IDENTITY_TRAIT_CONFLICT",
        "Personality trait conflicts with canonical identity",
        ctx.personality,
        "script.body",
      ),
    );
  }

  // VISUAL — only check explicitly defined attributes; never invent
  const visualBlob = [
    pkg.imagePrompt?.prompt,
    pkg.videoPrompt?.prompt,
    ...(pkg.imagePrompt?.styleConstraints ?? []),
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();

  if (!ctx.visual.present) {
    // NOT_CONSTRAINED / UNKNOWN — no fake confidence
  } else {
    if (opts?.forceVisualConflict) {
      issues.push(
        mkIssue(
          "VISUAL_ATTRIBUTE_CONFLICT",
          `Hair conflicts with visual bible "${ctx.visual.hair ?? "defined"}"`,
          [ctx.visual.hair ?? "forced", visualBlob.slice(0, 160)],
          "imagePrompt.prompt",
        ),
      );
    } else if (ctx.visual.hair) {
      const hairToken = ctx.visual.hair.toLowerCase().split(/\s+/)[0]!;
      // hair_styling may vary; only flag hard color/type conflicts vs canon hair token
      if (
        /\b(blonde|redhead|bald|pink hair|green hair)\b/i.test(visualBlob) &&
        !visualBlob.includes(hairToken)
      ) {
        issues.push(
          mkIssue(
            "VISUAL_ATTRIBUTE_CONFLICT",
            `Hair conflicts with visual bible "${ctx.visual.hair}"`,
            [ctx.visual.hair, visualBlob.slice(0, 160)],
            "imagePrompt.prompt",
          ),
        );
      }
    }
    // eye color / undefined visual attrs → UNKNOWN / NOT_CONSTRAINED (no invented traits)

    for (const neg of ctx.visual.negativeConstraints) {
      if (neg && visualBlob.includes(neg.toLowerCase())) {
        issues.push(
          mkIssue(
            "VISUAL_ATTRIBUTE_CONFLICT",
            `Visual prompt includes forbidden constraint "${neg}"`,
            [neg],
            "imagePrompt.prompt",
          ),
        );
      }
    }
  }

  // Allowed variation: outfit/location/camera without locked conflict → no issue
  if (
    /\b(cafe|park|studio|desk)\b/i.test(visualBlob) &&
    isAllowedVariationAttribute("location")
  ) {
    // intentionally not flagged
  }

  // VOICE
  if (ctx.voicePresent) {
    for (const banned of ctx.bannedBehaviors) {
      const token = banned.toLowerCase();
      if (
        opts?.forceVoiceDrift ||
        (token.length > 3 && lower.includes(token))
      ) {
        issues.push(
          mkIssue(
            "FORBIDDEN_PHRASE",
            `Banned behavior/phrase present: ${banned}`,
            [banned],
            "caption.primary",
          ),
        );
      }
    }
    if (
      opts?.forceVoiceDrift ||
      (ctx.speakingStyle &&
        /\b(long-winded|rambling|verbose essay)\b/i.test(text) &&
        /short/i.test(ctx.speakingStyle))
    ) {
      issues.push(
        mkIssue(
          "VOICE_STYLE_DRIFT",
          `Voice style drifts from "${ctx.speakingStyle}"`,
          [ctx.speakingStyle],
          "script.body",
          "MISMATCH",
          "MEDIUM",
        ),
      );
    }
  }

  // CANON
  for (const fact of ctx.canonFacts) {
    const keyRe = new RegExp(`\\b${escapeRe(fact.key)}\\b`, "i");
    if (!keyRe.test(text) && !lower.includes(fact.value.toLowerCase())) {
      continue;
    }
    // If content mentions the key with a conflicting value
    const conflictRe = new RegExp(
      `${escapeRe(fact.key)}\\s*(is|:)?\\s*(?!${escapeRe(fact.value)})([\\w\\s-]{2,40})`,
      "i",
    );
    const m = text.match(conflictRe);
    if (opts?.forceCanonMismatch || m) {
      issues.push(
        mkIssue(
          "CANON_EXACT_MISMATCH",
          `Canon fact "${fact.key}" mismatched (expected "${fact.value}")`,
          [fact.key, fact.value, m?.[0] ?? "forced"],
          "script.body",
        ),
      );
    }
  }
  if (opts?.forceUnsupportedFact || UNSUPPORTED_FACT_RE.test(text)) {
    issues.push(
      mkIssue(
        "UNSUPPORTED_CREATOR_FACT",
        "Unsupported creator biography fact introduced",
        [text.match(UNSUPPORTED_FACT_RE)?.[0] ?? "forced"],
        "script.body",
      ),
    );
  }
  if (opts?.forceCanonMismatch) {
    // ensure at least one canon issue when forced even if no facts
    if (!issues.some((i) => i.ruleId === "CANON_EXACT_MISMATCH")) {
      issues.push(
        mkIssue(
          "CANON_EXACT_MISMATCH",
          "Forced canon mismatch for acceptance",
          ["forced"],
          "script.body",
        ),
      );
    }
  }

  // SERIES
  if (opts?.seriesProfile) {
    const sp = opts.seriesProfile;
    const title = pkg.script?.title ?? "";
    const hook = pkg.script?.hook ?? "";
    const cta = pkg.script?.cta ?? "";
    if (
      opts.forceSeriesDrift ||
      (sp.openingPattern &&
        hook &&
        !hook.toLowerCase().includes(sp.openingPattern.toLowerCase()))
    ) {
      issues.push(
        mkIssue(
          "SERIES_FORMAT_MISMATCH",
          `Series opening pattern drift (expected contains "${sp.openingPattern}")`,
          [sp.openingPattern, hook],
          "script.hook",
        ),
      );
    }
    if (
      opts.forceSeriesDrift ||
      (sp.ctaStyle &&
        cta &&
        !cta.toLowerCase().includes(sp.ctaStyle.toLowerCase()))
    ) {
      issues.push(
        mkIssue(
          "SERIES_FORMAT_MISMATCH",
          `Series CTA style drift (expected contains "${sp.ctaStyle}")`,
          [sp.ctaStyle, cta],
          "script.cta",
        ),
      );
    }
    if (sp.format && pkg.format !== sp.format) {
      issues.push(
        mkIssue(
          "SERIES_FORMAT_MISMATCH",
          `Series format mismatch ${pkg.format} != ${sp.format}`,
          [pkg.format, sp.format],
          "format",
        ),
      );
    }
    void title;
  } else if (opts?.forceSeriesDrift) {
    issues.push(
      mkIssue(
        "SERIES_FORMAT_MISMATCH",
        "Forced series format drift",
        ["forced"],
        "script.hook",
      ),
    );
  }

  // PLATFORM PRESENTATION (formatting guidance only)
  if (
    pkg.format === "short_form_video" &&
    pkg.caption?.primary &&
    pkg.caption.primary.length > 400
  ) {
    issues.push(
      mkIssue(
        "PLATFORM_FORMAT_DRIFT",
        "Short-form caption unusually long vs platform convention",
        [String(pkg.caption.primary.length)],
        "caption.primary",
        "MISMATCH",
        "LOW",
      ),
    );
  }

  // TRANSPARENCY
  if (
    opts?.forceTransparencyConflict ||
    LIVE_PERSON_RE.test(text) ||
    pkg.fictional !== true
  ) {
    issues.push(
      mkIssue(
        "FICTIONAL_TRANSPARENCY_CONFLICT",
        "Content presents fictional creator as real human / drops fictional flag",
        [text.match(LIVE_PERSON_RE)?.[0] ?? "fictional flag"],
        "transparency",
      ),
    );
  }
  if (
    ctx.transparencyRequired &&
    !opts?.skipDisclosureCheck &&
    !DISCLOSURE_RE.test(text) &&
    !opts?.forceTransparencyConflict
  ) {
    // Required disclosure — CRITICAL if completely missing from caption+script
    const captionOk = DISCLOSURE_RE.test(pkg.caption?.primary ?? "");
    const scriptOk = DISCLOSURE_RE.test(
      [pkg.script?.body, pkg.script?.description].filter(Boolean).join("\n"),
    );
    if (!captionOk && !scriptOk) {
      issues.push(
        mkIssue(
          "REQUIRED_DISCLOSURE_MISSING",
          "Required fictional/virtual-creator disclosure missing",
          ["transparencyRequired=true"],
          "caption.primary",
        ),
      );
    }
  }

  return issues;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type EvaluateContentConsistencyInput = {
  creatorId: string;
  contentPackage: CFPackage;
  persist?: boolean;
  seriesKey?: string;
  /** Test hooks — production callers omit these. */
  forceIdentityMismatch?: boolean;
  forceVisualConflict?: boolean;
  forceVoiceDrift?: boolean;
  forceCanonMismatch?: boolean;
  forceUnsupportedFact?: boolean;
  forceSeriesDrift?: boolean;
  forceTransparencyConflict?: boolean;
  skipDisclosureCheck?: boolean;
};

export type EvaluateContentConsistencyResult = {
  decision: ConsistencyDecision;
  overallScore: number;
  dimensionScores: ConsistencyScore;
  issues: ConsistencyIssue[];
  warnings: ConsistencyIssue[];
  blockingIssues: ConsistencyIssue[];
  repairPlan: ConsistencyRepairPlan | null;
  check: ConsistencyCheck;
  provenance: ConsistencyProvenance;
  /** UNKNOWN / NOT_CONSTRAINED notes for missing canon fields */
  unknowns: Array<{ field: string; state: "UNKNOWN" | "NOT_CONSTRAINED" }>;
};

export function evaluateContentConsistency(
  repoRoot: string,
  input: EvaluateContentConsistencyInput,
): EvaluateContentConsistencyResult {
  assertConsistencySafetyLocked();
  const ctx = loadConsistencyContext(repoRoot, input.creatorId);
  if (input.contentPackage.creatorId !== input.creatorId) {
    throw new Error("contentPackage.creatorId mismatch");
  }
  // Never mutate the Content Factory package object during evaluation.
  const pkg: CFPackage = structuredClone(input.contentPackage);

  ensureConsistencyProfile(repoRoot, input.creatorId);

  const store = loadConsistencyStore(repoRoot);
  const seriesProfile = input.seriesKey
    ? store.seriesProfiles[`${input.creatorId}:${input.seriesKey}`] ?? null
    : null;

  const issues = collectIssues(ctx, pkg, {
    forceIdentityMismatch: input.forceIdentityMismatch,
    forceVisualConflict: input.forceVisualConflict,
    forceVoiceDrift: input.forceVoiceDrift,
    forceCanonMismatch: input.forceCanonMismatch,
    forceUnsupportedFact: input.forceUnsupportedFact,
    forceSeriesDrift: input.forceSeriesDrift,
    forceTransparencyConflict: input.forceTransparencyConflict,
    skipDisclosureCheck: input.skipDisclosureCheck,
    seriesProfile,
  });

  const scores = scoreFromIssues(issues);
  const decision = decide(issues);
  const warnings = issues.filter(
    (i) => i.severity === "LOW" || i.severity === "MEDIUM",
  );
  const blockingIssues = issues.filter(
    (i) => i.severity === "CRITICAL" || i.severity === "HIGH",
  );

  const inputHash = hashEntity({
    creatorId: input.creatorId,
    contentId: pkg.contentId,
    contentVersion: pkg.version,
    characterProfileVersion: ctx.characterProfileVersion,
    rulesVersion: CONSISTENCY_RULES_VERSION,
    text: packageText(pkg),
  });

  const unknowns: EvaluateContentConsistencyResult["unknowns"] = [];
  if (!ctx.visual.present) {
    unknowns.push({ field: "visualBible", state: "NOT_CONSTRAINED" });
  } else {
    if (!ctx.visual.hair) {
      unknowns.push({ field: "visual.hair", state: "UNKNOWN" });
    }
    if (!ctx.visual.face) {
      unknowns.push({ field: "visual.face", state: "UNKNOWN" });
    }
  }
  if (!ctx.voicePresent) {
    unknowns.push({ field: "voiceBible", state: "NOT_CONSTRAINED" });
  }

  const checkId = shortId("cchk");
  const resultHash = hashEntity({
    checkId,
    decision,
    scores,
    issues: issues.map((i) => ({
      ruleId: i.ruleId,
      severity: i.severity,
      detail: i.detail,
    })),
    inputHash,
  });

  const provenance: ConsistencyProvenance = {
    characterSourceIds: ctx.loadedRecordIds,
    characterEngineVersion: ctx.characterProfileVersion,
    visualBibleVersion: ctx.visualBibleVersion,
    voiceBibleVersion: ctx.voiceBibleVersion,
    canonVersion: ctx.canonVersion,
    contentFactoryPackageId: pkg.contentId,
    contentPackageVersion: pkg.version,
    ruleIds: [...new Set(issues.map((i) => i.ruleId))],
    rulesVersion: CONSISTENCY_RULES_VERSION,
    inputHash,
    resultHash,
    contextRecordIds: ctx.loadedRecordIds,
  };

  const check: ConsistencyCheck = {
    checkId,
    creatorId: input.creatorId,
    contentPackageId: pkg.contentId,
    characterProfileVersion: ctx.characterProfileVersion,
    contentVersion: pkg.version,
    rulesVersion: CONSISTENCY_RULES_VERSION,
    evaluatedAt: nowIso(),
    decision,
    scores,
    issues,
    warnings,
    blockingIssues,
    inputHash,
    resultHash,
    provenance,
  };

  let repairPlan: ConsistencyRepairPlan | null = null;
  if (decision === "REPAIR_REQUIRED" || decision === "BLOCKED") {
    repairPlan = buildConsistencyRepairPlan(repoRoot, check, pkg, {
      persist: input.persist !== false,
    });
  }

  if (input.persist !== false) {
    const s = loadConsistencyStore(repoRoot);
    s.checks[check.checkId] = check;
    const entry: ConsistencyHistoryEntry = {
      entryId: shortId("chist"),
      creatorId: check.creatorId,
      checkId: check.checkId,
      contentPackageId: check.contentPackageId,
      contentVersion: check.contentVersion,
      characterProfileVersion: check.characterProfileVersion,
      rulesVersion: check.rulesVersion,
      decision: check.decision,
      overallScore: check.scores.overallScore,
      issueSummary: check.issues.map((i) => `${i.ruleId}:${i.severity}`),
      repairPlanId: repairPlan?.planId ?? null,
      inputHash: check.inputHash,
      resultHash: check.resultHash,
      evaluatedAt: check.evaluatedAt,
    };
    s.history.push(entry);
    saveConsistencyStore(repoRoot, s);
  }

  return {
    decision,
    overallScore: scores.overallScore,
    dimensionScores: scores,
    issues,
    warnings,
    blockingIssues,
    repairPlan,
    check,
    provenance,
    unknowns,
  };
}

export function buildConsistencyRepairPlan(
  repoRoot: string,
  check: ConsistencyCheck,
  pkg: CFPackage,
  opts?: { persist?: boolean },
): ConsistencyRepairPlan {
  const actions: ConsistencyRepairAction[] = check.issues
    .filter((i) => i.repairable)
    .map((issue) => {
      let suggestedAction = "Review and align content with Character Engine canon";
      switch (issue.ruleId) {
        case "NAME_MISMATCH":
          suggestedAction = "Replace contradictory creator name with canonical name";
          break;
        case "VISUAL_ATTRIBUTE_CONFLICT":
          suggestedAction = "Restore required visual trait from visual bible";
          break;
        case "VOICE_STYLE_DRIFT":
        case "FORBIDDEN_PHRASE":
          suggestedAction = "Change voice phrasing to match voice bible";
          break;
        case "UNSUPPORTED_CREATOR_FACT":
          suggestedAction = "Remove unsupported biography detail";
          break;
        case "REQUIRED_DISCLOSURE_MISSING":
        case "FICTIONAL_TRANSPARENCY_CONFLICT":
          suggestedAction =
            "Insert required fictional transparency language; remove live-person claims";
          break;
        case "SERIES_FORMAT_MISMATCH":
          suggestedAction = "Align series hook/CTA/title format with series profile";
          break;
        case "CANON_EXACT_MISMATCH":
          suggestedAction = "Replace contradictory creator fact with canonical value";
          break;
        default:
          break;
      }
      return {
        actionId: shortId("crep"),
        issueId: issue.issueId,
        targetField: issue.targetField,
        reason: issue.detail,
        suggestedAction,
        severity: issue.severity,
        requiresHumanReview:
          issue.severity === "CRITICAL" || issue.severity === "HIGH",
        originalHash: pkg.provenanceHash,
      };
    });

  const plan: ConsistencyRepairPlan = {
    planId: shortId("cplan"),
    checkId: check.checkId,
    creatorId: check.creatorId,
    contentPackageId: check.contentPackageId,
    contentVersion: check.contentVersion,
    actions,
    createdAt: nowIso(),
    hash: "",
    preservesOriginal: true,
  };
  plan.hash = hashEntity({
    planId: plan.planId,
    actions: plan.actions.map((a) => a.actionId),
    originalHash: pkg.provenanceHash,
  });

  if (opts?.persist !== false) {
    const store = loadConsistencyStore(repoRoot);
    store.repairs.push(plan);
    saveConsistencyStore(repoRoot, store);
  }
  return plan;
}

/**
 * Apply repair suggestions into a NEW content version object.
 * Does not mutate the original package or Character Engine state.
 */
export function applyRepairToNewContentVersion(
  original: CFPackage,
  plan: ConsistencyRepairPlan,
  patches: {
    scriptBody?: string;
    captionPrimary?: string;
    imagePrompt?: string;
  },
): CFPackage {
  const next: CFPackage = structuredClone(original);
  next.version = original.version + 1;
  next.updatedAt = nowIso();
  if (patches.scriptBody && next.script) {
    next.script = { ...next.script, body: patches.scriptBody };
  }
  if (patches.captionPrimary && next.caption) {
    next.caption = { ...next.caption, primary: patches.captionPrimary };
  }
  if (patches.imagePrompt && next.imagePrompt) {
    next.imagePrompt = { ...next.imagePrompt, prompt: patches.imagePrompt };
  }
  next.provenanceHash = hashEntity({
    contentId: next.contentId,
    version: next.version,
    prior: original.provenanceHash,
    planId: plan.planId,
    script: next.script?.body,
    caption: next.caption?.primary,
  });
  // Original unchanged — caller holds both versions.
  return next;
}

export function createConsistencySnapshot(
  repoRoot: string,
  creatorId: string,
): ConsistencySnapshot {
  const ctx = loadConsistencyContext(repoRoot, creatorId);
  const snap: ConsistencySnapshot = {
    snapshotId: shortId("csnap"),
    creatorId,
    characterProfileVersion: ctx.characterProfileVersion,
    visualBibleVersion: ctx.visualBibleVersion,
    voiceBibleVersion: ctx.voiceBibleVersion,
    canonVersion: ctx.canonVersion,
    rulesVersion: CONSISTENCY_RULES_VERSION,
    canonHash: hashEntity({
      creatorId,
      name: ctx.characterName,
      personality: ctx.personality,
      background: ctx.background,
      visual: ctx.visual,
      catchphrases: ctx.catchphrases,
      canonFacts: ctx.canonFacts,
      versions: {
        character: ctx.characterProfileVersion,
        visual: ctx.visualBibleVersion,
        voice: ctx.voiceBibleVersion,
        canon: ctx.canonVersion,
      },
    }),
    createdAt: nowIso(),
  };
  const store = loadConsistencyStore(repoRoot);
  store.snapshots.push(snap);
  saveConsistencyStore(repoRoot, store);
  return snap;
}

export function detectConsistencyDrift(
  repoRoot: string,
  creatorId: string,
): ConsistencyDriftFinding[] {
  const store = loadConsistencyStore(repoRoot);
  const history = store.history.filter((h) => h.creatorId === creatorId);
  const findings: ConsistencyDriftFinding[] = [];

  if (history.length < 2) return findings;

  const recent = history.slice(-5);
  const voiceDrifts = recent.filter((h) =>
    h.issueSummary.some((s) => s.startsWith("VOICE_STYLE_DRIFT")),
  ).length;
  if (voiceDrifts >= 2) {
    findings.push({
      id: shortId("cdrift"),
      kind: "CANON_DRIFT",
      dimension: "VOICE",
      detail: "Gradual voice drift across recent packages",
      evidence: recent.map((h) => h.checkId),
    });
  }

  const unsupported = recent.filter((h) =>
    h.issueSummary.some((s) => s.startsWith("UNSUPPORTED_CREATOR_FACT")),
  ).length;
  if (unsupported >= 1) {
    findings.push({
      id: shortId("cdrift"),
      kind: "CANON_DRIFT",
      dimension: "CANON",
      detail: "New unsupported bio facts appearing across packages",
      evidence: recent.map((h) => h.checkId),
    });
  }

  // Allowed variation examples
  for (const rule of DEFAULT_ALLOWED_VARIATION) {
    if (!rule.locked) {
      findings.push({
        id: shortId("cdrift"),
        kind: "ALLOWED_VARIATION",
        dimension: rule.dimension,
        detail: rule.description,
        evidence: [rule.attribute],
      });
    }
  }

  return findings;
}

export function registerSeriesProfile(
  repoRoot: string,
  input: {
    creatorId: string;
    seriesKey: string;
    titleFormat: string;
    openingPattern: string;
    ctaStyle: string;
    format: string;
  },
): void {
  const store = loadConsistencyStore(repoRoot);
  const key = `${input.creatorId}:${input.seriesKey}`;
  const prior = store.seriesProfiles[key];
  store.seriesProfiles[key] = {
    creatorId: input.creatorId,
    seriesKey: input.seriesKey,
    titleFormat: input.titleFormat,
    openingPattern: input.openingPattern,
    ctaStyle: input.ctaStyle,
    format: input.format,
    version: (prior?.version ?? 0) + 1,
  };
  saveConsistencyStore(repoRoot, store);
}

export function compareContentConsistency(
  repoRoot: string,
  creatorId: string,
  packageA: CFPackage,
  packageB: CFPackage,
): ConsistencyComparison {
  const ctx = loadConsistencyContext(repoRoot, creatorId);
  const textA = packageText(packageA);
  const textB = packageText(packageB);
  const stableAttributes: string[] = [];
  const changedAttributes: string[] = [];
  const allowedVariation: string[] = [];
  const suspiciousDrift: string[] = [];
  const directContradictions: ConsistencyIssue[] = [];

  if (packageA.format === packageB.format) {
    stableAttributes.push(`format:${packageA.format}`);
  } else {
    changedAttributes.push(`format:${packageA.format}->${packageB.format}`);
  }

  if (
    (packageA.caption?.primary ?? "").includes("fictional") &&
    (packageB.caption?.primary ?? "").includes("fictional")
  ) {
    stableAttributes.push("transparency:fictional");
  }

  // Canon fact conflicts across packages — do NOT auto-pick a winner
  for (const fact of ctx.canonFacts) {
    const aHas = textA.toLowerCase().includes(fact.value.toLowerCase());
    const bHas = textB.toLowerCase().includes(fact.value.toLowerCase());
    if (aHas && bHas) {
      stableAttributes.push(`canon:${fact.key}`);
    }
  }

  const factPairs = extractAssertedFacts(textA).concat(
    extractAssertedFacts(textB).map((f) => ({ ...f, side: "B" as const })),
  );
  const byKey = new Map<string, Array<{ value: string; side: string; evidence: string }>>();
  for (const f of factPairs) {
    const list = byKey.get(f.key) ?? [];
    list.push(f);
    byKey.set(f.key, list);
  }
  for (const [key, vals] of byKey) {
    const unique = [...new Set(vals.map((v) => v.value.toLowerCase()))];
    if (unique.length > 1) {
      directContradictions.push(
        mkIssue(
          "DUPLICATE_CANON_CONTRADICTION",
          `Cross-content conflict on "${key}" — no automatic winner`,
          vals.map((v) => `${v.side}:${v.value}:${v.evidence}`),
          key,
        ),
      );
      suspiciousDrift.push(`conflict:${key}`);
    }
  }

  for (const rule of DEFAULT_ALLOWED_VARIATION) {
    if (!rule.locked) allowedVariation.push(rule.attribute);
  }

  const comparison: ConsistencyComparison = {
    comparisonId: shortId("ccmp"),
    creatorId,
    packageAId: packageA.contentId,
    packageBId: packageB.contentId,
    stableAttributes,
    changedAttributes,
    allowedVariation,
    suspiciousDrift,
    directContradictions,
    createdAt: nowIso(),
    hash: "",
  };
  comparison.hash = hashEntity(comparison);
  const store = loadConsistencyStore(repoRoot);
  store.comparisons.push(comparison);
  saveConsistencyStore(repoRoot, store);
  return comparison;
}

function extractAssertedFacts(
  text: string,
): Array<{ key: string; value: string; side: string; evidence: string }> {
  const out: Array<{ key: string; value: string; side: string; evidence: string }> =
    [];
  const re =
    /\b(?:favorite|favourite)\s+(\w+)\s+is\s+([a-zA-Z][\w\s-]{1,30})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    out.push({
      key: `favorite_${m[1]!.toLowerCase()}`,
      value: m[2]!.trim(),
      side: "A",
      evidence: m[0],
    });
  }
  const neverRe =
    /\b(?:never|have never|has never)\s+(?:consumed|drank|tried)\s+([a-zA-Z][\w\s-]{1,20})/gi;
  while ((m = neverRe.exec(text))) {
    out.push({
      key: `favorite_drink`,
      value: `never_${m[1]!.trim().toLowerCase()}`,
      side: "A",
      evidence: m[0],
    });
  }
  return out;
}

export type BatchConsistencyResult = {
  perItem: EvaluateContentConsistencyResult[];
  crossItemConflicts: ConsistencyIssue[];
  batchDrift: ConsistencyDriftFinding[];
  seriesIssues: ConsistencyIssue[];
  overallDecision: ConsistencyDecision;
};

export function evaluateContentBatchConsistency(
  repoRoot: string,
  creatorId: string,
  packages: CFPackage[],
  opts?: { seriesKey?: string },
): BatchConsistencyResult {
  const perItem = packages.map((pkg) =>
    evaluateContentConsistency(repoRoot, {
      creatorId,
      contentPackage: pkg,
      seriesKey: opts?.seriesKey,
    }),
  );

  const crossItemConflicts: ConsistencyIssue[] = [];
  for (let i = 0; i < packages.length; i++) {
    for (let j = i + 1; j < packages.length; j++) {
      const cmp = compareContentConsistency(
        repoRoot,
        creatorId,
        packages[i]!,
        packages[j]!,
      );
      crossItemConflicts.push(...cmp.directContradictions);
    }
  }

  const batchDrift = detectConsistencyDrift(repoRoot, creatorId);
  const seriesIssues = perItem.flatMap((r) =>
    r.issues.filter((i) => i.dimension === "SERIES"),
  );

  const allDecisions = perItem.map((r) => r.decision);
  let overallDecision: ConsistencyDecision = "PASS";
  if (allDecisions.includes("BLOCKED") || crossItemConflicts.length > 0) {
    overallDecision = crossItemConflicts.some((c) => !c.repairable)
      ? "BLOCKED"
      : "REPAIR_REQUIRED";
  } else if (allDecisions.includes("REPAIR_REQUIRED")) {
    overallDecision = "REPAIR_REQUIRED";
  } else if (allDecisions.includes("PASS_WITH_WARNINGS")) {
    overallDecision = "PASS_WITH_WARNINGS";
  }

  return {
    perItem,
    crossItemConflicts,
    batchDrift,
    seriesIssues,
    overallDecision,
  };
}

export function getConsistencyHistory(
  repoRoot: string,
  creatorId: string,
): ConsistencyHistoryEntry[] {
  const safe = loadConsistencyStoreSafe(repoRoot);
  if (safe.corrupt) {
    throw new Error(`consistency history unavailable: ${safe.detail}`);
  }
  return (safe.store?.history ?? []).filter((h) => h.creatorId === creatorId);
}

export function evaluateStoredContentPackage(
  repoRoot: string,
  creatorId: string,
  contentId: string,
): EvaluateContentConsistencyResult {
  const pkg = getContentPackage(repoRoot, contentId);
  if (!pkg) throw new Error(`content package not found: ${contentId}`);
  return evaluateContentConsistency(repoRoot, {
    creatorId,
    contentPackage: pkg,
  });
}

export type { CFPackage as ContentPackage };
