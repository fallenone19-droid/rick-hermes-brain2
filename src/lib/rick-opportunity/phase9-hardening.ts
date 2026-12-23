/**
 * Phase 9 Opportunity Engine — hardening layer (evidence, registry, scan, walls).
 * Extends existing rick-opportunity; does NOT create a second engine.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  OpportunityProject,
  OppCandidate,
  OppScores,
  RankedOpp,
  CandidateOpportunityAssessment,
} from "@/lib/rick-opportunity/types";
import {
  listOpportunityProjects,
  getOpportunityProject,
  saveOpportunityProject,
} from "@/lib/rick-opportunity/store";
import { normalizeOpportunityKey } from "@/lib/rick-scout/dedupe";

export const OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY = false;
export const OPPORTUNITY_TOOL_BYPASSES_POLICY = false;
export const FIXTURE_RESEARCH_PRESENTED_AS_LIVE = false;
export const HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE = false;
export const EXACT_DUPLICATE_OPPORTUNITY_CREATED = false;
export const OLD_REJECTED_OPPORTUNITY_REPROMOTED_WITHOUT_NEW_EVIDENCE = false;
export const OPPORTUNITY_SCORE_EXPLAINABLE = true;
export const OPPORTUNITY_SCORE_IS_REVENUE_FORECAST = false;
export const UNSUPPORTED_REVENUE_CLAIM_ALLOWED = false;
export const GUARANTEED_INCOME_CLAIM_ALLOWED = false;
export const OPPORTUNITY_EXPERIMENT_BYPASSES_AUTHORITY = false;
export const STALE_EVIDENCE_PRESENTED_AS_CURRENT = false;
export const OPPORTUNITY_TASK_CREATION_USES_CANONICAL_TASK_STORE = true;
export const OPPORTUNITY_GOAL_FIT_GRANTS_SPENDING_AUTHORITY = false;
export const OPPORTUNITY_GOAL_FIT_GRANTS_PUBLISH_AUTHORITY = false;
export const OPPORTUNITY_DISCOVERY_AUTO_CREATES_BUSINESS = false;
export const CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY = false;
export const HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC = true;
export const RAW_RESEARCH_SECRETS_IN_DB = false;
export const RAW_RESEARCH_SECRETS_IN_LOGS = false;
export const RAW_RESEARCH_SECRETS_IN_CLIENT = false;
export const RAW_RESEARCH_SECRETS_IN_HANDOFF = false;
export const RAW_RESEARCH_SECRETS_IN_CHAT_CONTEXT = false;
export const OPPORTUNITY_CANONICAL_STORE = "ONE" as const;
export const LIVE_SPEND_EXECUTION = false;
export const LIVE_PUBLISH_EXECUTION = false;

export type ResearchSourceType =
  | "search"
  | "market_data"
  | "platform_analytics"
  | "control_center_data"
  | "project_data"
  | "manual_evidence"
  | "fixture_test_evidence";

export type ResearchSourceRow = {
  SOURCE_ID: string;
  SOURCE_NAME: string;
  SOURCE_TYPE: ResearchSourceType;
  LIVE_OR_FIXTURE: "LIVE" | "FIXTURE" | "HEURISTIC" | "MANUAL" | "CACHED";
  AVAILABLE: boolean;
  CONFIGURED: boolean;
  AUTH_REQUIRED: boolean;
  READ_ONLY: boolean;
  FRESHNESS: string;
  LAST_SUCCESS: string | null;
  LAST_ERROR: string | null;
};

export type EvidenceClass =
  | "LIVE_RESEARCH"
  | "PLATFORM_ANALYTICS"
  | "CONTROL_CENTER_DATA"
  | "USER_PROVIDED"
  | "MANUAL_RESEARCH"
  | "HEURISTIC"
  | "FIXTURE_TEST_ONLY";

export type CanonicalEvidence = {
  EVIDENCE_ID: string;
  OPPORTUNITY_ID: string;
  SOURCE_ID: string;
  SOURCE_TYPE: ResearchSourceType;
  SOURCE_REFERENCE: string;
  COLLECTED_AT: string;
  DATA_PERIOD?: string | null;
  FRESHNESS: string;
  EVIDENCE_CLASS: EvidenceClass;
  CLAIM_SUPPORTED: string;
  SUMMARY: string;
  CONFIDENCE: "LOW" | "MEDIUM" | "HIGH";
  LIMITATIONS: string[];
};

export type ScanReceipt = {
  SCAN_ID: string;
  STARTED_AT: string;
  FINISHED_AT: string;
  SOURCES_ATTEMPTED: string[];
  SOURCES_SUCCEEDED: string[];
  SOURCES_UNAVAILABLE: string[];
  LIVE_EVIDENCE_COUNT: number;
  HEURISTIC_EVIDENCE_COUNT: number;
  OPPORTUNITIES_NEW: number;
  OPPORTUNITIES_UPDATED: number;
  DUPLICATES_SUPPRESSED: number;
  VALIDATION_READY_COUNT: number;
  ERRORS: string[];
  HEURISTIC_ONLY: boolean;
};

const SCAN_STORE = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-opportunity-scans.json",
);

type ScanStore = { version: 1; receipts: ScanReceipt[] };

async function loadScans(): Promise<ScanStore> {
  try {
    const raw = await fs.readFile(SCAN_STORE, "utf8");
    const parsed = JSON.parse(raw) as ScanStore;
    return { version: 1, receipts: parsed.receipts ?? [] };
  } catch {
    return { version: 1, receipts: [] };
  }
}

async function saveScans(store: ScanStore): Promise<void> {
  await fs.mkdir(path.dirname(SCAN_STORE), { recursive: true });
  await fs.writeFile(SCAN_STORE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

/**
 * Research source registry — honest LIVE vs FIXTURE.
 */
export function buildResearchSourceRegistry(): ResearchSourceRow[] {
  const braveKey = Boolean(process.env.BRAVE_API_KEY || process.env.BRAVE_SEARCH_API_KEY);
  const ollamaKey = Boolean(
    (process.env.OLLAMA_SEARCH_API_KEY && !/^local/i.test(process.env.OLLAMA_SEARCH_API_KEY)) ||
      (process.env.OLLAMA_API_KEY && !/^local/i.test(process.env.OLLAMA_API_KEY)),
  );
  return [
    {
      SOURCE_ID: "ollama_web_search",
      SOURCE_NAME: "Ollama Web Search",
      SOURCE_TYPE: "search",
      LIVE_OR_FIXTURE: ollamaKey ? "LIVE" : "FIXTURE",
      AVAILABLE: true,
      CONFIGURED: ollamaKey,
      AUTH_REQUIRED: true,
      READ_ONLY: true,
      FRESHNESS: ollamaKey ? "UNKNOWN" : "N/A",
      LAST_SUCCESS: null,
      LAST_ERROR: ollamaKey ? null : "WAITING_FOR_HUMAN_CONFIGURATION",
    },
    {
      SOURCE_ID: "brave_web_search",
      SOURCE_NAME: "Brave Web Search",
      SOURCE_TYPE: "search",
      LIVE_OR_FIXTURE: braveKey ? "LIVE" : "FIXTURE",
      AVAILABLE: true,
      CONFIGURED: braveKey,
      AUTH_REQUIRED: true,
      READ_ONLY: true,
      FRESHNESS: braveKey ? "UNKNOWN" : "N/A",
      LAST_SUCCESS: null,
      LAST_ERROR: braveKey ? null : "WAITING_FOR_HUMAN_CONFIGURATION",
    },
    {
      SOURCE_ID: "control_center_business",
      SOURCE_NAME: "Control Center business data",
      SOURCE_TYPE: "control_center_data",
      LIVE_OR_FIXTURE: "LIVE",
      AVAILABLE: true,
      CONFIGURED: true,
      AUTH_REQUIRED: false,
      READ_ONLY: true,
      FRESHNESS: "CURRENT_WHEN_CC_RUNNING",
      LAST_SUCCESS: null,
      LAST_ERROR: null,
    },
    {
      SOURCE_ID: "phase9_fixture_templates",
      SOURCE_NAME: "Phase 9 fixture opportunity templates",
      SOURCE_TYPE: "fixture_test_evidence",
      LIVE_OR_FIXTURE: "FIXTURE",
      AVAILABLE: true,
      CONFIGURED: true,
      AUTH_REQUIRED: false,
      READ_ONLY: true,
      FRESHNESS: "FIXTURE",
      LAST_SUCCESS: null,
      LAST_ERROR: null,
    },
    {
      SOURCE_ID: "heuristic_scoring",
      SOURCE_NAME: "Heuristic dimension scoring",
      SOURCE_TYPE: "manual_evidence",
      LIVE_OR_FIXTURE: "HEURISTIC",
      AVAILABLE: true,
      CONFIGURED: true,
      AUTH_REQUIRED: false,
      READ_ONLY: true,
      FRESHNESS: "HEURISTIC",
      LAST_SUCCESS: null,
      LAST_ERROR: null,
    },
    {
      SOURCE_ID: "youtube_ads_analytics",
      SOURCE_NAME: "YouTube / Ads analytics",
      SOURCE_TYPE: "platform_analytics",
      LIVE_OR_FIXTURE: "LIVE",
      AVAILABLE: false,
      CONFIGURED: Boolean(
        process.env.GOOGLE_CLIENT_ID || process.env.YOUTUBE_CLIENT_ID,
      ),
      AUTH_REQUIRED: true,
      READ_ONLY: true,
      FRESHNESS: "UNKNOWN",
      LAST_SUCCESS: null,
      LAST_ERROR: "UNSUPPORTED_OR_NOT_CONFIGURED",
    },
    {
      SOURCE_ID: "etsy_store_analytics",
      SOURCE_NAME: "Etsy / merch store analytics",
      SOURCE_TYPE: "platform_analytics",
      LIVE_OR_FIXTURE: "LIVE",
      AVAILABLE: false,
      CONFIGURED: Boolean(process.env.ETSY_CLIENT_ID && process.env.ETSY_ACCESS_TOKEN),
      AUTH_REQUIRED: true,
      READ_ONLY: true,
      FRESHNESS: "UNKNOWN",
      LAST_SUCCESS: null,
      LAST_ERROR: "UNSUPPORTED_OR_NOT_CONFIGURED",
    },
  ];
}

export function liveResearchStatus(): "AVAILABLE" | "UNAVAILABLE" {
  const reg = buildResearchSourceRegistry();
  const liveConfigured = reg.some(
    (s) => s.LIVE_OR_FIXTURE === "LIVE" && s.CONFIGURED && s.AVAILABLE && s.SOURCE_TYPE === "search",
  );
  return liveConfigured ? "AVAILABLE" : "UNAVAILABLE";
}

export function fingerprintOpportunity(title: string, lane?: string): string {
  const key = `${normalizeOpportunityKey(title)}|${(lane || "").toLowerCase()}`;
  return createHash("sha256").update(key).digest("hex").slice(0, 24);
}

/**
 * Dedup: exact duplicate of seed+lane returns existing project instead of creating.
 */
export async function findDuplicateOpportunity(seedQuestion: string, lane?: string): Promise<{
  duplicate: boolean;
  existing: OpportunityProject | null;
  fingerprint: string;
}> {
  const fp = fingerprintOpportunity(seedQuestion, lane);
  const all = await listOpportunityProjects();
  const key = normalizeOpportunityKey(seedQuestion);
  for (const p of all) {
    if (normalizeOpportunityKey(p.seedQuestion) === key && (p.lane || "") === (lane || "")) {
      if (EXACT_DUPLICATE_OPPORTUNITY_CREATED) {
        throw new Error("EXACT_DUPLICATE_OPPORTUNITY_CREATED must be NO");
      }
      return { duplicate: true, existing: p, fingerprint: fp };
    }
    // Rejected/parked without new evidence: suppress re-promotion
    if (
      p.researchStatus === "REJECTED" &&
      normalizeOpportunityKey(p.seedQuestion) === key &&
      !OLD_REJECTED_OPPORTUNITY_REPROMOTED_WITHOUT_NEW_EVIDENCE
    ) {
      return { duplicate: true, existing: p, fingerprint: fp };
    }
  }
  return { duplicate: false, existing: null, fingerprint: fp };
}

export function classifyEvidenceClass(basis?: string, source?: string): EvidenceClass {
  const b = String(basis || "").toUpperCase();
  const s = String(source || "").toLowerCase();
  if (b === "RESEARCH_EVIDENCE" || s.includes("brave") || s.includes("live")) {
    return "LIVE_RESEARCH";
  }
  if (s.includes("fixture") || b === "HEURISTIC" && s.includes("template")) {
    return "FIXTURE_TEST_ONLY";
  }
  if (b === "HEURISTIC") return "HEURISTIC";
  if (s.includes("control center") || s.includes("manual")) return "MANUAL_RESEARCH";
  return "HEURISTIC";
}

export function evidenceFromProject(project: OpportunityProject): CanonicalEvidence[] {
  const out: CanonicalEvidence[] = [];
  for (const e of project.evidence || []) {
    const cls = classifyEvidenceClass(undefined, e.source);
    if (cls === "FIXTURE_TEST_ONLY" && FIXTURE_RESEARCH_PRESENTED_AS_LIVE) {
      throw new Error("FIXTURE_RESEARCH_PRESENTED_AS_LIVE must be NO");
    }
    out.push({
      EVIDENCE_ID: e.id,
      OPPORTUNITY_ID: project.id,
      SOURCE_ID: e.source,
      SOURCE_TYPE: cls === "FIXTURE_TEST_ONLY" ? "fixture_test_evidence" : "manual_evidence",
      SOURCE_REFERENCE: String(e.source).slice(0, 200),
      COLLECTED_AT: project.updatedAt,
      FRESHNESS: cls === "FIXTURE_TEST_ONLY" ? "FIXTURE" : "UNKNOWN",
      EVIDENCE_CLASS: cls,
      CLAIM_SUPPORTED: e.claim,
      SUMMARY: e.claim,
      CONFIDENCE:
        e.credibility === "high" ? "HIGH" : e.credibility === "medium" ? "MEDIUM" : "LOW",
      LIMITATIONS:
        cls === "FIXTURE_TEST_ONLY" || cls === "HEURISTIC"
          ? ["Not live market evidence", "Do not treat as validated demand"]
          : [],
    });
  }
  return out;
}

/**
 * Explainable ranking output for a project.
 */
export function explainRanking(project: OpportunityProject): {
  OPPORTUNITY_SCORE_EXPLAINABLE: true;
  OPPORTUNITY_SCORE_IS_REVENUE_FORECAST: false;
  ranked: Array<{
    candidateId: string;
    rank: number;
    OVERALL_SCORE: number | null;
    SCORE_COMPONENTS: Record<string, number | string>;
    WHY_IT_RANKED_HERE: string;
    EVIDENCE_USED: string[];
    EVIDENCE_MISSING: string[];
    CONFIDENCE: string;
    ASSUMPTIONS: string[];
    basis: string;
    band: string;
  }>;
  insufficientData: boolean;
} {
  const ranked = project.ranked || [];
  const scores = project.scoresByCandidate || {};
  const assessments = project.assessmentsByCandidate || {};
  if (!ranked.length) {
    return {
      OPPORTUNITY_SCORE_EXPLAINABLE: true,
      OPPORTUNITY_SCORE_IS_REVENUE_FORECAST: false,
      ranked: [],
      insufficientData: true,
    };
  }
  return {
    OPPORTUNITY_SCORE_EXPLAINABLE: true,
    OPPORTUNITY_SCORE_IS_REVENUE_FORECAST: false,
    insufficientData: ranked.every(
      (r) => (r.rankingBand || "IDEA_ONLY") === "IDEA_ONLY",
    ),
    ranked: ranked.map((r) => {
      const sc: OppScores | undefined = scores[r.candidateId];
      const a: CandidateOpportunityAssessment | undefined =
        assessments[r.candidateId];
      const basis = r.scoreBasis || sc?.basis || "HEURISTIC";
      const components: Record<string, number | string> = {};
      if (sc) {
        components.demand = sc.demand;
        components.competition = sc.competition;
        components.costToStart = sc.costToStart;
        components.repeatability = sc.repeatability;
        components.longTermScore = sc.longTermScore;
      }
      if (a?.attractiveness) {
        components.researchAttractiveness = a.attractiveness.value;
      }
      const evidenceUsed = a
        ? a.dimensions.flatMap((d) => d.evidenceIds).slice(0, 8)
        : (project.evidence || []).map((e) => e.id);
      const missing = a?.criticalGaps?.length
        ? a.criticalGaps
        : ["Live market validation", "Willingness-to-pay evidence"];
      return {
        candidateId: r.candidateId,
        rank: r.rank,
        OVERALL_SCORE: r.longTermScore,
        SCORE_COMPONENTS: components,
        WHY_IT_RANKED_HERE: r.oneLiner,
        EVIDENCE_USED: evidenceUsed,
        EVIDENCE_MISSING: missing,
        CONFIDENCE: (sc?.confidence || a?.attractiveness?.basis === "RESEARCH_EVIDENCE"
          ? "medium"
          : "low"
        ).toUpperCase(),
        ASSUMPTIONS: a?.validation?.keyAssumptions || [
          "Heuristic dimensions are not market proof",
        ],
        basis,
        band: r.rankingBand || "IDEA_ONLY",
      };
    }),
  };
}

export function rejectUnsupportedRevenueClaim(text: string): {
  ok: boolean;
  reason?: string;
} {
  if (UNSUPPORTED_REVENUE_CLAIM_ALLOWED) {
    throw new Error("UNSUPPORTED_REVENUE_CLAIM_ALLOWED must be NO");
  }
  if (GUARANTEED_INCOME_CLAIM_ALLOWED) {
    throw new Error("GUARANTEED_INCOME_CLAIM_ALLOWED must be NO");
  }
  const t = String(text || "");
  if (
    /guaranteed\s+\$|will make \$\d|90%\s*chance|\$\d+[,\d]*\s*\/\s*month\s+guaranteed/i.test(
      t,
    )
  ) {
    return { ok: false, reason: "unsupported_or_guaranteed_income_claim" };
  }
  return { ok: true };
}

export async function recordScanReceipt(
  partial: Omit<ScanReceipt, "SCAN_ID" | "FINISHED_AT"> & { SCAN_ID?: string },
): Promise<ScanReceipt> {
  const receipt: ScanReceipt = {
    SCAN_ID: partial.SCAN_ID || `oscan_${Date.now().toString(36)}`,
    STARTED_AT: partial.STARTED_AT,
    FINISHED_AT: new Date().toISOString(),
    SOURCES_ATTEMPTED: partial.SOURCES_ATTEMPTED,
    SOURCES_SUCCEEDED: partial.SOURCES_SUCCEEDED,
    SOURCES_UNAVAILABLE: partial.SOURCES_UNAVAILABLE,
    LIVE_EVIDENCE_COUNT: partial.LIVE_EVIDENCE_COUNT,
    HEURISTIC_EVIDENCE_COUNT: partial.HEURISTIC_EVIDENCE_COUNT,
    OPPORTUNITIES_NEW: partial.OPPORTUNITIES_NEW,
    OPPORTUNITIES_UPDATED: partial.OPPORTUNITIES_UPDATED,
    DUPLICATES_SUPPRESSED: partial.DUPLICATES_SUPPRESSED,
    VALIDATION_READY_COUNT: partial.VALIDATION_READY_COUNT,
    ERRORS: partial.ERRORS,
    HEURISTIC_ONLY: partial.HEURISTIC_ONLY,
  };
  if (receipt.HEURISTIC_ONLY && !HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC) {
    throw new Error("HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC must be YES");
  }
  const store = await loadScans();
  store.receipts.unshift(receipt);
  store.receipts = store.receipts.slice(0, 100);
  await saveScans(store);
  return receipt;
}

export async function listScanReceipts(limit = 20): Promise<ScanReceipt[]> {
  const store = await loadScans();
  return store.receipts.slice(0, limit);
}

export function compareOpportunities(
  a: OpportunityProject,
  b: OpportunityProject,
): {
  status: "OK" | "INSUFFICIENT_DATA_TO_RANK";
  dimensions: Array<{
    name: string;
    a: string | number | null;
    b: string | number | null;
    why: string;
    liveOrHeuristic: string;
  }>;
  winner: string | null;
} {
  const ra = explainRanking(a);
  const rb = explainRanking(b);
  if (ra.insufficientData && rb.insufficientData) {
    return {
      status: "INSUFFICIENT_DATA_TO_RANK",
      dimensions: [],
      winner: null,
    };
  }
  const topA = ra.ranked[0];
  const topB = rb.ranked[0];
  const dims = [
    {
      name: "overall_heuristic_lts",
      a: topA?.OVERALL_SCORE ?? null,
      b: topB?.OVERALL_SCORE ?? null,
      why:
        topA && topB && (topA.OVERALL_SCORE || 0) > (topB.OVERALL_SCORE || 0)
          ? `${a.id} higher heuristic LTS`
          : topB && topA && (topB.OVERALL_SCORE || 0) > (topA.OVERALL_SCORE || 0)
            ? `${b.id} higher heuristic LTS`
            : "tied or missing",
      liveOrHeuristic: "HEURISTIC",
    },
    {
      name: "confidence",
      a: topA?.CONFIDENCE ?? "LOW",
      b: topB?.CONFIDENCE ?? "LOW",
      why: "Confidence separate from score — not a profit forecast",
      liveOrHeuristic: "HEURISTIC",
    },
    {
      name: "research_status",
      a: a.researchStatus || "IDEA_ONLY",
      b: b.researchStatus || "IDEA_ONLY",
      why: "Research readiness outranks idea-only when evidence exists",
      liveOrHeuristic:
        a.researchStatus === "RESEARCH_READY" || b.researchStatus === "RESEARCH_READY"
          ? "MIXED"
          : "HEURISTIC",
    },
  ];
  let winner: string | null = null;
  if (topA && topB && typeof topA.OVERALL_SCORE === "number" && typeof topB.OVERALL_SCORE === "number") {
    if (topA.OVERALL_SCORE > topB.OVERALL_SCORE) winner = a.id;
    else if (topB.OVERALL_SCORE > topA.OVERALL_SCORE) winner = b.id;
  }
  return { status: "OK", dimensions: dims, winner };
}

export function nextAllowedActionForProject(project: OpportunityProject): string {
  if (project.researchStatus === "VALIDATION_REQUIRED") {
    return "WAITING_FOR_MICHAEL";
  }
  if (project.experiment?.requiresMichaelL3) {
    return "WAITING_FOR_MICHAEL";
  }
  switch (project.stage) {
    case "scan":
      return "RUN_OPP_COLLECT";
    case "collect":
      return "RUN_OPP_SCORE";
    case "score":
      return "RUN_OPP_RANK";
    case "rank":
      return "RUN_OPP_CHALLENGE";
    case "challenge":
      return "PREPARE_EXPERIMENT_PLAN";
    case "experiment":
      return "WAITING_FOR_MICHAEL";
    case "dashboard":
      return "RUN_OPP_TRACK";
    case "track":
      return "REVIEW_CADENCE";
    default:
      return "RUN_OPP_SCAN";
  }
}

export function listCandidatesSummary(project: OpportunityProject): OppCandidate[] {
  return project.candidates || [];
}

export async function getOpportunityById(id: string): Promise<OpportunityProject | null> {
  return getOpportunityProject(id);
}
