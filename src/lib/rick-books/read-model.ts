/**
 * Command Center / Control Deck read models — no publish / KDP actions.
 */
import {
  getLatestMarketRun,
  getSelected,
  listConcepts,
  listDecisions,
  listMarketRuns,
} from "./persistence";

export async function getBooksDashboard() {
  const run = await getLatestMarketRun();
  const concepts = await listConcepts();
  const selected = await getSelected();
  const decisions = await listDecisions();
  return {
    latestRunId: run?.id || null,
    freshness: run?.freshness || "UNKNOWN",
    safety: {
      manuscriptDrafting: "DISABLED",
      autonomousPublishing: "DISABLED",
      kdpRetailerActions: "DISABLED",
      autonomousSpending: "DISABLED",
      productionDeployment: "DISABLED",
    },
    allowedUiActions: [
      "Review",
      "Select for Author Interview",
      "Reject",
      "Defer",
      "View Evidence",
      "Refine",
    ],
    forbiddenUiActions: [
      "Publish",
      "Upload to KDP",
      "Draft Manuscript",
      "Generate Full Book",
      "Buy Ads",
    ],
    buckets: {
      marketOpportunities: (run?.opportunities || []).slice(0, 10).map((o) => ({
        id: o.id,
        title: o.title,
        genre: o.genre,
        status: o.status,
        confidence: o.confidence,
      })),
      concepts: concepts
        .filter((c) => c.status !== "REJECTED")
        .slice(0, 20)
        .map(summarizeConcept),
      needsMichael: concepts.filter((c) =>
        ["NEEDS_INPUT", "READY_FOR_REVIEW", "DRAFT_CONCEPT"].includes(c.status),
      ).map(summarizeConcept),
      selectedConcept: selected,
      readyForAuthorInterview: concepts
        .filter((c) => c.status === "READY_FOR_AUTHOR_INTERVIEW")
        .map(summarizeConcept),
      rejected: concepts.filter((c) => c.status === "REJECTED").map(summarizeConcept),
    },
    insufficientEvidence: run?.insufficientEvidence || [],
    decisions: decisions.slice(0, 20),
    notes: run?.notes || [],
    verification: run?.verification || null,
  };
}

function summarizeConcept(c: {
  id: string;
  workingTitle: string;
  bookType: string;
  genre: string;
  oneSentenceHook: string;
  score: { overall: string };
  confidence: string;
  status: string;
  createdAt: string;
  unknowns: string[];
}) {
  return {
    conceptId: c.id,
    title: c.workingTitle,
    bookType: c.bookType,
    genre: c.genre,
    hook: c.oneSentenceHook,
    overall: c.score.overall,
    confidence: c.confidence,
    status: c.status,
    createdAt: c.createdAt,
    unknowns: c.unknowns,
  };
}

export async function getBooksMarketView() {
  const runs = await listMarketRuns(10);
  return {
    runs: runs.map((r) => ({
      id: r.id,
      runType: r.runType,
      intent: r.intent,
      freshness: r.freshness,
      mode: r.mode,
      opportunityCount: r.opportunities.length,
      conceptCount: r.conceptIds.length,
      createdAt: r.createdAt,
      ok: r.ok,
    })),
  };
}

export async function getBooksConceptsView() {
  const concepts = await listConcepts();
  return {
    concepts: concepts.map(summarizeConcept),
    note: "Canonical store authoritative — Obsidian is projection only",
  };
}
