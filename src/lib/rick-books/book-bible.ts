/**
 * Book Bible generation from approved Blueprint (READY_FOR_BOOK_BIBLE).
 * Does not mutate blueprint. No chapter/scene prose.
 */
import {
  getBlueprint,
  listBlueprints,
} from "./blueprint-persistence";
import {
  getBible,
  getBibleByBlueprint,
  listBibles,
  saveBible,
} from "./continuity-persistence";
import { buildCharacterStates } from "./character-state";
import { buildKnowledgeStates } from "./knowledge-state";
import { buildRelationshipStates } from "./relationship-state";
import { buildLocationStates } from "./location-state";
import { buildWorldRuleStates } from "./world-state";
import { buildTimelineStates } from "./timeline-state";
import { buildPlotThreads } from "./plot-thread-state";
import { buildSetupPayoffLinks } from "./setup-payoff";
import { buildSceneStates } from "./scene-state";
import { buildChapterMemories } from "./chapter-memory";
import { buildStyleMemory } from "./style-memory";
import { buildTerminology } from "./terminology";
import {
  buildOpenQuestions,
  buildResearchFacts,
} from "./research-facts";
import { verifyBookBible } from "./continuity-verification";
import {
  mergeIssues,
  runAllContinuityChecks,
} from "./continuity-checks";
import { baseMeta } from "./continuity";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";
import type { BookBlueprint } from "./stage2-contracts";
import type {
  BookBible,
  CanonEntry,
  CanonFact,
  ClueState,
  MysteryTruth,
  RedHerringState,
  RetconImpact,
  RetconProposal,
} from "./stage3-contracts";

function requireReadyBlueprint(bp: BookBlueprint | null): {
  ok: boolean;
  reason?: string;
  blueprint?: BookBlueprint;
} {
  if (!bp) return { ok: false, reason: "BLOCKED: Approved BookBlueprint missing." };
  if (bp.status !== "READY_FOR_BOOK_BIBLE") {
    return {
      ok: false,
      reason: `BLOCKED: Blueprint ${bp.id} status is ${bp.status}; need READY_FOR_BOOK_BIBLE.`,
    };
  }
  return { ok: true, blueprint: bp };
}

function buildCanonFromBlueprint(
  bp: BookBlueprint,
  bookId: string,
): { facts: CanonFact[]; entries: CanonEntry[] } {
  const facts: CanonFact[] = [];
  const entries: CanonEntry[] = [];
  const now = nowIso();
  for (const c of bp.characters) {
    const entryId = newBookId("bcent");
    const factIds: string[] = [];
    const addFact = (key: string, value: string) => {
      const id = newBookId("bcfact");
      factIds.push(id);
      facts.push({
        ...baseMeta({
          prefix: "bcfact",
          bookId,
          blueprintId: bp.id,
          source: bp.source,
          confidence: "HIGH",
        }),
        id,
        entryType: "CHARACTER",
        key: `${c.id}.${key}`,
        value,
        factStatus: "CONFIRMED",
        domain: "STORY_CANON",
        canonProvenance: {
          origin: "BLUEPRINT",
          sourceRef: bp.id,
          timestamp: now,
        },
      });
    };
    addFact("name", c.workingName);
    addFact("role", c.role);
    if (c.age) addFact("age", c.age);
    if (c.physicalTraits) addFact("appearance", c.physicalTraits);
    entries.push({
      ...baseMeta({
        prefix: "bcent",
        bookId,
        blueprintId: bp.id,
        source: bp.source,
      }),
      id: entryId,
      entryType: "CHARACTER",
      label: c.workingName,
      summary: `${c.role}: ${c.goal}`,
      factIds,
      domain: "STORY_CANON",
    });
  }
  for (const r of bp.worldRules || []) {
    facts.push({
      ...baseMeta({
        prefix: "bcfact",
        bookId,
        blueprintId: bp.id,
        source: bp.source,
        confidence: "HIGH",
      }),
      entryType: "WORLD_RULE",
      key: `world.${r.id}`,
      value: r.rule,
      factStatus: "CONFIRMED",
      domain: "STORY_CANON",
      canonProvenance: {
        origin: "BLUEPRINT",
        sourceRef: bp.id,
        timestamp: now,
      },
    });
  }
  return { facts, entries };
}

function buildMystery(
  bp: BookBlueprint,
  bookId: string,
): {
  mystery?: MysteryTruth;
  clues: ClueState[];
  redHerrings: RedHerringState[];
} {
  if (!bp.mystery) return { clues: [], redHerrings: [] };
  const m = bp.mystery;
  const clues: ClueState[] = (m.clues || []).map((clue, idx) => ({
    ...baseMeta({
      prefix: "bclue",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
    }),
    clue,
    introducedChapter: idx + 2,
    observable: true,
    requiredForSolution: idx === 0,
    readerExposed: true,
  }));
  const redHerrings: RedHerringState[] = (m.redHerrings || []).map((rh) => ({
    ...baseMeta({
      prefix: "brh",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
    }),
    redHerring: rh,
    whoBelieves: ["reader", "investigator"],
    readerExposure: true,
    plausibilityReason: "Planned misdirection from blueprint",
    plannedResolution: "Resolved before or at reveal",
  }));
  const mystery: MysteryTruth = {
    ...baseMeta({
      prefix: "bmyst",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
    }),
    centralTruth: m.truth,
    suspects: m.suspects,
    motives: m.motives,
    alibis: [],
    revealOrder: m.revealSequence,
    fairPlayEvidence: m.clues,
    readerKnowledge: [],
    investigatorKnowledge: [],
  };
  return { mystery, clues, redHerrings };
}

function assembleBible(bp: BookBlueprint, existing?: BookBible | null): BookBible {
  const bookId = existing?.bookId || newBookId("book");
  const now = nowIso();
  const version = existing ? existing.version + 1 : 1;
  const id = existing?.id || newBookId("bbible");
  const { facts, entries } = buildCanonFromBlueprint(bp, bookId);
  const { mystery, clues, redHerrings } = buildMystery(bp, bookId);
  const knowledge = buildKnowledgeStates(bp, bookId);
  // Attach knowledge strings onto characters for leak tests later
  const characters = buildCharacterStates(bp, bookId).map((c) => {
    const knows = knowledge
      .filter(
        (k) =>
          k.characterKey === c.workingName ||
          k.characterKey === c.characterKey ||
          k.characterKey === c.role,
      )
      .filter((k) => k.knows)
      .map((k) => k.fact);
    return { ...c, knowledge: knows, relationships: bp.relationships
      .filter(
        (r) =>
          r.characterA === c.workingName ||
          r.characterB === c.workingName ||
          r.characterA === c.id ||
          r.characterB === c.id,
      )
      .map((r) => r.id) };
  });

  let bible: BookBible = {
    id,
    bookId,
    bookConceptId: bp.bookConceptId,
    blueprintId: bp.id,
    blueprintVersion: bp.version,
    version,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    status: "DRAFT",
    workingTitle: bp.workingTitle,
    characters,
    relationships: buildRelationshipStates(bp, bookId),
    locations: buildLocationStates(bp, bookId),
    worldRules: buildWorldRuleStates(bp, bookId),
    timeline: buildTimelineStates(bp, bookId),
    threads: buildPlotThreads(bp, bookId),
    setupsPayoffs: buildSetupPayoffLinks(bp, bookId),
    clues,
    redHerrings,
    mystery,
    scenes: buildSceneStates(bp, bookId),
    chapterMemories: buildChapterMemories(bp, bookId),
    style: buildStyleMemory(bp, bookId),
    terminology: buildTerminology(bp, bookId),
    researchFacts: buildResearchFacts(bp, bookId),
    openQuestions: buildOpenQuestions(bp, bookId),
    canonFacts: facts,
    canonEntries: entries,
    issues: [],
    retcons: existing?.retcons || [],
    versions: [
      ...(existing?.versions || []),
      {
        bibleId: id,
        version,
        createdAt: now,
        parentVersion: existing?.version,
        changeSummary: existing
          ? "Regenerated from blueprint (idempotent upsert)"
          : "Initial Book Bible from approved blueprint",
        diffNotes: [
          `blueprint ${bp.id} v${bp.version}`,
          `characters=${bp.characters.length}`,
          `chapters=${bp.chapters.length}`,
        ],
      },
    ],
    continuityScore: "NEEDS_WORK",
    source: bp.source,
    provenance: [
      makeProvenance(`blueprint:${bp.id}:v${bp.version}`, "DERIVED"),
      ...(bp.provenance || []),
    ],
    unknowns: [...(bp.unknowns || [])],
    assumptions: [...(bp.assumptions || [])],
    michaelDecisions: bp.michaelDecisions.map((d) => d.decision),
    draftCanonPolicy: {
      rawProseMayMutateCanon: false,
      acceptedDraftRequired: true,
      gates: ["DRAFT_PROPOSAL", "VERIFIED_DRAFT", "ACCEPTED_CANON"],
    },
    handoff: {
      nextStage: "DRAFTING_FACTORY",
      chapterDrafting: "DISABLED",
      sceneDrafting: "DISABLED",
      manuscript: "DISABLED",
      kdp: "DISABLED",
      publish: "DISABLED",
    },
  };

  // Idempotent: stable threadIds / characterKeys already from blueprint ids
  const issues = runAllContinuityChecks(bible);
  bible = mergeIssues(bible, issues);
  const verification = verifyBookBible(bible);
  bible.verification = verification;
  bible.continuityScore = verification.continuityScore;
  bible.issues = runAllContinuityChecks(bible);
  bible.status =
    verification.verificationStatus === "PASS"
      ? "READY_FOR_REVIEW"
      : verification.continuityScore === "BLOCKED"
        ? "NEEDS_INPUT"
        : "VERIFYING";
  return bible;
}

export async function generateBookBible(opts?: {
  blueprintId?: string;
}): Promise<{ ok: boolean; text: string; bible?: BookBible }> {
  let bp: BookBlueprint | null = null;
  if (opts?.blueprintId) {
    bp = await getBlueprint(opts.blueprintId);
  } else {
    const ready = (await listBlueprints()).filter(
      (b) => b.status === "READY_FOR_BOOK_BIBLE",
    );
    bp = ready[0] || null;
  }
  const gate = requireReadyBlueprint(bp);
  if (!gate.ok || !gate.blueprint) {
    return {
      ok: false,
      text: gate.reason || "BLOCKED: No READY_FOR_BOOK_BIBLE blueprint.",
    };
  }
  const existing = await getBibleByBlueprint(gate.blueprint.id);
  // Idempotent regenerate: same blueprint → update version, do not duplicate threads by key
  const bible = assembleBible(gate.blueprint, existing);
  // Deduplicate threads by threadId when merging
  if (existing) {
    const byKey = new Map(bible.threads.map((t) => [t.threadId, t]));
    bible.threads = [...byKey.values()];
    const charBy = new Map(bible.characters.map((c) => [c.characterKey, c]));
    bible.characters = [...charBy.values()];
  }
  await saveBible(bible);
  return {
    ok: true,
    bible,
    text: formatBibleSummary(bible),
  };
}

export function formatBibleSummary(bible: BookBible): string {
  return [
    `=== Book Bible ${bible.id} v${bible.version} ===`,
    `Title: ${bible.workingTitle}`,
    `Status: ${bible.status}`,
    `Continuity: ${bible.continuityScore}`,
    `Blueprint: ${bible.blueprintId} v${bible.blueprintVersion}`,
    `Characters: ${bible.characters.length}`,
    `Locations: ${bible.locations.length}`,
    `Timeline events: ${bible.timeline.length}`,
    `Threads: ${bible.threads.length}`,
    `Setup/payoffs: ${bible.setupsPayoffs.length}`,
    `Open questions: ${bible.openQuestions.length}`,
    `Issues: ${bible.issues.filter((i) => i.issueStatus === "OPEN").length} open`,
    `Verification: ${bible.verification?.verificationStatus || "n/a"}`,
    "",
    "CHAPTER DRAFTING: DISABLED",
    "SCENE DRAFTING: DISABLED",
    "MANUSCRIPT: DISABLED",
    "Next: Michael approval → READY_FOR_DRAFTING_FACTORY",
  ].join("\n");
}

export async function verifyBibleTool(opts: {
  bibleId: string;
}): Promise<{ ok: boolean; text: string; bible?: BookBible }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { ok: false, text: `Book Bible not found: ${opts.bibleId}` };
  bible.status = "VERIFYING";
  const issues = runAllContinuityChecks(bible);
  let next = mergeIssues(bible, issues);
  const verification = verifyBookBible(next);
  next = {
    ...next,
    verification,
    continuityScore: verification.continuityScore,
    status:
      verification.verificationStatus === "PASS"
        ? "READY_FOR_REVIEW"
        : verification.continuityScore === "BLOCKED"
          ? "NEEDS_INPUT"
          : "VERIFYING",
    updatedAt: nowIso(),
  };
  await saveBible(next);
  return {
    ok: verification.ok,
    bible: next,
    text: [
      `Verification ${verification.verificationStatus} · score=${verification.continuityScore}`,
      ...verification.checks.map(
        (c) => `- [${c.ok ? "ok" : "FAIL"}] ${c.checkId}: ${c.detail}`,
      ),
      "",
      "Red team:",
      ...verification.redTeam.map(
        (r) => `- (${r.severity}) ${r.concern}: ${r.whyMightFail}`,
      ),
      "",
      "Independent Verification Worker pass — generator does not self-certify.",
      "No silent autofix applied.",
    ].join("\n"),
  };
}

export async function approveBookBible(opts: {
  bibleId: string;
  reason?: string;
}): Promise<{ ok: boolean; text: string; bible?: BookBible }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { ok: false, text: `Book Bible not found: ${opts.bibleId}` };
  if (
    bible.status !== "READY_FOR_REVIEW" &&
    bible.status !== "APPROVED" &&
    bible.verification?.verificationStatus !== "PASS"
  ) {
    return {
      ok: false,
      text: `BLOCKED: Bible must be READY_FOR_REVIEW (or verification PASS). Current=${bible.status}`,
    };
  }
  if (bible.continuityScore === "BLOCKED") {
    return {
      ok: false,
      text: "BLOCKED: Continuity score BLOCKED — resolve critical issues first.",
    };
  }
  const next: BookBible = {
    ...bible,
    status: "READY_FOR_DRAFTING_FACTORY",
    updatedAt: nowIso(),
    michaelDecisions: [
      ...bible.michaelDecisions,
      opts.reason || "APPROVED_FOR_DRAFTING_FACTORY",
    ],
    handoff: {
      ...bible.handoff,
      nextStage: "DRAFTING_FACTORY",
      chapterDrafting: "ENABLED",
      sceneDrafting: "ENABLED",
      manuscript: "DISABLED",
      kdp: "DISABLED",
      publish: "DISABLED",
    },
    versions: [
      ...bible.versions,
      {
        bibleId: bible.id,
        version: bible.version,
        createdAt: nowIso(),
        changeSummary: "Michael approved → READY_FOR_DRAFTING_FACTORY",
        diffNotes: [
          "Stage 4 Drafting Factory may draft scenes/chapters",
          "Publish / KDP / spend remain DISABLED",
        ],
      },
    ],
  };
  await saveBible(next);
  return {
    ok: true,
    bible: next,
    text: [
      `Book Bible ${next.id} v${next.version} → READY_FOR_DRAFTING_FACTORY`,
      "Only Michael approval may reach this status.",
      "CHAPTER DRAFTING: ENABLED (Stage 4 Drafting Factory — draft only)",
      "SCENE DRAFTING: ENABLED (Stage 4 Drafting Factory — draft only)",
      "MANUSCRIPT / FULL-BOOK ONE-SHOT: DISABLED",
      "AUTONOMOUS PUBLISHING: DISABLED",
      "KDP / RETAILER ACTIONS: DISABLED",
      "DRAFT != CANON until ACCEPTED_CANON",
    ].join("\n"),
  };
}

export async function bookBibleStatus(): Promise<string> {
  const bibles = await listBibles();
  const readyBp = (await listBlueprints()).filter(
    (b) => b.status === "READY_FOR_BOOK_BIBLE",
  );
  return [
    "=== Books Stage 3 status ===",
    `Ready blueprints: ${readyBp.length}`,
    `Book Bibles: ${bibles.length}`,
    ...bibles
      .slice(0, 8)
      .map(
        (b) =>
          `- ${b.id} v${b.version} [${b.status}] score=${b.continuityScore} issues=${b.issues.filter((i) => i.issueStatus === "OPEN").length}`,
      ),
    "CHAPTER DRAFTING: DISABLED",
    "SCENE DRAFTING: DISABLED",
    "MANUSCRIPT: DISABLED",
  ].join("\n");
}

export function analyzeRetconImpact(
  bible: BookBible,
  targetFactId: string,
): RetconImpact {
  const fact = bible.canonFacts.find((f) => f.id === targetFactId);
  const key = fact?.key || "";
  const chapters = new Set<number>();
  const scenes: string[] = [];
  const characterKnowledge: string[] = [];
  const timeline: string[] = [];
  const threads: string[] = [];
  const setupsPayoffs: string[] = [];
  const worldRules: string[] = [];
  const futurePlannedBeats: string[] = [];

  for (const c of bible.characters) {
    if (key.includes(c.characterKey) || key.includes(c.id) || fact?.entryType === "CHARACTER") {
      for (const h of c.history) if (h.chapter) chapters.add(h.chapter);
      characterKnowledge.push(...c.knowledge);
    }
  }
  for (const s of bible.scenes) {
    if (
      fact?.affectedChapters.includes(s.chapterNumber) ||
      s.newFacts.some((f) => key && f.includes(key.split(".").pop() || "___"))
    ) {
      scenes.push(s.sceneId);
      chapters.add(s.chapterNumber);
    }
  }
  for (const t of bible.timeline) {
    timeline.push(t.id);
    if (t.chapter) chapters.add(t.chapter);
  }
  for (const th of bible.threads) {
    threads.push(th.threadId);
    futurePlannedBeats.push(th.plannedResolution || th.requiredResolution);
  }
  for (const sp of bible.setupsPayoffs) setupsPayoffs.push(sp.id);
  for (const w of bible.worldRules) {
    if (fact?.entryType === "WORLD_RULE" || w.rule.includes(fact?.value || "___"))
      worldRules.push(w.id);
  }

  return {
    chapters: [...chapters],
    scenes,
    characterKnowledge,
    timeline: timeline.slice(0, 20),
    threads,
    setupsPayoffs,
    worldRules,
    futurePlannedBeats: futurePlannedBeats.slice(0, 20),
  };
}

export async function proposeRetcon(opts: {
  bibleId: string;
  targetFactId: string;
  newValue: string;
  reason: string;
}): Promise<{ ok: boolean; text: string; retcon?: RetconProposal; bible?: BookBible }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { ok: false, text: `Book Bible not found: ${opts.bibleId}` };
  const fact = bible.canonFacts.find((f) => f.id === opts.targetFactId);
  if (!fact) return { ok: false, text: `Canon fact not found: ${opts.targetFactId}` };
  const impact = analyzeRetconImpact(bible, opts.targetFactId);
  const retcon: RetconProposal = {
    ...baseMeta({
      prefix: "bretcon",
      bookId: bible.bookId,
      blueprintId: bible.blueprintId,
      affectedChapters: impact.chapters,
      affectedScenes: impact.scenes,
    }),
    targetFactId: opts.targetFactId,
    oldValue: fact.value,
    newValue: opts.newValue,
    reason: opts.reason,
    risk: impact.chapters.length > 3 ? "HIGH" : "MEDIUM",
    retconStatus: "PROPOSED",
    impact,
  };
  const next = {
    ...bible,
    retcons: [retcon, ...bible.retcons],
    updatedAt: nowIso(),
  };
  await saveBible(next);
  return {
    ok: true,
    retcon,
    bible: next,
    text: [
      `Retcon PROPOSED ${retcon.id}`,
      `Target: ${fact.key} "${fact.value}" → "${opts.newValue}"`,
      `Risk: ${retcon.risk}`,
      "Impact analysis:",
      `- chapters: ${impact.chapters.join(", ") || "none listed"}`,
      `- scenes: ${impact.scenes.length}`,
      `- threads: ${impact.threads.length}`,
      `- setups/payoffs: ${impact.setupsPayoffs.length}`,
      `- world rules: ${impact.worldRules.length}`,
      "Canon UNCHANGED until approve.",
    ].join("\n"),
  };
}

export async function approveRetcon(opts: {
  bibleId: string;
  retconId: string;
  approve: boolean;
}): Promise<{ ok: boolean; text: string; bible?: BookBible }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { ok: false, text: `Book Bible not found: ${opts.bibleId}` };
  const retcon = bible.retcons.find((r) => r.id === opts.retconId);
  if (!retcon) return { ok: false, text: `Retcon not found: ${opts.retconId}` };
  if (!opts.approve) {
    retcon.retconStatus = "REJECTED";
    const next = { ...bible, updatedAt: nowIso() };
    await saveBible(next);
    return {
      ok: true,
      bible: next,
      text: `Retcon ${retcon.id} REJECTED — canon unchanged.`,
    };
  }
  const fact = bible.canonFacts.find((f) => f.id === retcon.targetFactId);
  if (!fact) return { ok: false, text: "Target fact missing" };
  const newFact: CanonFact = {
    ...fact,
    id: newBookId("bcfact"),
    value: retcon.newValue,
    version: fact.version + 1,
    updatedAt: nowIso(),
    factStatus: "CONFIRMED",
    canonProvenance: {
      origin: "RETCON",
      sourceRef: retcon.id,
      timestamp: nowIso(),
    },
  };
  const superseded = {
    ...fact,
    factStatus: "SUPERSEDED" as const,
    supersededBy: newFact.id,
    updatedAt: nowIso(),
  };
  retcon.retconStatus = "APPLIED";
  const next: BookBible = {
    ...bible,
    canonFacts: [
      newFact,
      superseded,
      ...bible.canonFacts.filter((f) => f.id !== fact.id),
    ],
    updatedAt: nowIso(),
    version: bible.version + 1,
  };
  await saveBible(next);
  return {
    ok: true,
    bible: next,
    text: `Retcon ${retcon.id} APPLIED. Canon updated under RETCON provenance.`,
  };
}
