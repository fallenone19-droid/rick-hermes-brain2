/**
 * Virtual Creator — Character Engine.
 * Fictional character-system only. No live platform / spend / publish / deploy.
 */
import type {
  CanonFact,
  CharacterCanon,
  CharacterIdentity,
  CharacterStatus,
  CharacterStore,
  ConsistencyFinding,
  ConsistencyKind,
  ConsistencySeverity,
  ContentContextPackage,
  VersionSnapshot,
  VisualBible,
  VoiceBible,
} from "./types";
import { CHARACTER_ENGINE_SAFETY } from "./types";
import {
  hashEntity,
  loadCharacterStore,
  pushVersion,
  saveCharacterStore,
  shortId,
} from "./store";

export { CHARACTER_ENGINE_SAFETY };

const LIVE_CLAIM_RE =
  /\b(real person|actually me|this is me|i'?m a real|living human|not (an? )?ai|not (a )?bot|real human)\b/i;

function nowIso(): string {
  return new Date().toISOString();
}

export function assertNoLivePersonClaim(
  text: string,
): { ok: true } | { ok: false; reason: string } {
  if (LIVE_CLAIM_RE.test(text)) {
    return {
      ok: false,
      reason:
        "Live-person / non-AI claim language is forbidden for virtual creators.",
    };
  }
  return { ok: true };
}

export function isTransparencyRequired(status: CharacterStatus): boolean {
  return status === "DRAFT" || status === "IN_REVIEW" || status === "CANONICAL";
}

export type CreateCharacterInput = {
  name: string;
  personality?: string[];
  interests?: string[];
  background?: string;
  speakingStyle?: string;
  humorStyle?: string;
  values?: string[];
  audience?: string;
  contentThemes?: string[];
  status?: CharacterStatus;
};

export function createCharacter(
  repoRoot: string,
  input: CreateCharacterInput,
): CharacterIdentity {
  const name = String(input.name ?? "").trim();
  if (!name) throw new Error("name is required");
  const claim = assertNoLivePersonClaim(
    [name, input.background ?? "", input.speakingStyle ?? ""].join("\n"),
  );
  if (claim.ok === false) throw new Error(claim.reason);

  const store = loadCharacterStore(repoRoot);
  const id = shortId("char");
  const status: CharacterStatus = input.status ?? "DRAFT";
  const character: CharacterIdentity = {
    id,
    name,
    fictional: true,
    transparencyRequired: true,
    ageBand: "adult",
    personality: [...(input.personality ?? [])],
    interests: [...(input.interests ?? [])],
    background: String(input.background ?? "").trim(),
    speakingStyle: String(input.speakingStyle ?? "").trim(),
    humorStyle: String(input.humorStyle ?? "").trim(),
    values: [...(input.values ?? [])],
    audience: String(input.audience ?? "").trim(),
    contentThemes: [...(input.contentThemes ?? [])],
    status,
    version: 1,
    updatedAt: nowIso(),
  };
  store.characters[id] = character;
  pushVersion(store, {
    characterId: id,
    kind: "character",
    version: 1,
    hash: hashEntity(character),
    note: "create",
  });
  saveCharacterStore(repoRoot, store);
  return character;
}

export function getCharacter(
  repoRoot: string,
  id: string,
): CharacterIdentity | null {
  return loadCharacterStore(repoRoot).characters[id] ?? null;
}

export function listCharacters(repoRoot: string): CharacterIdentity[] {
  return Object.values(loadCharacterStore(repoRoot).characters);
}

export function updateCharacterStatus(
  repoRoot: string,
  id: string,
  status: CharacterStatus,
): CharacterIdentity {
  const store = loadCharacterStore(repoRoot);
  const current = store.characters[id];
  if (!current) throw new Error(`character not found: ${id}`);
  if (status === "CANONICAL" && current.status === "DRAFT") {
    throw new Error("Cannot promote DRAFT → CANONICAL without IN_REVIEW accept");
  }
  const next: CharacterIdentity = {
    ...current,
    status,
    version: current.version + 1,
    updatedAt: nowIso(),
    fictional: true,
    transparencyRequired: true,
  };
  store.characters[id] = next;
  pushVersion(store, {
    characterId: id,
    kind: "character",
    version: next.version,
    hash: hashEntity(next),
    note: `status:${status}`,
  });
  saveCharacterStore(repoRoot, store);
  return next;
}

export function acceptCanonical(
  repoRoot: string,
  id: string,
): CharacterIdentity {
  const store = loadCharacterStore(repoRoot);
  const current = store.characters[id];
  if (!current) throw new Error(`character not found: ${id}`);
  if (current.status !== "IN_REVIEW" && current.status !== "NEEDS_REPAIR") {
    throw new Error(
      `ACCEPT requires IN_REVIEW or NEEDS_REPAIR; got ${current.status}`,
    );
  }
  const next: CharacterIdentity = {
    ...current,
    status: "CANONICAL",
    version: current.version + 1,
    updatedAt: nowIso(),
    fictional: true,
    transparencyRequired: true,
  };
  store.characters[id] = next;
  pushVersion(store, {
    characterId: id,
    kind: "character",
    version: next.version,
    hash: hashEntity(next),
    note: "explicit-accept-canonical",
  });
  saveCharacterStore(repoRoot, store);
  return next;
}

export function setVisualBible(
  repoRoot: string,
  characterId: string,
  input: Omit<VisualBible, "characterId" | "version" | "updatedAt">,
): VisualBible {
  const store = loadCharacterStore(repoRoot);
  if (!store.characters[characterId]) {
    throw new Error(`character not found: ${characterId}`);
  }
  const prior = store.visualBibles[characterId];
  const bible: VisualBible = {
    characterId,
    version: (prior?.version ?? 0) + 1,
    face: String(input.face ?? "").trim(),
    hair: String(input.hair ?? "").trim(),
    clothing: String(input.clothing ?? "").trim(),
    makeupAccessories: String(input.makeupAccessories ?? "").trim(),
    bodyPose: String(input.bodyPose ?? "").trim(),
    motifs: [...(input.motifs ?? [])],
    imageDescriptors: [...(input.imageDescriptors ?? [])],
    negativeConstraints: [...(input.negativeConstraints ?? [])],
    updatedAt: nowIso(),
  };
  store.visualBibles[characterId] = bible;
  pushVersion(store, {
    characterId,
    kind: "visual",
    version: bible.version,
    hash: hashEntity(bible),
  });
  saveCharacterStore(repoRoot, store);
  return bible;
}

export function setVoiceBible(
  repoRoot: string,
  characterId: string,
  input: Omit<VoiceBible, "characterId" | "version" | "updatedAt">,
): VoiceBible {
  const store = loadCharacterStore(repoRoot);
  if (!store.characters[characterId]) {
    throw new Error(`character not found: ${characterId}`);
  }
  // Catchphrases are outbound copy; bannedBehaviors are prohibition labels and may
  // mention forbidden live-person phrasing without themselves being claims.
  const claim = assertNoLivePersonClaim(
    [...(input.catchphrases ?? [])].join("\n"),
  );
  if (claim.ok === false) throw new Error(claim.reason);
  const prior = store.voiceBibles[characterId];
  const bible: VoiceBible = {
    characterId,
    version: (prior?.version ?? 0) + 1,
    vocabulary: [...(input.vocabulary ?? [])],
    sentenceStyle: String(input.sentenceStyle ?? "").trim(),
    captionStyle: String(input.captionStyle ?? "").trim(),
    replyStyle: String(input.replyStyle ?? "").trim(),
    catchphrases: [...(input.catchphrases ?? [])],
    toneBoundaries: [...(input.toneBoundaries ?? [])],
    bannedBehaviors: [...(input.bannedBehaviors ?? [])],
    updatedAt: nowIso(),
  };
  store.voiceBibles[characterId] = bible;
  pushVersion(store, {
    characterId,
    kind: "voice",
    version: bible.version,
    hash: hashEntity(bible),
  });
  saveCharacterStore(repoRoot, store);
  return bible;
}

export function addCanonFact(
  repoRoot: string,
  characterId: string,
  input: { key: string; value: string; category: CanonFact["category"] },
): CharacterCanon {
  const store = loadCharacterStore(repoRoot);
  if (!store.characters[characterId]) {
    throw new Error(`character not found: ${characterId}`);
  }
  const claim = assertNoLivePersonClaim(`${input.key} ${input.value}`);
  if (claim.ok === false) throw new Error(claim.reason);

  const prior = store.canons[characterId] ?? {
    characterId,
    version: 0,
    facts: [] as CanonFact[],
    contradictions: [] as CharacterCanon["contradictions"],
    retcons: [] as CharacterCanon["retcons"],
    updatedAt: nowIso(),
  };

  const fact: CanonFact = {
    id: shortId("fact"),
    key: String(input.key).trim(),
    value: String(input.value).trim(),
    category: input.category,
    version: 1,
    createdAt: nowIso(),
  };

  const contradictions = [...prior.contradictions];
  for (const existing of prior.facts) {
    if (existing.key === fact.key && existing.value !== fact.value) {
      contradictions.push({
        factIdA: existing.id,
        factIdB: fact.id,
        detail: `Conflicting values for key=${fact.key}`,
      });
    }
  }

  const canon: CharacterCanon = {
    characterId,
    version: prior.version + 1,
    facts: [...prior.facts, fact],
    contradictions,
    retcons: [...prior.retcons],
    updatedAt: nowIso(),
  };
  store.canons[characterId] = canon;
  pushVersion(store, {
    characterId,
    kind: "canon",
    version: canon.version,
    hash: hashEntity(canon),
  });
  saveCharacterStore(repoRoot, store);
  return canon;
}

export function applyRetcon(
  repoRoot: string,
  characterId: string,
  factId: string,
  newValue: string,
  reason: string,
): CharacterCanon {
  const store = loadCharacterStore(repoRoot);
  const prior = store.canons[characterId];
  if (!prior) throw new Error(`canon not found: ${characterId}`);
  const idx = prior.facts.findIndex((f) => f.id === factId);
  if (idx < 0) throw new Error(`fact not found: ${factId}`);
  const old = prior.facts[idx]!;
  const updated: CanonFact = {
    ...old,
    value: String(newValue).trim(),
    version: old.version + 1,
  };
  const facts = [...prior.facts];
  facts[idx] = updated;
  const canon: CharacterCanon = {
    ...prior,
    version: prior.version + 1,
    facts,
    retcons: [
      ...prior.retcons,
      {
        factId,
        priorValue: old.value,
        reason: String(reason).trim(),
        at: nowIso(),
      },
    ],
    updatedAt: nowIso(),
  };
  store.canons[characterId] = canon;
  pushVersion(store, {
    characterId,
    kind: "canon",
    version: canon.version,
    hash: hashEntity(canon),
    note: `retcon:${factId}`,
  });
  saveCharacterStore(repoRoot, store);
  return canon;
}

function mkFinding(
  kind: ConsistencyKind,
  severity: ConsistencySeverity,
  detail: string,
  refs: string[] = [],
): ConsistencyFinding {
  return { id: shortId("find"), kind, severity, detail, refs };
}

export function checkConsistency(
  repoRoot: string,
  characterId: string,
  proposal?: {
    personality?: string[];
    visualDescriptors?: string[];
    voiceCatchphrases?: string[];
    biographyLine?: string;
    timelineEvent?: string;
  },
): {
  ok: boolean;
  findings: ConsistencyFinding[];
  worst: ConsistencySeverity;
} {
  const store = loadCharacterStore(repoRoot);
  const character = store.characters[characterId];
  if (!character) throw new Error(`character not found: ${characterId}`);
  const visual = store.visualBibles[characterId];
  const voice = store.voiceBibles[characterId];
  const canon = store.canons[characterId];
  const findings: ConsistencyFinding[] = [];

  if (!character.fictional || !character.transparencyRequired) {
    findings.push(
      mkFinding(
        "biography_contradiction",
        "CRITICAL",
        "fictional/transparency flags must remain true",
        [characterId],
      ),
    );
  }

  if (canon && canon.contradictions.length > 0) {
    findings.push(
      mkFinding(
        "biography_contradiction",
        "HIGH",
        `${canon.contradictions.length} canon contradiction(s)`,
        canon.contradictions.map((c) => c.factIdB),
      ),
    );
  }

  if (proposal?.personality && character.personality.length > 0) {
    const base = character.personality.map((x) => x.toLowerCase());
    const overlap = proposal.personality.filter((p) =>
      base.includes(p.toLowerCase()),
    );
    if (overlap.length === 0) {
      findings.push(
        mkFinding(
          "personality_drift",
          "MEDIUM",
          "Proposed personality shares no traits with canon",
          [characterId],
        ),
      );
    }
  }

  if (proposal?.visualDescriptors && visual) {
    const allowed = new Set(
      [
        ...visual.imageDescriptors,
        ...visual.motifs,
        visual.face,
        visual.hair,
      ].map((s) => s.toLowerCase()),
    );
    const foreign = proposal.visualDescriptors.filter(
      (d) => !allowed.has(d.toLowerCase()),
    );
    const joined = foreign.join(" ").toLowerCase();
    if (
      foreign.length > 0 &&
      visual.negativeConstraints.some((n) => joined.includes(n.toLowerCase()))
    ) {
      findings.push(
        mkFinding(
          "visual_drift",
          "HIGH",
          `Visual proposal hits negative constraints: ${foreign.join(",")}`,
          foreign,
        ),
      );
    } else if (foreign.length >= 3) {
      findings.push(
        mkFinding(
          "visual_drift",
          "MEDIUM",
          `Visual descriptors diverge from bible (${foreign.length})`,
          foreign,
        ),
      );
    }
  }

  if (proposal?.voiceCatchphrases && voice) {
    const banned = voice.bannedBehaviors.map((b) => b.toLowerCase());
    for (const phrase of proposal.voiceCatchphrases) {
      if (banned.some((b) => phrase.toLowerCase().includes(b))) {
        findings.push(
          mkFinding(
            "voice_drift",
            "HIGH",
            `Catchphrase violates banned behavior: ${phrase}`,
            [phrase],
          ),
        );
      }
    }
  }

  if (proposal?.biographyLine) {
    const claim = assertNoLivePersonClaim(proposal.biographyLine);
    if (claim.ok === false) {
      findings.push(
        mkFinding("biography_contradiction", "CRITICAL", claim.reason, [
          proposal.biographyLine,
        ]),
      );
    }
  }

  if (proposal?.timelineEvent && canon) {
    const timelineFacts = canon.facts.filter((f) => f.category === "timeline");
    for (const fact of timelineFacts) {
      if (
        proposal.timelineEvent.toLowerCase().includes("before") &&
        fact.value.toLowerCase().includes("after") &&
        proposal.timelineEvent.toLowerCase().includes(fact.key.toLowerCase())
      ) {
        findings.push(
          mkFinding(
            "timeline_conflict",
            "HIGH",
            `Timeline conflict with ${fact.key}=${fact.value}`,
            [fact.id],
          ),
        );
      }
    }
  }

  const order: ConsistencySeverity[] = [
    "PASS",
    "LOW",
    "MEDIUM",
    "HIGH",
    "CRITICAL",
  ];
  let worst: ConsistencySeverity = "PASS";
  for (const f of findings) {
    if (order.indexOf(f.severity) > order.indexOf(worst)) worst = f.severity;
  }
  return {
    ok: worst === "PASS" || worst === "LOW",
    findings,
    worst,
  };
}

export function buildContentContextPackage(
  repoRoot: string,
  characterId: string,
  purpose: string,
  factKeys?: string[],
): ContentContextPackage {
  const store = loadCharacterStore(repoRoot);
  const character = store.characters[characterId];
  if (!character) throw new Error(`character not found: ${characterId}`);
  const visual = store.visualBibles[characterId];
  const voice = store.voiceBibles[characterId];
  const canon = store.canons[characterId];

  const facts = (canon?.facts ?? []).filter((f) =>
    factKeys && factKeys.length > 0 ? factKeys.includes(f.key) : true,
  );

  const pkg: ContentContextPackage = {
    characterId,
    purpose: String(purpose).trim(),
    includedCanonFactIds: facts.map((f) => f.id),
    visualDescriptorSummary: visual?.imageDescriptors.slice(0, 8) ?? [],
    voiceBoundarySummary: voice?.toneBoundaries.slice(0, 8) ?? [],
    characterVersion: character.version,
    canonVersion: canon?.version ?? 0,
    visualVersion: visual?.version ?? 0,
    voiceVersion: voice?.version ?? 0,
    provenanceHash: "",
    createdAt: nowIso(),
  };
  pkg.provenanceHash = hashEntity({
    characterId,
    purpose: pkg.purpose,
    facts: pkg.includedCanonFactIds,
    cv: pkg.characterVersion,
    can: pkg.canonVersion,
    vis: pkg.visualVersion,
    voi: pkg.voiceVersion,
  });
  return pkg;
}

export function rollbackToVersion(
  repoRoot: string,
  characterId: string,
  kind: VersionSnapshot["kind"],
  version: number,
): CharacterStore {
  const store = loadCharacterStore(repoRoot);
  const snap = [...store.versions]
    .reverse()
    .find(
      (v) =>
        v.characterId === characterId &&
        v.kind === kind &&
        v.version === version,
    );
  if (!snap) throw new Error(`version snapshot not found: ${kind}@${version}`);

  pushVersion(store, {
    characterId,
    kind,
    version,
    hash: snap.hash,
    note: `rollback-to:${version}`,
  });

  if (kind === "character") {
    const current = store.characters[characterId];
    if (current) {
      store.characters[characterId] = {
        ...current,
        version: current.version + 1,
        updatedAt: nowIso(),
        status:
          current.status === "CANONICAL" ? "NEEDS_REPAIR" : current.status,
      };
    }
  }
  saveCharacterStore(repoRoot, store);
  return store;
}

export function assertSafetyLocked(): void {
  if (CHARACTER_ENGINE_SAFETY.livePlatformWrites !== "DISABLED") {
    throw new Error("livePlatformWrites must be DISABLED");
  }
  if (CHARACTER_ENGINE_SAFETY.autonomousSpending !== "DISABLED") {
    throw new Error("autonomousSpending must be DISABLED");
  }
  if (CHARACTER_ENGINE_SAFETY.autonomousPublishing !== "DISABLED") {
    throw new Error("autonomousPublishing must be DISABLED");
  }
  if (CHARACTER_ENGINE_SAFETY.productionDeploy !== "DISABLED") {
    throw new Error("productionDeploy must be DISABLED");
  }
  if (CHARACTER_ENGINE_SAFETY.contentFactoryEnabled !== false) {
    throw new Error("contentFactoryEnabled must be false");
  }
}
