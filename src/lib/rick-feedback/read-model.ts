/**
 * Control Deck–compatible read model (no UI coupling).
 */
import {
  listConfidenceChanges,
  listDecisions,
  listExpectations,
  listOutcomes,
  listEvaluations,
  getProfile,
  listProfiles,
  listLessons,
} from "./persistence";
import { listFeedbackEvents } from "./events";
import { listAttention } from "@/lib/rick-scout/attention";

export async function listRecentOutcomes(limit = 20) {
  const all = await listOutcomes();
  return all.sort((a, b) => b.observedAt.localeCompare(a.observedAt)).slice(0, limit);
}

export async function listExpectationMisses(limit = 20) {
  const evals = await listEvaluations();
  return evals
    .filter((e) => e.result === "MISSED")
    .sort((a, b) => b.evaluatedAt.localeCompare(a.evaluatedAt))
    .slice(0, limit);
}

export async function listConfidenceChangesRead(limit = 20) {
  const all = await listConfidenceChanges();
  return all.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export async function listKillRecommendations(limit = 20) {
  const dec = await listDecisions();
  return dec
    .filter((d) => d.action === "KILL_RECOMMENDED")
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

export async function listRevisitRecommendations(limit = 20) {
  const dec = await listDecisions();
  return dec
    .filter((d) => d.action === "REVISIT_RECOMMENDED")
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

export async function listFeedbackAttention() {
  const items = await listAttention({ status: "OPEN" });
  return items.filter((i) =>
    /VALIDATION_FAILED|KILL_RECOMMENDED|OUTCOME_INCONCLUSIVE|MANUAL_DATA|STRATEGIC/i.test(
      i.title + i.detail,
    ),
  );
}

export async function getOpportunityFeedbackHistory(opportunityId: string) {
  const profile = await getProfile(opportunityId);
  const expectations = await listExpectations({ opportunityId });
  const outcomes = await listOutcomes({ opportunityId });
  const events = (await listFeedbackEvents(100)).filter(
    (e) => e.opportunityId === opportunityId,
  );
  return { profile, expectations, outcomes, events };
}

export async function getFeedbackDashboardSnapshot() {
  const profiles = await listProfiles();
  const misses = await listExpectationMisses(100);
  const kills = await listKillRecommendations(100);
  const revisits = await listRevisitRecommendations(100);
  const outcomes = await listRecentOutcomes(100);
  const lessons = await listLessons();
  return {
    at: new Date().toISOString(),
    opportunityProfiles: profiles.length,
    recentOutcomes: outcomes.length,
    expectationMisses: misses.length,
    killRecommendations: kills.length,
    revisitRecommendations: revisits.length,
    lessons: lessons.length,
    note: "Feedback Loops Stage 1 read model — no secrets; no fake events",
  };
}
