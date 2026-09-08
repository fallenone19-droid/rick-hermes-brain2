/**
 * Bounded repair loop — Writer only; never mutates canon.
 * Only from REPAIR_REQUIRED; returns DRAFT_PROPOSAL for re-verify.
 */
import { getSceneDraft, saveSceneDraft } from "./drafting-persistence";
import { newBookId, nowIso } from "./ids";
import type { SceneDraft } from "./stage4-contracts";

export function stripInjectMarkers(prose: string): string {
  return prose.replace(/\[\[[^\]]+\]\]/g, "").replace(/\s+/g, " ").trim();
}

export async function repairSceneDraft(opts: {
  sceneDraftId: string;
  writerWorkerId?: string;
  maxRepairs?: number;
}): Promise<{
  ok: boolean;
  text: string;
  sceneDraft?: SceneDraft;
  bounded?: boolean;
  reason?: string;
}> {
  const writerWorkerId = opts.writerWorkerId || "worker_writer_1";
  const scene = await getSceneDraft(opts.sceneDraftId);
  if (!scene) {
    return { ok: false, text: `SceneDraft ${opts.sceneDraftId} not found` };
  }

  if (scene.lifecycle !== "REPAIR_REQUIRED") {
    return {
      ok: false,
      text: `Repair only from REPAIR_REQUIRED (got ${scene.lifecycle})`,
    };
  }

  const max = opts.maxRepairs ?? scene.maxRepairs;
  if (scene.repairCount >= max) {
    return {
      ok: false,
      text: `BOUNDED: repair loop bounded (repairCount=${scene.repairCount} max=${max})`,
      sceneDraft: scene,
      bounded: true,
      reason: "BOUNDED",
    };
  }

  const before = scene.proposal?.prose || scene.prose;
  const after = stripInjectMarkers(before);
  const now = nowIso();
  const next: SceneDraft = {
    ...scene,
    lifecycle: "DRAFT_PROPOSAL",
    prose: after,
    repairCount: scene.repairCount + 1,
    maxRepairs: max,
    repairs: [
      ...scene.repairs,
      {
        id: newBookId("repair"),
        sceneDraftId: scene.id,
        attemptNumber: scene.repairCount + 1,
        beforeProse: before,
        afterProse: after,
        createdAt: now,
        writerWorkerId,
        bounded: false,
      },
    ],
    proposal: scene.proposal
      ? {
          ...scene.proposal,
          id: newBookId("prop"),
          prose: after,
          version: scene.proposal.version + 1,
          createdAt: now,
          writerWorkerId,
        }
      : undefined,
    inject: undefined,
    issues: [],
    updatedAt: now,
    version: scene.version + 1,
  };
  await saveSceneDraft(next);
  return {
    ok: true,
    text: `Repair attempt ${next.repairCount}/${max} → DRAFT_PROPOSAL (canon untouched)`,
    sceneDraft: next,
    bounded: false,
  };
}
