/**
 * Scorecard — only propose changes from stage audit results; no inflation.
 */
import type { Scorecard, StageRun } from "./contracts";
import { loadScorecard, saveScorecard } from "./persistence";
import { buildDefaultScorecard } from "./roadmap";

export async function ensureScorecard(): Promise<Scorecard> {
  const existing = await loadScorecard();
  if (existing) return existing;
  const sc = buildDefaultScorecard();
  await saveScorecard(sc);
  return sc;
}

export function scoresMap(sc: Scorecard): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sc.scores) out[s.capability] = s.score;
  return out;
}

/**
 * Propose small honest deltas only when stage PASS and scoreAreas listed.
 * Scaffolding-only → no change unless explicitly evidenced.
 */
export function proposeScoreChanges(
  sc: Scorecard,
  run: StageRun,
  scoreAreas: string[],
  delta = 0,
): { scorecard: Scorecard; changes: Array<{ capability: string; before: number; after: number }> } {
  if (run.stageResult !== "PASS" || delta === 0 || !scoreAreas.length) {
    return { scorecard: sc, changes: [] };
  }
  const changes: Array<{ capability: string; before: number; after: number }> = [];
  const scores = sc.scores.map((s) => {
    if (!scoreAreas.includes(s.capability)) return s;
    const after = Math.min(100, s.score + delta);
    if (after === s.score) return s;
    changes.push({ capability: s.capability, before: s.score, after });
    return {
      ...s,
      score: after,
      lastVerifiedStage: run.stageId,
      updatedAt: new Date().toISOString(),
      evidence: [...s.evidence, `run ${run.runId}`].slice(-10),
      notes: s.notes,
    };
  });
  return {
    scorecard: { ...sc, scores, updatedAt: new Date().toISOString() },
    changes,
  };
}
