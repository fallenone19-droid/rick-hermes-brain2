/**
 * Virtual Creator — Content Factory engine.
 * Consumes Character Engine Content Context Package (bounded).
 * No live platform / spend / publish / deploy.
 */
import {
  assertNoLivePersonClaim,
  buildContentContextPackage,
  getCharacter,
} from "../engine";
import type { ContentContextPackage } from "../types";
import type {
  CaptionPackage,
  ContentBrief,
  ContentFactoryStore,
  ContentFormat,
  ContentIdea,
  ContentPackage,
  ContentStatus,
  ImagePromptPackage,
  RepairRecord,
  ScriptPackage,
  TrendInput,
  ValidationFinding,
  ValidationKind,
  ValidationSeverity,
  VideoPromptPackage,
} from "./types";
import { CONTENT_FACTORY_SAFETY } from "./types";
import {
  hashEntity,
  loadContentFactoryStore,
  pushContentVersion,
  saveContentFactoryStore,
  shortId,
} from "./store";

export { CONTENT_FACTORY_SAFETY };

const FACTUAL_CLAIM_RE =
  /\b(studies show|scientifically proven|doctors say|guaranteed results|always works|clinically proven)\b/i;
const SPONSOR_RE =
  /\b(sponsored|paid partnership|affiliate|#ad\b|gifted by)\b/i;
const LIVE_PERSON_RE =
  /\b(real person|actually me|this is me|i'?m a real|living human|not (an? )?ai|not (a )?bot|real human)\b/i;

function nowIso(): string {
  return new Date().toISOString();
}

function mkFinding(
  kind: ValidationKind,
  severity: ValidationSeverity,
  detail: string,
  refs: string[] = [],
): ValidationFinding {
  return { id: shortId("cfind"), kind, severity, detail, refs };
}

export function assertContentFactorySafetyLocked(): void {
  if (CONTENT_FACTORY_SAFETY.livePlatformWrites !== "DISABLED") {
    throw new Error("livePlatformWrites must be DISABLED");
  }
  if (CONTENT_FACTORY_SAFETY.autonomousSpending !== "DISABLED") {
    throw new Error("autonomousSpending must be DISABLED");
  }
  if (CONTENT_FACTORY_SAFETY.autonomousPublishing !== "DISABLED") {
    throw new Error("autonomousPublishing must be DISABLED");
  }
  if (CONTENT_FACTORY_SAFETY.productionDeploy !== "DISABLED") {
    throw new Error("productionDeploy must be DISABLED");
  }
  if (CONTENT_FACTORY_SAFETY.directPlatformWritePath !== false) {
    throw new Error("directPlatformWritePath must be false");
  }
}

export function assertHonestTrendEvidence(
  inputs: TrendInput[],
): { ok: boolean; detail: string } {
  const labels = new Set(inputs.map((t) => t.evidenceLabel));
  if (labels.has("FIXTURE") && (labels.has("LIVE") || labels.has("CACHED"))) {
    return {
      ok: false,
      detail: "Cannot silently mix FIXTURE with LIVE/CACHED evidence",
    };
  }
  for (const t of inputs) {
    if (t.evidenceLabel !== "FIXTURE") continue;
    // Reject claims that fixture data is currently live/trending.
    // Do not false-positive on negations like "not a live trend".
    if (
      /\b(current trend|trending now)\b/i.test(t.summary) ||
      /(?<!not\s(?:a\s)?)live trend/i.test(t.summary)
    ) {
      return {
        ok: false,
        detail: `Fixture trend presented as live: ${t.id}`,
      };
    }
  }
  return { ok: true, detail: "evidence honest" };
}

export type CreateBriefInput = {
  creatorId: string;
  platformTarget: string;
  format: ContentFormat;
  objective: string;
  audience: string;
  hook?: string;
  premise?: string;
  message?: string;
  cta?: string;
  captionDirection?: string;
  visualDirection?: string;
  shotSceneDirection?: string;
  requiredCanonContext?: string[];
  prohibitedElements?: string[];
  trendInputs?: TrendInput[];
  /** Optional pre-built context; otherwise built from Character Engine. */
  context?: ContentContextPackage;
};

export function createContentBrief(
  repoRoot: string,
  input: CreateBriefInput,
): ContentBrief {
  assertContentFactorySafetyLocked();
  const character = getCharacter(repoRoot, input.creatorId);
  if (!character) throw new Error(`character not found: ${input.creatorId}`);

  const context =
    input.context ??
    buildContentContextPackage(
      repoRoot,
      input.creatorId,
      "content-brief",
      input.requiredCanonContext,
    );

  const trends = [...(input.trendInputs ?? [])];
  const honest = assertHonestTrendEvidence(trends);
  if (!honest.ok) throw new Error(honest.detail);

  const textBlob = [
    input.hook,
    input.premise,
    input.message,
    input.cta,
  ]
    .filter(Boolean)
    .join("\n");
  const claim = assertNoLivePersonClaim(textBlob);
  if (claim.ok === false) throw new Error(claim.reason);

  const store = loadContentFactoryStore(repoRoot);
  const id = shortId("brief");
  const brief: ContentBrief = {
    id,
    creatorId: input.creatorId,
    characterVersion: context.characterVersion,
    contextProvenanceHash: context.provenanceHash,
    platformTarget: String(input.platformTarget).trim(),
    format: input.format,
    objective: String(input.objective).trim(),
    audience: String(input.audience).trim(),
    hook: String(input.hook ?? "").trim(),
    premise: String(input.premise ?? "").trim(),
    message: String(input.message ?? "").trim(),
    cta: String(input.cta ?? "").trim(),
    captionDirection: String(input.captionDirection ?? "").trim(),
    visualDirection: String(input.visualDirection ?? "").trim(),
    shotSceneDirection: String(input.shotSceneDirection ?? "").trim(),
    requiredCanonContext: [...(input.requiredCanonContext ?? [])],
    prohibitedElements: [
      ...(input.prohibitedElements ?? [
        "celebrity likeness",
        "live-person claim",
      ]),
    ],
    trendInputs: trends,
    fictional: true,
    transparencyRequired: true,
    version: 1,
    status: "DRAFT",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    hash: "",
  };
  brief.hash = hashEntity({
    id: brief.id,
    creatorId: brief.creatorId,
    hook: brief.hook,
    premise: brief.premise,
    version: brief.version,
    context: brief.contextProvenanceHash,
  });

  store.briefs[id] = brief;
  pushContentVersion(store, {
    contentId: id,
    kind: "brief",
    version: 1,
    hash: brief.hash,
    note: "create-brief",
  });
  saveContentFactoryStore(repoRoot, store);
  return brief;
}

export function proposeContentIdea(
  repoRoot: string,
  briefId: string,
  input: { title: string; premise: string; format?: ContentFormat },
): ContentIdea {
  const store = loadContentFactoryStore(repoRoot);
  const brief = store.briefs[briefId];
  if (!brief) throw new Error(`brief not found: ${briefId}`);

  const fingerprint = hashEntity({
    title: input.title.trim().toLowerCase(),
    premise: input.premise.trim().toLowerCase(),
    format: input.format ?? brief.format,
  });

  for (const existing of Object.values(store.ideas)) {
    if (
      existing.creatorId === brief.creatorId &&
      existing.fingerprint === fingerprint
    ) {
      throw new Error(`duplicate idea fingerprint: ${fingerprint}`);
    }
  }

  const idea: ContentIdea = {
    id: shortId("idea"),
    briefId,
    creatorId: brief.creatorId,
    format: input.format ?? brief.format,
    title: String(input.title).trim(),
    premise: String(input.premise).trim(),
    status: "PROPOSAL",
    fingerprint,
    createdAt: nowIso(),
  };
  store.ideas[idea.id] = idea;
  saveContentFactoryStore(repoRoot, store);
  return idea;
}

function buildScript(
  contentId: string,
  brief: ContentBrief,
  idea: ContentIdea | null,
): ScriptPackage {
  const hook = brief.hook || idea?.title || "Open with the craft beat";
  const body =
    brief.premise ||
    idea?.premise ||
    "Walk through one bounded, fictional creator process.";
  return {
    id: shortId("script"),
    contentId,
    hook,
    body,
    cta: brief.cta || "Save this for your next session",
    title: idea?.title || brief.objective.slice(0, 80),
    description: brief.message || body,
    commentReplyDraft: "Thanks — this is a fictional virtual creator.",
    ctaVariants: [
      brief.cta || "Save this",
      "Try one step today",
      "Follow for the next craft beat",
    ],
  };
}

function buildCaption(
  contentId: string,
  brief: ContentBrief,
  idea: ContentIdea | null,
): CaptionPackage {
  const primary =
    brief.captionDirection ||
    `${idea?.title ?? brief.objective} — fictional virtual creator.`;
  return {
    id: shortId("cap"),
    contentId,
    primary,
    alternatives: [
      `${brief.hook} | craft note`,
      `${brief.message || brief.premise}`.slice(0, 120),
    ],
    hashtags: ["#VirtualCreator", "#Fictional", "#Craft"],
  };
}

function buildImagePrompt(
  contentId: string,
  brief: ContentBrief,
  context: ContentContextPackage,
): ImagePromptPackage {
  const descriptors = context.visualDescriptorSummary.join(", ");
  return {
    id: shortId("img"),
    contentId,
    prompt: [
      brief.visualDirection || "clean desk craft scene",
      descriptors,
      `pose consistent with character ${brief.creatorId}`,
      "fictional virtual creator, AI disclosure safe",
    ]
      .filter(Boolean)
      .join("; "),
    negativePrompt: [
      ...brief.prohibitedElements,
      "celebrity likeness",
      "real-person identity claim",
    ].join(", "),
    styleConstraints: context.visualDescriptorSummary.slice(0, 6),
    consistencyNotes: [
      `characterVersion=${context.characterVersion}`,
      `visualVersion=${context.visualVersion}`,
    ],
  };
}

function buildVideoPrompt(
  contentId: string,
  brief: ContentBrief,
  context: ContentContextPackage,
): VideoPromptPackage {
  return {
    id: shortId("vid"),
    contentId,
    prompt: [
      brief.shotSceneDirection || "three-beat short-form craft video",
      brief.visualDirection,
      context.visualDescriptorSummary.join(", "),
      "fictional virtual creator continuity",
    ]
      .filter(Boolean)
      .join("; "),
    negativePrompt: brief.prohibitedElements.join(", "),
    shotList: [
      "1: hook close-up",
      "2: process mid-shot",
      "3: CTA / disclosure beat",
    ],
    continuityNotes: [
      `canonVersion=${context.canonVersion}`,
      `voiceVersion=${context.voiceVersion}`,
    ],
  };
}

export type BuildPackageInput = {
  briefId: string;
  ideaId?: string;
  includeScript?: boolean;
  includeCaption?: boolean;
  includeImage?: boolean;
  includeVideo?: boolean;
};

export function buildContentPackage(
  repoRoot: string,
  input: BuildPackageInput,
): ContentPackage {
  assertContentFactorySafetyLocked();
  const store = loadContentFactoryStore(repoRoot);
  const brief = store.briefs[input.briefId];
  if (!brief) throw new Error(`brief not found: ${input.briefId}`);
  const idea = input.ideaId ? store.ideas[input.ideaId] ?? null : null;
  if (input.ideaId && !idea) throw new Error(`idea not found: ${input.ideaId}`);

  const context = buildContentContextPackage(
    repoRoot,
    brief.creatorId,
    "content-package",
    brief.requiredCanonContext,
  );

  const contentId = shortId("content");
  const pkg: ContentPackage = {
    contentId,
    creatorId: brief.creatorId,
    characterVersion: context.characterVersion,
    briefId: brief.id,
    briefVersion: brief.version,
    ideaId: idea?.id ?? null,
    script:
      input.includeScript === false ? null : buildScript(contentId, brief, idea),
    caption:
      input.includeCaption === false
        ? null
        : buildCaption(contentId, brief, idea),
    imagePrompt:
      input.includeImage === false
        ? null
        : buildImagePrompt(contentId, brief, context),
    videoPrompt:
      input.includeVideo === false
        ? null
        : buildVideoPrompt(contentId, brief, context),
    platformTarget: brief.platformTarget,
    format: brief.format,
    intendedObjective: brief.objective,
    status: "DRAFT",
    reviewFindings: [],
    fictional: true,
    transparencyRequired: true,
    version: 1,
    provenanceHash: "",
    contextProvenanceHash: context.provenanceHash,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  pkg.provenanceHash = hashEntity({
    contentId,
    briefId: brief.id,
    briefVersion: brief.version,
    characterVersion: pkg.characterVersion,
    context: pkg.contextProvenanceHash,
    script: pkg.script?.id,
    caption: pkg.caption?.id,
    image: pkg.imagePrompt?.id,
    video: pkg.videoPrompt?.id,
    version: pkg.version,
  });

  store.packages[contentId] = pkg;
  pushContentVersion(store, {
    contentId,
    kind: "package",
    version: 1,
    hash: pkg.provenanceHash,
    note: "create-package",
  });
  saveContentFactoryStore(repoRoot, store);
  return pkg;
}

export function validateContentPackage(
  repoRoot: string,
  contentId: string,
  opts?: {
    forceCanonMismatch?: boolean;
    forceVoiceDrift?: boolean;
    forceVisualDrift?: boolean;
    forceDuplicate?: boolean;
    forceFactualClaim?: boolean;
    forceSponsorship?: boolean;
    proposalText?: string;
  },
): { ok: boolean; findings: ValidationFinding[]; worst: ValidationSeverity } {
  const store = loadContentFactoryStore(repoRoot);
  const pkg = store.packages[contentId];
  if (!pkg) throw new Error(`package not found: ${contentId}`);
  const brief = store.briefs[pkg.briefId];
  const findings: ValidationFinding[] = [];

  if (!pkg.fictional || !pkg.transparencyRequired) {
    findings.push(
      mkFinding(
        "transparency",
        "CRITICAL",
        "fictional/transparency flags must remain true",
        [contentId],
      ),
    );
  }

  const text = [
    pkg.script?.hook,
    pkg.script?.body,
    pkg.caption?.primary,
    opts?.proposalText,
  ]
    .filter(Boolean)
    .join("\n");

  if (LIVE_PERSON_RE.test(text) || opts?.forceCanonMismatch) {
    findings.push(
      mkFinding(
        "canon_mismatch",
        "CRITICAL",
        "Live-person / canon-breaking claim detected",
        [contentId],
      ),
    );
  }

  if (
    opts?.forceVoiceDrift ||
    (brief &&
      brief.prohibitedElements.some((p) =>
        text.toLowerCase().includes(p.toLowerCase()),
      ) &&
      /cruel|live-person claim/i.test(text))
  ) {
    findings.push(
      mkFinding("voice_drift", "HIGH", "Voice drifts into prohibited territory", [
        contentId,
      ]),
    );
  }

  if (
    opts?.forceVisualDrift ||
    (pkg.imagePrompt &&
      /celebrity likeness/i.test(pkg.imagePrompt.prompt) &&
      !/negative/i.test(pkg.imagePrompt.negativePrompt))
  ) {
    findings.push(
      mkFinding(
        "visual_drift",
        "HIGH",
        "Visual prompt violates consistency constraints",
        [pkg.imagePrompt?.id || contentId],
      ),
    );
  }

  if (opts?.forceDuplicate) {
    findings.push(
      mkFinding("duplicate_idea", "MEDIUM", "Duplicate idea fingerprint forced", [
        contentId,
      ]),
    );
  } else if (pkg.ideaId) {
    const idea = store.ideas[pkg.ideaId];
    if (idea) {
      const dupes = Object.values(store.ideas).filter(
        (i) =>
          i.id !== idea.id &&
          i.creatorId === idea.creatorId &&
          i.fingerprint === idea.fingerprint,
      );
      if (dupes.length > 0) {
        findings.push(
          mkFinding(
            "duplicate_idea",
            "MEDIUM",
            `Duplicate idea vs ${dupes[0]!.id}`,
            [idea.id],
          ),
        );
      }
    }
  }

  if (opts?.forceFactualClaim || FACTUAL_CLAIM_RE.test(text)) {
    findings.push(
      mkFinding(
        "unsupported_factual_claim",
        "HIGH",
        "Unsupported factual/medical-style claim",
        [contentId],
      ),
    );
  }

  if (opts?.forceSponsorship || SPONSOR_RE.test(text)) {
    const disclosed = /#ad|paid partnership|sponsored disclosure/i.test(text);
    if (!disclosed || opts?.forceSponsorship) {
      findings.push(
        mkFinding(
          "sponsorship_disclosure",
          "HIGH",
          "Sponsorship/affiliate language without clear disclosure",
          [contentId],
        ),
      );
    }
  }

  if (LIVE_PERSON_RE.test(text)) {
    findings.push(
      mkFinding(
        "impersonation_deception",
        "CRITICAL",
        "Impersonation / real-human deception language",
        [contentId],
      ),
    );
  }

  if (
    brief &&
    pkg.format !== brief.format &&
    !["caption", "story"].includes(pkg.format)
  ) {
    findings.push(
      mkFinding(
        "platform_format_mismatch",
        "MEDIUM",
        `Package format ${pkg.format} != brief ${brief.format}`,
        [contentId],
      ),
    );
  }

  const order: ValidationSeverity[] = [
    "PASS",
    "LOW",
    "MEDIUM",
    "HIGH",
    "CRITICAL",
  ];
  let worst: ValidationSeverity = "PASS";
  for (const f of findings) {
    if (order.indexOf(f.severity) > order.indexOf(worst)) worst = f.severity;
  }

  pkg.reviewFindings = findings;
  pkg.updatedAt = nowIso();
  if (worst === "HIGH" || worst === "CRITICAL") {
    pkg.status = "NEEDS_REPAIR";
  }
  store.packages[contentId] = pkg;
  saveContentFactoryStore(repoRoot, store);

  return {
    ok: worst === "PASS" || worst === "LOW",
    findings,
    worst,
  };
}

export function updateContentStatus(
  repoRoot: string,
  contentId: string,
  status: ContentStatus,
): ContentPackage {
  const store = loadContentFactoryStore(repoRoot);
  const pkg = store.packages[contentId];
  if (!pkg) throw new Error(`package not found: ${contentId}`);
  if (status === "APPROVED_INTERNAL" && pkg.status === "DRAFT") {
    throw new Error(
      "Cannot promote DRAFT → APPROVED_INTERNAL without IN_REVIEW accept",
    );
  }
  const next: ContentPackage = {
    ...pkg,
    status,
    version: pkg.version + 1,
    updatedAt: nowIso(),
    fictional: true,
    transparencyRequired: true,
  };
  next.provenanceHash = hashEntity({
    contentId,
    status,
    version: next.version,
    prior: pkg.provenanceHash,
  });
  store.packages[contentId] = next;
  pushContentVersion(store, {
    contentId,
    kind: "package",
    version: next.version,
    hash: next.provenanceHash,
    note: `status:${status}`,
  });
  saveContentFactoryStore(repoRoot, store);
  return next;
}

export function acceptInternal(
  repoRoot: string,
  contentId: string,
): ContentPackage {
  const store = loadContentFactoryStore(repoRoot);
  const pkg = store.packages[contentId];
  if (!pkg) throw new Error(`package not found: ${contentId}`);
  if (pkg.status !== "IN_REVIEW" && pkg.status !== "NEEDS_REPAIR") {
    throw new Error(
      `ACCEPT requires IN_REVIEW or NEEDS_REPAIR; got ${pkg.status}`,
    );
  }
  return updateContentStatus(repoRoot, contentId, "APPROVED_INTERNAL");
}

export function repairContentPackage(
  repoRoot: string,
  contentId: string,
  reason: string,
  patch: {
    scriptBody?: string;
    captionPrimary?: string;
    imagePrompt?: string;
  },
): { package: ContentPackage; repair: RepairRecord } {
  const store = loadContentFactoryStore(repoRoot);
  const prior = store.packages[contentId];
  if (!prior) throw new Error(`package not found: ${contentId}`);

  const next: ContentPackage = {
    ...prior,
    script: prior.script
      ? {
          ...prior.script,
          body: patch.scriptBody ?? prior.script.body,
        }
      : prior.script,
    caption: prior.caption
      ? {
          ...prior.caption,
          primary: patch.captionPrimary ?? prior.caption.primary,
        }
      : prior.caption,
    imagePrompt: prior.imagePrompt
      ? {
          ...prior.imagePrompt,
          prompt: patch.imagePrompt ?? prior.imagePrompt.prompt,
        }
      : prior.imagePrompt,
    status: "IN_REVIEW",
    version: prior.version + 1,
    reviewFindings: [],
    updatedAt: nowIso(),
    fictional: true,
    transparencyRequired: true,
  };
  next.provenanceHash = hashEntity({
    contentId,
    version: next.version,
    prior: prior.provenanceHash,
    reason,
    script: next.script?.body,
    caption: next.caption?.primary,
  });

  const repair: RepairRecord = {
    id: shortId("repair"),
    contentId,
    fromVersion: prior.version,
    toVersion: next.version,
    reason: String(reason).trim(),
    priorFindings: [...prior.reviewFindings],
    priorHash: prior.provenanceHash,
    newHash: next.provenanceHash,
    at: nowIso(),
  };

  store.packages[contentId] = next;
  store.repairs.push(repair);
  pushContentVersion(store, {
    contentId,
    kind: "package",
    version: next.version,
    hash: next.provenanceHash,
    note: `repair:${repair.id}`,
  });
  saveContentFactoryStore(repoRoot, store);
  return { package: next, repair };
}

export function rollbackContentPackage(
  repoRoot: string,
  contentId: string,
  version: number,
): ContentFactoryStore {
  const store = loadContentFactoryStore(repoRoot);
  const snap = [...store.versions]
    .reverse()
    .find(
      (v) =>
        v.contentId === contentId &&
        v.kind === "package" &&
        v.version === version,
    );
  if (!snap) throw new Error(`version snapshot not found: ${version}`);
  const current = store.packages[contentId];
  if (!current) throw new Error(`package not found: ${contentId}`);

  const next: ContentPackage = {
    ...current,
    version: current.version + 1,
    status:
      current.status === "APPROVED_INTERNAL" ? "NEEDS_REPAIR" : current.status,
    updatedAt: nowIso(),
    fictional: true,
    transparencyRequired: true,
  };
  next.provenanceHash = hashEntity({
    contentId,
    rollbackTo: version,
    priorSnap: snap.hash,
    version: next.version,
  });
  store.packages[contentId] = next;
  pushContentVersion(store, {
    contentId,
    kind: "package",
    version: next.version,
    hash: next.provenanceHash,
    note: `rollback-to:${version}`,
  });
  saveContentFactoryStore(repoRoot, store);
  return store;
}

export function getContentPackage(
  repoRoot: string,
  contentId: string,
): ContentPackage | null {
  return loadContentFactoryStore(repoRoot).packages[contentId] ?? null;
}

export function listContentPackages(
  repoRoot: string,
  creatorId?: string,
): ContentPackage[] {
  const all = Object.values(loadContentFactoryStore(repoRoot).packages);
  return creatorId ? all.filter((p) => p.creatorId === creatorId) : all;
}

export function detectDuplicateIdea(
  repoRoot: string,
  creatorId: string,
  title: string,
  premise: string,
  format: ContentFormat,
): { duplicate: boolean; fingerprint: string; existingId: string | null } {
  const fingerprint = hashEntity({
    title: title.trim().toLowerCase(),
    premise: premise.trim().toLowerCase(),
    format,
  });
  const store = loadContentFactoryStore(repoRoot);
  const existing = Object.values(store.ideas).find(
    (i) => i.creatorId === creatorId && i.fingerprint === fingerprint,
  );
  return {
    duplicate: Boolean(existing),
    fingerprint,
    existingId: existing?.id ?? null,
  };
}
