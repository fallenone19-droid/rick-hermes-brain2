/**
 * Scene drafting — Writer produces DRAFT_PROPOSAL. Never mutates canon.
 */
import { buildDraftingContextPackage } from "./continuity-read-model";
import {
  assertProposalDoesNotMutateCanon,
  requireContextPackage,
  requireReadyBible,
} from "./drafting-gates";
import {
  getDraftRunByKey,
  getSceneDraftByKey,
  saveDraftRun,
  saveSceneDraft,
} from "./drafting-persistence";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";
import { buildScenePlan } from "./scene-plan";
import {
  DRAFT_CANON_SEPARATION,
  DRAFT_SAFETY_FLAGS,
  type DraftInjectFlags,
  type DraftRun,
  type SceneDraft,
} from "./stage4-contracts";

const DEFAULT_MAX_REPAIRS = 2;

export type DraftSceneOpts = {
  bibleId: string;
  chapterNumber: number;
  sceneId?: string;
  mode?: "fixture";
  inject?: DraftInjectFlags | string[];
  idempotencyKey?: string;
  writerWorkerId?: string;
};

function injectToMarkers(inject?: DraftInjectFlags | string[]): string[] {
  if (!inject) return [];
  if (Array.isArray(inject)) return inject;
  const out: string[] = [];
  const map: Array<[keyof DraftInjectFlags, string]> = [
    ["leak", "LEAK:secret"],
    ["pov", "POV:wrong"],
    ["dead", "DEAD:ghost"],
    ["timeline", "TIMELINE:impossible"],
    ["world", "WORLD:break"],
    ["term", "TERM:drift"],
    ["style", "STYLE:drift"],
    ["voice", "VOICE:drift"],
    ["research", "RESEARCH:bad"],
    ["highStakes", "HIGHSTAKES:claim"],
    ["repeatExpo", "REPEAT_EXPO"],
    ["repeatDesc", "REPEAT_DESC"],
    ["repeatEmo", "REPEAT_EMO"],
    ["repeatDialogue", "REPEAT_DIALOGUE"],
    ["filler", "FILLER"],
    ["abrupt", "ABRUPT"],
    ["noObjective", "NO_OBJECTIVE"],
    ["droppedThread", "DROPPED_THREAD"],
    ["missedPayoff", "MISSED_PAYOFF"],
    ["clueUnfair", "CLUE_UNFAIR"],
  ];
  for (const [k, marker] of map) {
    if (inject[k]) out.push(marker);
  }
  return out;
}

function fixtureProse(opts: {
  plan: ReturnType<typeof buildScenePlan>;
  markers: string[];
}): string {
  const who = opts.plan.characters[0] || "The protagonist";
  const markers = opts.markers.map((m) => `[[${m}]]`).join(" ");
  return [
    `${who} moved through ${opts.plan.location}, holding to the chapter purpose: ${opts.plan.objective}.`,
    `The scene kept POV (${opts.plan.pov}) tight and refused to invent canon.`,
    opts.plan.beats.map((b, i) => `(${i + 1}) ${b}`).join(" "),
    markers,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
}

export async function draftScene(opts: DraftSceneOpts): Promise<{
  ok: boolean;
  text: string;
  sceneDraft?: SceneDraft;
  draftRun?: DraftRun;
}> {
  assertProposalDoesNotMutateCanon();
  const writerWorkerId = opts.writerWorkerId || "worker_writer_1";
  const gate = await requireReadyBible(opts.bibleId);
  if (!gate.ok) return { ok: false, text: gate.reason };

  const key =
    opts.idempotencyKey ||
    `scene:${opts.bibleId}:ch${opts.chapterNumber}:${opts.sceneId || "sc1"}`;
  const existing = await getSceneDraftByKey(key);
  if (existing) {
    return {
      ok: true,
      text: `Idempotent resume SceneDraft ${existing.id} lifecycle=${existing.lifecycle}`,
      sceneDraft: existing,
    };
  }

  const bible = gate.bible;
  const pkg = buildDraftingContextPackage({
    bible,
    chapterNumber: opts.chapterNumber,
    sceneId: opts.sceneId,
  });
  const ctxGate = requireContextPackage(pkg);
  if (!ctxGate.ok) return { ok: false, text: ctxGate.reason };

  const plan = buildScenePlan({
    bible,
    context: pkg,
    chapterNumber: opts.chapterNumber,
    sceneId: opts.sceneId,
  });
  const markers = injectToMarkers(opts.inject);
  const prose = fixtureProse({ plan, markers });
  const now = nowIso();
  const runKey = `run:${opts.bibleId}:ch${opts.chapterNumber}`;
  let run = await getDraftRunByKey(runKey);
  if (!run) {
    run = {
      id: newBookId("drun"),
      bibleId: bible.id,
      bookId: bible.bookId,
      chapterNumber: opts.chapterNumber,
      kind: "SCENE",
      lifecycle: "DRAFT_PROPOSAL",
      sceneDraftIds: [],
      chapterDraftIds: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      provenance: [makeProvenance("stage4-draft-run", "FIXTURE")],
      idempotencyKey: runKey,
      writerWorkerId,
      workerRole: "WRITER",
      repairCount: 0,
      maxRepairs: DEFAULT_MAX_REPAIRS,
      safety: DRAFT_SAFETY_FLAGS,
      canonSeparation: DRAFT_CANON_SEPARATION,
      notes: ["DRAFT != CANON"],
    };
  }

  const sceneId = newBookId("sdraft");
  const proposal = {
    id: newBookId("prop"),
    sceneDraftId: sceneId,
    prose,
    version: 1,
    createdAt: now,
    writerWorkerId,
    provenance: [makeProvenance("stage4-scene-draft", "FIXTURE")],
  };

  const scene: SceneDraft = {
    id: sceneId,
    bibleId: bible.id,
    bookId: bible.bookId,
    chapterNumber: opts.chapterNumber,
    sceneId: plan.sceneId,
    planId: plan.id,
    lifecycle: "DRAFT_PROPOSAL",
    prose,
    version: 1,
    createdAt: now,
    updatedAt: now,
    provenance: [makeProvenance(key, "FIXTURE", "DRAFT_PROPOSAL does not mutate canon")],
    idempotencyKey: key,
    writerWorkerId,
    workerRole: "WRITER",
    repairCount: 0,
    maxRepairs: DEFAULT_MAX_REPAIRS,
    draftRunId: run.id,
    proposal,
    repairs: [],
    issues: [],
    inject: Array.isArray(opts.inject) ? undefined : opts.inject,
    source: "FIXTURE",
    safety: DRAFT_SAFETY_FLAGS,
    canonSeparation: DRAFT_CANON_SEPARATION,
  };

  run = {
    ...run,
    sceneDraftIds: Array.from(new Set([...run.sceneDraftIds, scene.id])),
    lifecycle: "DRAFT_PROPOSAL",
    updatedAt: now,
    version: run.version + 1,
  };

  await saveSceneDraft(scene);
  await saveDraftRun(run);

  return {
    ok: true,
    text: [
      `SceneDraft ${scene.id} → DRAFT_PROPOSAL`,
      `Canon untouched (proposalMutatesCanon=false)`,
      `AUTONOMOUS PUBLISHING: DISABLED · KDP: DISABLED · FULL-BOOK ONE-SHOT: DISABLED`,
    ].join("\n"),
    sceneDraft: scene,
    draftRun: run,
  };
}
