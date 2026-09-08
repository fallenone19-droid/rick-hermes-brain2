/**
 * Command Center / Control Deck read models — no publish / KDP / manuscript.
 */
import {
  getLatestMarketRun,
  getSelected,
  listConcepts,
  listDecisions,
  listMarketRuns,
} from "./persistence";
import {
  listBlueprints,
  listInterviews,
} from "./blueprint-persistence";
import { listBibles } from "./continuity-persistence";
import {
  listChapterDrafts,
  listDraftRuns,
  listSceneDrafts,
} from "./drafting-persistence";
import { listRuns as listEditorialRuns, listProposals as listEditProposals } from "./editorial-persistence";
import { listPublishingPackages, listPublishingRuns } from "./publishing-persistence";

export async function getBooksDashboard() {
  const run = await getLatestMarketRun();
  const concepts = await listConcepts();
  const selected = await getSelected();
  const decisions = await listDecisions();
  const interviews = await listInterviews();
  const blueprints = await listBlueprints();
  const bibles = await listBibles();
  const draftRuns = await listDraftRuns();
  const sceneDrafts = await listSceneDrafts();
  const chapterDrafts = await listChapterDrafts();
  const editorialRuns = await listEditorialRuns();
  const editProposals = await listEditProposals();
  const publishingPackages = await listPublishingPackages();
  const publishingRuns = await listPublishingRuns();
  return {
    latestRunId: run?.id || null,
    freshness: run?.freshness || "UNKNOWN",
    safety: {
      manuscriptDrafting: "DISABLED",
      chapterDrafting: "ENABLED",
      sceneDrafting: "ENABLED",
      publishingPrep: "ENABLED",
      autonomousPublishing: "DISABLED",
      kdpRetailerActions: "DISABLED",
      autonomousSpending: "DISABLED",
      productionDeployment: "DISABLED",
      fullBookOneShot: "DISABLED",
      editorial: "ENABLED",
      editorialAcceptMutatesCanon: "GATED",
    },
    allowedUiActions: [
      "Review",
      "Select for Author Interview",
      "Answer Interview",
      "Generate Blueprint",
      "Approve Blueprint",
      "Generate Book Bible",
      "Approve Book Bible",
      "Reject",
      "Defer",
      "View Evidence",
      "Refine",
      "View Drafts",
      "Draft Scene",
      "Draft Chapter",
      "Start Editorial Run",
      "Propose Edit",
      "Verify Edit",
      "Accept Edit (Michael/operator gated)",
      "Reject Edit",
      "Assemble Publishing Prep Package",
      "View Publishing Prep",
    ],
    forbiddenUiActions: [
      "Publish",
      "Upload to KDP",
      "Draft Manuscript",
      "Generate Full Book",
      "Buy Ads",
      "Accept Retailer Terms",
      "Create Production Listing",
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
      needsMichael: [
        ...concepts
          .filter((c) =>
            ["NEEDS_INPUT", "READY_FOR_REVIEW", "DRAFT_CONCEPT"].includes(
              c.status,
            ),
          )
          .map(summarizeConcept),
        ...interviews
          .filter((i) =>
            ["WAITING_FOR_MICHAEL", "BLOCKED"].includes(i.status),
          )
          .map((i) => ({
            conceptId: i.bookConceptId,
            title: `Interview ${i.id}`,
            bookType: "",
            genre: "",
            hook: i.status,
            overall: "",
            confidence: "",
            status: i.status,
            createdAt: i.createdAt,
            unknowns: i.remainingUnknowns,
          })),
      ],
      selectedConcept: selected,
      readyForAuthorInterview: concepts
        .filter((c) => c.status === "READY_FOR_AUTHOR_INTERVIEW")
        .map(summarizeConcept),
      authorInterviews: interviews.slice(0, 10).map((i) => ({
        id: i.id,
        conceptId: i.bookConceptId,
        status: i.status,
        remaining: i.remainingUnknowns.length,
      })),
      blueprints: blueprints.slice(0, 10).map((b) => ({
        id: b.id,
        version: b.version,
        status: b.status,
        title: b.workingTitle,
        verification: b.verification?.status,
      })),
      readyForBookBible: blueprints
        .filter((b) => b.status === "READY_FOR_BOOK_BIBLE")
        .map((b) => ({
          id: b.id,
          version: b.version,
          title: b.workingTitle,
        })),
      bookBibles: bibles.slice(0, 10).map((b) => ({
        id: b.id,
        version: b.version,
        status: b.status,
        title: b.workingTitle,
        continuityScore: b.continuityScore,
        openIssues: b.issues.filter((i) => i.issueStatus === "OPEN").length,
      })),
      continuityIssues: bibles.flatMap((b) =>
        b.issues
          .filter((i) => i.issueStatus === "OPEN")
          .slice(0, 10)
          .map((i) => ({
            bibleId: b.id,
            severity: i.severity,
            code: i.code,
            title: i.title,
          })),
      ),
      openThreads: bibles.flatMap((b) =>
        b.threads
          .filter((t) =>
            ["OPEN", "ACTIVE", "DORMANT"].includes(t.threadStatus),
          )
          .slice(0, 10)
          .map((t) => ({
            bibleId: b.id,
            threadId: t.threadId,
            status: t.threadStatus,
            description: t.description,
          })),
      ),
      readyForDraftingFactory: bibles
        .filter((b) => b.status === "READY_FOR_DRAFTING_FACTORY")
        .map((b) => ({
          id: b.id,
          version: b.version,
          title: b.workingTitle,
        })),
      draftRuns: draftRuns.slice(0, 20).map((r) => ({
        id: r.id,
        bibleId: r.bibleId,
        kind: r.kind,
        lifecycle: r.lifecycle,
        chapterNumber: r.chapterNumber,
        updatedAt: r.updatedAt,
      })),
      sceneDrafts: sceneDrafts.slice(0, 20).map((d) => ({
        id: d.id,
        bibleId: d.bibleId,
        sceneId: d.sceneId,
        chapterNumber: d.chapterNumber,
        lifecycle: d.lifecycle,
        repairCount: d.repairCount,
      })),
      chapterDrafts: chapterDrafts.slice(0, 20).map((d) => ({
        id: d.id,
        bibleId: d.bibleId,
        chapterNumber: d.chapterNumber,
        lifecycle: d.lifecycle,
        sceneCount: d.sceneDraftIds.length,
      })),
      editorialRuns: editorialRuns.slice(0, 20).map((r) => ({
        id: r.id,
        bibleId: r.bibleId,
        status: r.status,
        manuscriptVersion: r.manuscriptVersion,
        bibleVersion: r.bibleVersion,
        proposalCount: r.proposalIds.length,
        acceptedCount: r.acceptedCount,
        rejectedCount: r.rejectedCount,
      })),
      editProposals: editProposals.slice(0, 40).map((p) => ({
        id: p.id,
        runId: p.runId,
        bibleId: p.bibleId,
        type: p.type,
        lifecycle: p.lifecycle,
        chapterNumber: p.chapterNumber ?? null,
        sceneId: p.sceneId ?? null,
        canonImpact: p.canonImpact,
        decision: p.decision?.decision ?? null,
      })),
      acceptedEdits: editProposals
        .filter((p) => p.lifecycle === "ACCEPTED")
        .slice(0, 20)
        .map((p) => ({ id: p.id, bibleId: p.bibleId, type: p.type })),
      rejectedEdits: editProposals
        .filter((p) => p.lifecycle === "REJECTED")
        .slice(0, 20)
        .map((p) => ({ id: p.id, bibleId: p.bibleId, type: p.type })),
      publishingPackages: publishingPackages.slice(0, 20).map((p) => ({
        id: p.id,
        bookId: p.bookId,
        title: p.title,
        readiness: p.readiness,
        manuscriptVersion: p.manuscriptVersion,
        status: p.status,
        unresolvedCount: p.unresolvedIssues.length,
        updatedAt: p.updatedAt,
      })),
      publishingRuns: publishingRuns.slice(0, 20).map((r) => ({
        id: r.id,
        bookId: r.bookId,
        packageId: r.packageId,
        status: r.status,
        startedAt: r.startedAt,
        completedAt: r.completedAt,
      })),
      rejected: concepts
        .filter((c) => c.status === "REJECTED")
        .map(summarizeConcept),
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

export async function getBooksInterviewView() {
  const interviews = await listInterviews();
  return {
    interviews: interviews.map((i) => ({
      id: i.id,
      conceptId: i.bookConceptId,
      status: i.status,
      decisions: i.decisions.map((d) => d.decision),
      remainingUnknowns: i.remainingUnknowns,
      conflicts: i.conflicts,
      updatedAt: i.updatedAt,
    })),
  };
}

export async function getBooksBibleView() {
  const bibles = await listBibles();
  return {
    bibles: bibles.map((b) => ({
      id: b.id,
      version: b.version,
      status: b.status,
      title: b.workingTitle,
      continuityScore: b.continuityScore,
      characters: b.characters.length,
      threads: b.threads.length,
      openIssues: b.issues.filter((i) => i.issueStatus === "OPEN").length,
      openQuestions: b.openQuestions.filter((q) => q.questionStatus !== "RESOLVED")
        .length,
      verification: b.verification?.verificationStatus,
    })),
    note: "Canonical bibles under .hermes/memory/books/bibles/ — no Draft Chapter",
  };
}

export async function getBooksContinuityView() {
  const bibles = await listBibles();
  return {
    issues: bibles.flatMap((b) =>
      b.issues.map((i) => ({
        bibleId: b.id,
        code: i.code,
        severity: i.severity,
        status: i.issueStatus,
        title: i.title,
      })),
    ),
    scores: bibles.map((b) => ({
      bibleId: b.id,
      score: b.continuityScore,
    })),
  };
}

export async function getBooksTimelineView() {
  const bibles = await listBibles();
  return {
    timelines: bibles.map((b) => ({
      bibleId: b.id,
      events: b.timeline.map((e) => ({
        event: e.event,
        when: e.when,
        location: e.location,
        chapter: e.chapter,
      })),
    })),
  };
}

export async function getBooksThreadsView() {
  const bibles = await listBibles();
  return {
    threads: bibles.flatMap((b) =>
      b.threads.map((t) => ({
        bibleId: b.id,
        threadId: t.threadId,
        status: t.threadStatus,
        type: t.threadType,
        description: t.description,
        plannedResolution: t.plannedResolution,
      })),
    ),
    setupsPayoffs: bibles.flatMap((b) =>
      b.setupsPayoffs.map((s) => ({
        bibleId: b.id,
        status: s.linkStatus,
        setup: s.setup,
        payoff: s.intendedPayoff,
      })),
    ),
  };
}

export async function getBooksBlueprintView() {
  const blueprints = await listBlueprints();
  return {
    blueprints: blueprints.map((b) => ({
      id: b.id,
      version: b.version,
      status: b.status,
      title: b.workingTitle,
      structure: b.structure.kind,
      chapters: b.chapters.length,
      verification: b.verification?.status,
      redTeam: b.verification?.redTeam.length || 0,
      lengthMathOk: b.lengthMathOk,
      commercialAlignment: b.commercialAlignment,
    })),
  };
}
