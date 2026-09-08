/**
 * Accept / reject scene drafts. Only ACCEPTED_CANON mutates Stage 3 canon.
 */
import { mayMutateCanon, upsertCanonFact } from "./canon-store";
import { baseMeta } from "./continuity";
import { getBible, saveBible } from "./continuity-persistence";
import { assertAcceptedMayMutateCanon } from "./drafting-gates";
import { getSceneDraft, saveSceneDraft } from "./drafting-persistence";
import { newBookId, nowIso } from "./ids";
import type { CanonFact } from "./stage3-contracts";
import type { SceneDraft } from "./stage4-contracts";

export async function acceptSceneDraft(opts: {
  sceneDraftId: string;
  michaelApproval?: boolean;
}): Promise<{ ok: boolean; text: string; sceneDraft?: SceneDraft }> {
  assertAcceptedMayMutateCanon();
  if (opts.michaelApproval === false) {
    return { ok: false, text: "BLOCKED: Michael approval required for acceptance" };
  }
  const scene = await getSceneDraft(opts.sceneDraftId);
  if (!scene) return { ok: false, text: `SceneDraft ${opts.sceneDraftId} not found` };

  if (scene.lifecycle === "ACCEPTED_CANON") {
    return { ok: true, text: `Idempotent: already ACCEPTED_CANON`, sceneDraft: scene };
  }
  if (scene.lifecycle !== "VERIFIED_DRAFT") {
    return {
      ok: false,
      text: `BLOCKED: acceptance requires VERIFIED_DRAFT (got ${scene.lifecycle})`,
    };
  }
  const openBlocking = (scene.verification?.issues || scene.issues || []).filter(
    (i) => i.blocking && i.status === "OPEN",
  );
  if (openBlocking.length) {
    return {
      ok: false,
      text: `BLOCKED: HIGH/CRITICAL issues block acceptance (${openBlocking.map((b) => b.code).join(",")})`,
    };
  }
  if (!mayMutateCanon("ACCEPTED_CANON")) {
    return { ok: false, text: "BLOCKED: mayMutateCanon(ACCEPTED_CANON) failed" };
  }

  const bible = await getBible(scene.bibleId);
  if (!bible) return { ok: false, text: "Bible missing" };

  const now = nowIso();
  const fact: CanonFact = {
    ...baseMeta({
      prefix: "bcfact",
      bookId: bible.bookId,
      blueprintId: bible.blueprintId,
      source: "DERIVED",
      status: "CONFIRMED",
      affectedChapters: [scene.chapterNumber],
      affectedScenes: [scene.sceneId],
      michaelDecisions: ["Stage 4 scene acceptance"],
    }),
    entryType: "PLOT_FACT",
    key: `accepted_scene:${scene.sceneId}`,
    value: `Accepted scene ${scene.sceneId} ch${scene.chapterNumber}: ${scene.prose.slice(0, 160)}`,
    factStatus: "CONFIRMED",
    domain: "STORY_CANON",
    canonProvenance: {
      origin: "SCENE_ACCEPTANCE",
      sourceRef: scene.id,
      timestamp: now,
    },
  };

  let nextBible = upsertCanonFact(bible, fact);
  nextBible = {
    ...nextBible,
    scenes: nextBible.scenes.map((s) =>
      s.sceneId === scene.sceneId
        ? {
            ...s,
            proseNote: `ACCEPTED_CANON draft=${scene.id}`,
            newFacts: [...s.newFacts, `accepted:${scene.id}`],
            updatedAt: now,
          }
        : s,
    ),
    chapterMemories: nextBible.chapterMemories.map((cm) =>
      cm.chapterNumber === scene.chapterNumber
        ? {
            ...cm,
            summary: `${cm.summary} | Accepted scene ${scene.sceneId}`,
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

  const next: SceneDraft = {
    ...scene,
    lifecycle: "ACCEPTED_CANON",
    updatedAt: now,
    version: scene.version + 1,
  };
  await saveSceneDraft(next);

  try {
    const { recordOutcome } = await import("@/lib/rick-feedback");
    await recordOutcome({
      projectId: scene.bibleId,
      qualitativeResult: "book_scene_draft_accepted",
      source: "SYSTEM_RESULT",
      sourceRefs: [scene.id],
      limitations: ["Stage 4 drafting factory feedback"],
      idempotencyKey: `books-stage4:${scene.id}:ACCEPTED`,
    });
  } catch {
    /* optional */
  }

  return {
    ok: true,
    text: [
      `SceneDraft ${next.id} → ACCEPTED_CANON`,
      `Canon updated via SCENE_ACCEPTANCE (${fact.id})`,
      "AUTONOMOUS PUBLISHING: DISABLED · KDP: DISABLED",
    ].join("\n"),
    sceneDraft: next,
  };
}

export async function rejectSceneDraft(opts: {
  sceneDraftId: string;
  reason?: string;
}): Promise<{ ok: boolean; text: string; sceneDraft?: SceneDraft }> {
  const scene = await getSceneDraft(opts.sceneDraftId);
  if (!scene) return { ok: false, text: `SceneDraft ${opts.sceneDraftId} not found` };
  const bibleBefore = await getBible(scene.bibleId);
  const factCount = bibleBefore?.canonFacts.length ?? 0;
  const next: SceneDraft = {
    ...scene,
    lifecycle: "REJECTED",
    updatedAt: nowIso(),
    version: scene.version + 1,
    issues: [
      ...scene.issues,
      {
        id: newBookId("dissue"),
        code: "REJECTED",
        severity: "INFO",
        status: "RESOLVED",
        title: "Rejected",
        explanation: opts.reason || "Rejected by Michael/operator",
        proposedFix: "Revise or discard",
        blocking: false,
      },
    ],
  };
  await saveSceneDraft(next);
  const bibleAfter = await getBible(scene.bibleId);
  if ((bibleAfter?.canonFacts.length ?? 0) !== factCount) {
    return { ok: false, text: "ERROR: reject mutated canon unexpectedly" };
  }
  return {
    ok: true,
    text: `SceneDraft ${next.id} → REJECTED (canon unchanged)`,
    sceneDraft: next,
  };
}
