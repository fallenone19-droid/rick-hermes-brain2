/**
 * Continuity read model + DraftingContextPackage with budgeted retrieval.
 * Immutable canon outranks recency; avoid dumping entire Bible.
 * Stage 3 packages keep chapterProse/sceneProse DISABLED.
 * Stage 4 factory uses buildStage4Context (see drafting-factory.ts).
 */
import type {
  BookBible,
  ContextItem,
  ContextPriority,
  DraftingContextPackage,
} from "./stage3-contracts";
import type { Stage4DraftingContext } from "./stage4-contracts";

function item(
  priority: ContextPriority,
  kind: string,
  ref: string,
  summary: string,
  immutableCanon = false,
): ContextItem {
  return { priority, kind, ref, summary, immutableCanon };
}

export function buildDraftingContextPackage(opts: {
  bible: BookBible;
  chapterNumber: number;
  sceneId?: string;
  /** @deprecated prefer buildStage4Context — Stage 3 always returns DISABLED prose flags */
  stage4?: boolean;
}): DraftingContextPackage {
  const { bible, chapterNumber } = opts;
  const chapter =
    bible.chapterMemories.find((c) => c.chapterNumber === chapterNumber) ||
    bible.chapterMemories[0];
  const scene =
    (opts.sceneId
      ? bible.scenes.find((s) => s.sceneId === opts.sceneId)
      : bible.scenes.find((s) => s.chapterNumber === chapterNumber)) ||
    undefined;

  const characterStates: ContextItem[] = [];
  const knowledgeStates: ContextItem[] = [];
  const relationshipStates: ContextItem[] = [];
  const location: ContextItem[] = [];
  const timeline: ContextItem[] = [];
  const threads: ContextItem[] = [];
  const setupsPayoffs: ContextItem[] = [];
  const styleRules: ContextItem[] = [];
  const voiceRules: ContextItem[] = [];
  const researchFacts: ContextItem[] = [];
  const openQuestions: ContextItem[] = [];
  const continuityWarnings: ContextItem[] = [];
  const relevantCanon: ContextItem[] = [];

  // MUST: style + immutable character identity
  styleRules.push(
    item(
      "MUST_INCLUDE",
      "style",
      bible.style.id,
      `${bible.style.narrativeVoice}; tense=${bible.style.tense}; tone=${bible.style.tone}`,
      true,
    ),
  );
  for (const rule of bible.style.antiAiRules.slice(0, 5)) {
    styleRules.push(item("MUST_INCLUDE", "anti_ai", rule, rule, true));
  }

  const povName = scene?.pov || chapter?.summary || "";
  for (const c of bible.characters) {
    const relevant =
      c.workingName === povName ||
      scene?.participants.includes(c.workingName) ||
      scene?.participants.includes(c.characterKey) ||
      c.role === "protagonist" ||
      c.role === "antagonist";
    const pri: ContextPriority = relevant ? "MUST_INCLUDE" : "OMIT";
    if (pri === "OMIT") continue;
    characterStates.push(
      item(
        pri,
        "character",
        c.id,
        `${c.workingName} (${c.role}) alive=${c.alive} appearance=${c.appearance}`,
        true,
      ),
    );
    voiceRules.push(
      item(
        "SHOULD_INCLUDE",
        "voice",
        c.characterKey,
        bible.style.characterVoices.find((v) => v.characterKey === c.characterKey)
          ?.verbalHabits.join("; ") || c.voiceMarkers.join("; "),
      ),
    );
  }

  for (const f of bible.canonFacts.filter(
    (x) => x.factStatus === "CONFIRMED" && x.entryType === "CHARACTER",
  )) {
    relevantCanon.push(
      item("MUST_INCLUDE", "canon", f.id, `${f.key}=${f.value}`, true),
    );
  }

  for (const r of bible.relationships) {
    const touch =
      characterStates.some((c) => c.summary.includes(r.participantA)) ||
      characterStates.some((c) => c.summary.includes(r.participantB));
    if (!touch) continue;
    relationshipStates.push(
      item(
        "SHOULD_INCLUDE",
        "relationship",
        r.id,
        `${r.participantA}↔${r.participantB}: ${r.currentState}`,
      ),
    );
  }

  if (scene?.location) {
    const loc = bible.locations.find((l) =>
      scene.location.toLowerCase().includes(l.name.toLowerCase()),
    );
    if (loc) {
      location.push(
        item(
          "MUST_INCLUDE",
          "location",
          loc.id,
          `${loc.name}: ${loc.descriptionCanon}`,
          true,
        ),
      );
    }
  } else {
    for (const loc of bible.locations.slice(0, 2)) {
      location.push(
        item("OPTIONAL", "location", loc.id, loc.name),
      );
    }
  }

  for (const t of bible.timeline) {
    const near =
      t.chapter != null && Math.abs(t.chapter - chapterNumber) <= 2;
    timeline.push(
      item(
        near ? "SHOULD_INCLUDE" : "OPTIONAL",
        "timeline",
        t.id,
        `${t.event} @ ${JSON.stringify(t.when)}`,
      ),
    );
  }

  for (const th of bible.threads) {
    if (th.threadStatus === "RESOLVED") {
      threads.push(item("OPTIONAL", "thread", th.threadId, th.description));
    } else {
      threads.push(
        item(
          th.threadType === "MAJOR" ? "MUST_INCLUDE" : "SHOULD_INCLUDE",
          "thread",
          th.threadId,
          `${th.threadStatus}: ${th.description}`,
        ),
      );
    }
  }

  for (const sp of bible.setupsPayoffs) {
    const near =
      (sp.setupChapter != null &&
        Math.abs(sp.setupChapter - chapterNumber) <= 2) ||
      (sp.plannedPayoffChapter != null &&
        Math.abs(sp.plannedPayoffChapter - chapterNumber) <= 2);
    setupsPayoffs.push(
      item(
        near ? "MUST_INCLUDE" : "SHOULD_INCLUDE",
        "setup_payoff",
        sp.id,
        `${sp.linkStatus}: ${sp.setup} → ${sp.intendedPayoff}`,
      ),
    );
  }

  for (const rf of bible.researchFacts) {
    if (rf.highStake) {
      researchFacts.push(
        item(
          rf.verification === "VERIFIED" || rf.verification === "EYES_PASSED"
            ? "MUST_INCLUDE"
            : "MUST_INCLUDE",
          "research",
          rf.id,
          `${rf.verification}: ${rf.claim}`,
          true,
        ),
      );
    } else if (rf.verification === "VERIFIED") {
      researchFacts.push(
        item("OPTIONAL", "research", rf.id, rf.claim),
      );
    }
  }

  for (const q of bible.openQuestions.filter(
    (x) => x.questionStatus !== "RESOLVED",
  )) {
    openQuestions.push(
      item(
        q.questionStatus === "NEEDS_MICHAEL" ? "MUST_INCLUDE" : "SHOULD_INCLUDE",
        "open_question",
        q.id,
        `${q.questionStatus}: ${q.question}`,
      ),
    );
  }

  for (const iss of bible.issues.filter((i) => i.issueStatus === "OPEN")) {
    continuityWarnings.push(
      item(
        iss.severity === "CRITICAL" || iss.severity === "HIGH"
          ? "MUST_INCLUDE"
          : "SHOULD_INCLUDE",
        "issue",
        iss.id,
        `[${iss.severity}] ${iss.title}`,
      ),
    );
  }

  // Omit bulk: resolved incidental threads already OPTIONAL; drop OMIT by not adding
  const all = [
    ...relevantCanon,
    ...characterStates,
    ...knowledgeStates,
    ...relationshipStates,
    ...location,
    ...timeline,
    ...threads,
    ...setupsPayoffs,
    ...styleRules,
    ...voiceRules,
    ...researchFacts,
    ...openQuestions,
    ...continuityWarnings,
  ];

  // Protect critical canon from truncation: never demote MUST immutable
  const must = all.filter((x) => x.priority === "MUST_INCLUDE");
  const should = all.filter((x) => x.priority === "SHOULD_INCLUDE");
  const optional = all.filter((x) => x.priority === "OPTIONAL");

  // Budget: keep all MUST, first 12 SHOULD, first 4 OPTIONAL
  const keptShould = should.slice(0, 12);
  const keptOptional = optional.slice(0, 4);
  const omitted =
    should.length - keptShould.length + optional.length - keptOptional.length;

  return {
    bookId: bible.bookId,
    bibleId: bible.id,
    chapterId: chapter?.chapterPlanRef || `ch_${chapterNumber}`,
    sceneId: scene?.sceneId,
    chapterPlan: chapter?.summary || `Chapter ${chapterNumber} plan`,
    relevantCanon: relevantCanon.filter((x) => x.priority !== "OMIT"),
    characterStates,
    knowledgeStates,
    relationshipStates: relationshipStates.filter(
      (x) => x.priority !== "OMIT",
    ),
    location,
    timeline: [
      ...timeline.filter((t) => t.priority === "SHOULD_INCLUDE"),
      ...keptOptional.filter((t) => t.kind === "timeline"),
    ],
    threads: threads.filter((t) => t.priority !== "OPTIONAL" || keptOptional.includes(t)),
    setupsPayoffs,
    styleRules,
    voiceRules: voiceRules.slice(0, 6),
    researchFacts,
    openQuestions,
    continuityWarnings,
    tokenBudget: {
      mustInclude: must.length,
      shouldInclude: keptShould.length,
      optional: keptOptional.length,
      omitted,
      note: "Immutable canon (MUST) protected from truncation; recency helps but does not override canon.",
    },
    chapterProse: "DISABLED",
    sceneProse: "DISABLED",
  };
}

/** Stage 4 view — ENABLES prose flags for drafting factory without changing Stage 3 package type */
export function buildStage4ContextPackage(opts: {
  bible: BookBible;
  chapterNumber: number;
  sceneId?: string;
}): Stage4DraftingContext {
  const pkg = buildDraftingContextPackage(opts);
  return {
    ...pkg,
    chapterProse: "ENABLED",
    sceneProse: "ENABLED",
    stage: 4,
  };
}

export function formatContextPackage(pkg: DraftingContextPackage): string {
  const lines = [
    `=== DraftingContextPackage ${pkg.bibleId} ch=${pkg.chapterId} ===`,
    `Budget: MUST ${pkg.tokenBudget.mustInclude} · SHOULD ${pkg.tokenBudget.shouldInclude} · OPTIONAL ${pkg.tokenBudget.optional} · OMITTED ${pkg.tokenBudget.omitted}`,
    pkg.tokenBudget.note,
    "",
    "Characters:",
    ...pkg.characterStates.map((c) => `- [${c.priority}] ${c.summary}`),
    "Threads:",
    ...pkg.threads.map((t) => `- [${t.priority}] ${t.summary}`),
    "Warnings:",
    ...(pkg.continuityWarnings.length
      ? pkg.continuityWarnings.map((w) => `- [${w.priority}] ${w.summary}`)
      : ["- none"]),
    "",
    "CHAPTER PROSE: DISABLED",
    "SCENE PROSE: DISABLED",
  ];
  return lines.join("\n");
}
