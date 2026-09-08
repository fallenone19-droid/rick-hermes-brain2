/**
 * Chapter drafting, assembly, verify, repair, accept.
 */
import { mayMutateCanon, upsertCanonFact } from "./canon-store";
import { baseMeta } from "./continuity";
import { getBible, saveBible } from "./continuity-persistence";
import { assertAcceptedMayMutateCanon } from "./drafting-gates";
import {
  getChapterDraft,
  getChapterDraftByKey,
  getDraftRunByKey,
  getSceneDraft,
  listSceneDrafts,
  saveChapterDraft,
  saveDraftRun,
} from "./drafting-persistence";
import { acceptSceneDraft } from "./draft-accept";
import { repairSceneDraft } from "./draft-repair";
import { verifySceneDraft } from "./draft-verify";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";
import { draftScene } from "./scene-draft";
import type { CanonFact } from "./stage3-contracts";
import {
  DRAFT_CANON_SEPARATION,
  DRAFT_SAFETY_FLAGS,
  type ChapterDraft,
  type DraftIssue,
  type DraftRun,
} from "./stage4-contracts";

const DEFAULT_MAX_REPAIRS = 2;

export async function draftChapter(opts: {
  bibleId: string;
  chapterNumber: number;
  sceneIds?: string[];
  writerWorkerId?: string;
  idempotencyKey?: string;
}): Promise<{ ok: boolean; text: string; chapterDraft?: ChapterDraft; draftRun?: DraftRun }> {
  const writerWorkerId = opts.writerWorkerId || "worker_writer_1";
  const key =
    opts.idempotencyKey ||
    `chapter:${opts.bibleId}:ch${opts.chapterNumber}`;
  const existing = await getChapterDraftByKey(key);
  if (existing) {
    return {
      ok: true,
      text: `Idempotent resume ChapterDraft ${existing.id}`,
      chapterDraft: existing,
    };
  }

  const sceneIds = opts.sceneIds?.length
    ? opts.sceneIds
    : [`ch${opts.chapterNumber}_s1`, `ch${opts.chapterNumber}_s2`];

  const sceneDraftIds: string[] = [];
  for (const sceneId of sceneIds) {
    const r = await draftScene({
      bibleId: opts.bibleId,
      chapterNumber: opts.chapterNumber,
      sceneId,
      writerWorkerId,
    });
    if (!r.ok || !r.sceneDraft) {
      return { ok: false, text: r.text || "Scene draft failed during chapter draft" };
    }
    sceneDraftIds.push(r.sceneDraft.id);
  }

  const bible = await getBible(opts.bibleId);
  if (!bible) return { ok: false, text: "Bible missing" };
  const now = nowIso();
  const runKey = `run:${opts.bibleId}:ch${opts.chapterNumber}`;
  let run = await getDraftRunByKey(runKey);
  if (!run) {
    run = {
      id: newBookId("drun"),
      bibleId: opts.bibleId,
      bookId: bible.bookId,
      chapterNumber: opts.chapterNumber,
      kind: "CHAPTER",
      lifecycle: "DRAFT_PROPOSAL",
      sceneDraftIds,
      chapterDraftIds: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      provenance: [makeProvenance("stage4-chapter-run", "FIXTURE")],
      idempotencyKey: runKey,
      writerWorkerId,
      workerRole: "WRITER",
      repairCount: 0,
      maxRepairs: DEFAULT_MAX_REPAIRS,
      safety: DRAFT_SAFETY_FLAGS,
      canonSeparation: DRAFT_CANON_SEPARATION,
      notes: ["Chapter drafting — DRAFT != CANON"],
    };
  }

  const chapter: ChapterDraft = {
    id: newBookId("cdraft"),
    bibleId: opts.bibleId,
    bookId: bible.bookId,
    chapterNumber: opts.chapterNumber,
    sceneDraftIds,
    sceneIds,
    lifecycle: "DRAFT_PROPOSAL",
    manuscriptText: "",
    version: 1,
    createdAt: now,
    updatedAt: now,
    provenance: [makeProvenance(key, "FIXTURE")],
    idempotencyKey: key,
    writerWorkerId,
    workerRole: "WRITER",
    repairCount: 0,
    maxRepairs: DEFAULT_MAX_REPAIRS,
    draftRunId: run.id,
    repairs: [],
    issues: [],
    source: "FIXTURE",
    safety: DRAFT_SAFETY_FLAGS,
    canonSeparation: DRAFT_CANON_SEPARATION,
  };

  run = {
    ...run,
    kind: "CHAPTER",
    chapterDraftIds: Array.from(new Set([...run.chapterDraftIds, chapter.id])),
    sceneDraftIds: Array.from(new Set([...run.sceneDraftIds, ...sceneDraftIds])),
    updatedAt: now,
    version: run.version + 1,
  };
  await saveChapterDraft(chapter);
  await saveDraftRun(run);

  return {
    ok: true,
    text: `ChapterDraft ${chapter.id} → DRAFT_PROPOSAL (${sceneDraftIds.length} scenes; canon untouched)`,
    chapterDraft: chapter,
    draftRun: run,
  };
}

export async function assembleChapter(opts: {
  chapterDraftId: string;
}): Promise<{ ok: boolean; text: string; chapterDraft?: ChapterDraft }> {
  const chapter = await getChapterDraft(opts.chapterDraftId);
  if (!chapter) return { ok: false, text: "ChapterDraft not found" };
  const parts: string[] = [];
  for (const id of chapter.sceneDraftIds) {
    const s = await getSceneDraft(id);
    if (!s) continue;
    const prose = s.proposal?.prose || s.prose;
    parts.push(`## Scene ${s.sceneId}\n\n${prose}`);
  }
  const manuscriptText = [
    `# Chapter ${chapter.chapterNumber}`,
    "",
    ...parts,
  ].join("\n");
  const next: ChapterDraft = {
    ...chapter,
    manuscriptText,
    lifecycle:
      chapter.lifecycle === "PLANNED_SCENE" ? "DRAFT_PROPOSAL" : chapter.lifecycle,
    updatedAt: nowIso(),
    version: chapter.version + 1,
  };
  await saveChapterDraft(next);
  return {
    ok: true,
    text: `Assembled chapter ${next.chapterNumber} (${manuscriptText.split(/\s+/).length} words) — still DRAFT != CANON`,
    chapterDraft: next,
  };
}

export async function verifyChapter(opts: {
  chapterDraftId: string;
  verifierWorkerId?: string;
}): Promise<{ ok: boolean; text: string; chapterDraft?: ChapterDraft }> {
  const verifierWorkerId = opts.verifierWorkerId || "worker_verification_1";
  const chapter = await getChapterDraft(opts.chapterDraftId);
  if (!chapter) return { ok: false, text: "ChapterDraft not found" };

  if (verifierWorkerId === chapter.writerWorkerId) {
    return { ok: false, text: "BLOCKED: independent verifier enforced" };
  }

  let assembled = chapter;
  if (!chapter.manuscriptText) {
    const a = await assembleChapter({ chapterDraftId: chapter.id });
    if (!a.ok || !a.chapterDraft) return a;
    assembled = a.chapterDraft;
  }

  const issues: DraftIssue[] = [];
  for (const id of assembled.sceneDraftIds) {
    const v = await verifySceneDraft({
      sceneDraftId: id,
      verifierWorkerId,
    });
    if (v.sceneDraft?.issues) issues.push(...v.sceneDraft.issues);
  }
  if (/\[\[NO_OBJECTIVE\]\]|CHAPTER_OBJECTIVE_FAILURE/i.test(assembled.manuscriptText)) {
    issues.push({
      id: newBookId("dissue"),
      code: "CHAPTER_OBJECTIVE_FAILURE",
      severity: "HIGH",
      status: "OPEN",
      title: "Chapter objective failure",
      explanation: "Chapter manuscript fails purpose check",
      proposedFix: "Repair chapter scenes",
      blocking: true,
    });
  }

  const blocking = issues.some((i) => i.blocking && i.status === "OPEN");
  const lifecycle = blocking ? "REPAIR_REQUIRED" : "VERIFIED_DRAFT";
  const next: ChapterDraft = {
    ...assembled,
    lifecycle,
    issues,
    verifierWorkerId,
    verification: {
      id: newBookId("dver"),
      chapterDraftId: assembled.id,
      ok: !blocking,
      lifecycle,
      issues,
      blocking,
      verifierWorkerId,
      writerWorkerId: assembled.writerWorkerId,
      createdAt: nowIso(),
      checks: [{ id: "chapter", ok: !blocking, detail: lifecycle }],
    },
    updatedAt: nowIso(),
    version: assembled.version + 1,
  };
  await saveChapterDraft(next);
  return {
    ok: !blocking,
    text: `ChapterDraft ${next.id} → ${lifecycle} (canon untouched)`,
    chapterDraft: next,
  };
}

export async function repairChapter(opts: {
  chapterDraftId: string;
  writerWorkerId?: string;
}): Promise<{ ok: boolean; text: string; chapterDraft?: ChapterDraft }> {
  const chapter = await getChapterDraft(opts.chapterDraftId);
  if (!chapter) return { ok: false, text: "ChapterDraft not found" };
  if (chapter.repairCount >= chapter.maxRepairs) {
    return {
      ok: false,
      text: `BLOCKED: repair loop bounded (${chapter.repairCount}/${chapter.maxRepairs})`,
      chapterDraft: chapter,
    };
  }
  for (const id of chapter.sceneDraftIds) {
    const s = await getSceneDraft(id);
    if (s && s.lifecycle === "REPAIR_REQUIRED") {
      await repairSceneDraft({
        sceneDraftId: id,
        writerWorkerId: opts.writerWorkerId,
      });
    }
  }
  const reassembled = await assembleChapter({ chapterDraftId: chapter.id });
  if (!reassembled.chapterDraft) return reassembled;
  const next: ChapterDraft = {
    ...reassembled.chapterDraft,
    lifecycle: "DRAFT_PROPOSAL",
    repairCount: chapter.repairCount + 1,
    issues: [],
    updatedAt: nowIso(),
    version: reassembled.chapterDraft.version + 1,
  };
  await saveChapterDraft(next);
  return {
    ok: true,
    text: `Chapter repair ${next.repairCount}/${next.maxRepairs} → DRAFT_PROPOSAL`,
    chapterDraft: next,
  };
}

export async function acceptChapter(opts: {
  chapterDraftId: string;
  michaelApproval?: boolean;
}): Promise<{ ok: boolean; text: string; chapterDraft?: ChapterDraft }> {
  assertAcceptedMayMutateCanon();
  const chapter = await getChapterDraft(opts.chapterDraftId);
  if (!chapter) return { ok: false, text: "ChapterDraft not found" };
  if (chapter.lifecycle !== "VERIFIED_DRAFT") {
    return {
      ok: false,
      text: `BLOCKED: chapter accept requires VERIFIED_DRAFT (got ${chapter.lifecycle})`,
    };
  }
  if ((chapter.issues || []).some((i) => i.blocking && i.status === "OPEN")) {
    return { ok: false, text: "BLOCKED: blocking chapter issues remain" };
  }

  for (const id of chapter.sceneDraftIds) {
    const s = await getSceneDraft(id);
    if (s && s.lifecycle === "VERIFIED_DRAFT") {
      await acceptSceneDraft({
        sceneDraftId: id,
        michaelApproval: opts.michaelApproval,
      });
    }
  }

  const bible = await getBible(chapter.bibleId);
  if (!bible) return { ok: false, text: "Bible missing" };
  if (!mayMutateCanon("ACCEPTED_CANON")) {
    return { ok: false, text: "BLOCKED: mayMutateCanon failed" };
  }
  const now = nowIso();
  const fact: CanonFact = {
    ...baseMeta({
      prefix: "bcfact",
      bookId: bible.bookId,
      blueprintId: bible.blueprintId,
      source: "DERIVED",
      status: "CONFIRMED",
      affectedChapters: [chapter.chapterNumber],
      michaelDecisions: ["Stage 4 chapter acceptance"],
    }),
    entryType: "PLOT_FACT",
    key: `accepted_chapter:${chapter.chapterNumber}`,
    value: `Accepted chapter ${chapter.chapterNumber} draft ${chapter.id}`,
    factStatus: "CONFIRMED",
    domain: "STORY_CANON",
    canonProvenance: {
      origin: "CHAPTER_ACCEPTANCE",
      sourceRef: chapter.id,
      timestamp: now,
    },
  };
  let nextBible = upsertCanonFact(bible, fact);
  nextBible = {
    ...nextBible,
    chapterMemories: nextBible.chapterMemories.map((cm) =>
      cm.chapterNumber === chapter.chapterNumber
        ? {
            ...cm,
            summary: `${cm.summary} | Chapter accepted`,
            acceptedFacts: [...cm.acceptedFacts, fact.id],
            draftGate: "ACCEPTED_CANON",
            updatedAt: now,
          }
        : cm,
    ),
    updatedAt: now,
    version: nextBible.version + 1,
  };
  await saveBible(nextBible);

  const next: ChapterDraft = {
    ...chapter,
    lifecycle: "ACCEPTED_CANON",
    updatedAt: now,
    version: chapter.version + 1,
  };
  await saveChapterDraft(next);
  return {
    ok: true,
    text: `ChapterDraft ${next.id} → ACCEPTED_CANON (CHAPTER_ACCEPTANCE)`,
    chapterDraft: next,
  };
}

export async function listChapterScenes(bibleId: string, chapterNumber: number) {
  return (await listSceneDrafts(bibleId)).filter(
    (s) => s.chapterNumber === chapterNumber,
  );
}
