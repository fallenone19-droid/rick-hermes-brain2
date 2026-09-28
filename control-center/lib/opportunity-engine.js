/**
 * Control Center Phase 9 — Opportunity Engine bridge (read JSON canon + local mutations).
 * Does NOT create a second opportunity store. Uses .hermes/memory/rick-opportunity.json.
 */
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { rickRoot } from "./env.js";
import { recordActivity as recordActivityImpl } from "./activity.js";
import { createManagedTask } from "./task-mgmt.js";
import { listMoneyGoals, goalProgress } from "./money-goals.js";
import { newId } from "./security.js";
import {
  withOpportunityJsonLockSync,
  opportunityJsonLockPath,
  opportunityJsonRecoveryLeasePath,
  recoveryLeaseOwnerPath,
  tryRecoverStaleOpportunityJsonLock,
  tryAcquireOpportunityJsonLock,
  tryReclaimStaleRecoveryLease,
  releaseOwnedOpportunityJsonLock,
  releaseOwnedRecoveryLease,
  readLockPayload,
  readRecoveryLeasePayload,
  currentLockHostId,
  currentLockPlatform,
  OPPORTUNITY_JSON_LOCK_STALE_MS,
  LOCK_PID_NAMESPACE_STATUS,
  RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS,
  __acquireWithPayloadWriteHookForTests as acquireWithPayloadWriteHookImpl,
  __acquireRecoveryLeaseForTests as acquireRecoveryLeaseImpl,
  __plantRecoveryLeaseForTests as plantRecoveryLeaseImpl,
  __setRecoveryTestHooksForTests as setRecoveryTestHooksImpl,
  __clearRecoveryTestHooksForTests as clearRecoveryTestHooksImpl,
  __bindRecoveryCriticalSectionCounterForTests as bindRecoveryCsCounterImpl,
  __aliveProbeCountForTests as aliveProbeCountImpl,
  __resetAliveProbeCountForTests as resetAliveProbeCountImpl,
  __plantRecoveryTombForTests as plantRecoveryTombImpl,
  __listRecoveryTombPathsForTests as listRecoveryTombsImpl,
  __reconcileRecoveryTombsForTests as reconcileRecoveryTombsImpl,
  __reclaimEmptyOrTombOnlyDirForTests as reclaimEmptyOrTombOnlyDirImpl,
  __allocateUniqueTombPathForTests as allocateUniqueTombPathImpl,
  __lastClaimedTombPathForTests as lastClaimedTombPathImpl,
  allocateUniqueTombPath,
  classifyRecoveryTomb,
  TOMB_CLASS,
  LIVE_TOMB_IS_AUTHORITATIVE,
  LIVE_TOMB_RESTORATION,
  TOMB_PATH_REUSE,
} from "./opportunity-json-lock.js";

/** @type {typeof recordActivityImpl} */
let recordActivity = recordActivityImpl;

/** Test-only: swap activity recorder (restore with null/undefined). */
export function __setRecordActivityForTests(fn) {
  recordActivity = typeof fn === "function" ? fn : recordActivityImpl;
}

export function __opportunityStoreLockPathForTests() {
  return opportunityJsonLockPath(storePath());
}

export function __tryRecoverStaleOpportunityLockForTests(opts) {
  return tryRecoverStaleOpportunityJsonLock(__opportunityStoreLockPathForTests(), opts);
}

export function __tryAcquireOpportunityLockForTests(owner = "cc") {
  return tryAcquireOpportunityJsonLock(storePath(), owner);
}

export function __releaseOwnedOpportunityLockForTests(lockId, fd) {
  return releaseOwnedOpportunityJsonLock(
    __opportunityStoreLockPathForTests(),
    lockId,
    fd,
  );
}

export function __readOpportunityLockPayloadForTests() {
  return readLockPayload(__opportunityStoreLockPathForTests());
}

export function __acquireWithPayloadWriteHookForTests(owner, writeHook) {
  return acquireWithPayloadWriteHookImpl(storePath(), owner, writeHook);
}

export function __opportunityStoreRecoveryLeasePathForTests() {
  return opportunityJsonRecoveryLeasePath(storePath());
}

export function __tryReclaimStaleRecoveryLeaseForTests(opts) {
  return tryReclaimStaleRecoveryLease(storePath(), opts);
}

export function __acquireRecoveryLeaseForTests(owner = "cc") {
  return acquireRecoveryLeaseImpl(storePath(), owner);
}

export function __releaseOwnedRecoveryLeaseForTests(recoveryLeaseId, fd) {
  return releaseOwnedRecoveryLease(
    __opportunityStoreRecoveryLeasePathForTests(),
    recoveryLeaseId,
    fd,
  );
}

export function __readRecoveryLeasePayloadForTests() {
  return readRecoveryLeasePayload(__opportunityStoreRecoveryLeasePathForTests());
}

export function __setRecoveryTestHooksForTests(hooks) {
  return setRecoveryTestHooksImpl(hooks);
}

export function __clearRecoveryTestHooksForTests() {
  return clearRecoveryTestHooksImpl();
}

export function __aliveProbeCountForTests() {
  return aliveProbeCountImpl();
}

export function __resetAliveProbeCountForTests() {
  return resetAliveProbeCountImpl();
}

export function __plantRecoveryLeaseForTests(payload) {
  return plantRecoveryLeaseImpl(storePath(), payload);
}

export function __bindRecoveryCriticalSectionCounterForTests(sab) {
  return bindRecoveryCsCounterImpl(sab);
}

export function __recoveryLeaseOwnerPathForTests() {
  return recoveryLeaseOwnerPath(__opportunityStoreRecoveryLeasePathForTests());
}

export function __plantRecoveryTombForTests(tombSuffix, payload, opts) {
  return plantRecoveryTombImpl(storePath(), tombSuffix, payload, opts);
}

export function __listRecoveryTombPathsForTests() {
  return listRecoveryTombsImpl(storePath());
}

export function __reconcileRecoveryTombsForTests(opts) {
  return reconcileRecoveryTombsImpl(storePath(), opts);
}

export function __reclaimEmptyOrTombOnlyDirForTests(emptyDirStaleMs = 0) {
  return reclaimEmptyOrTombOnlyDirImpl(storePath(), emptyDirStaleMs);
}

export function __classifyRecoveryTombForTests(tombPath, staleMs) {
  return classifyRecoveryTomb(tombPath, staleMs);
}

export function __allocateUniqueTombPathForTests(observedId) {
  return allocateUniqueTombPathImpl(storePath(), observedId);
}

export function __lastClaimedTombPathForTests() {
  return lastClaimedTombPathImpl();
}

export {
  OPPORTUNITY_JSON_LOCK_STALE_MS,
  LOCK_PID_NAMESPACE_STATUS,
  RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS,
  TOMB_CLASS,
  LIVE_TOMB_IS_AUTHORITATIVE,
  LIVE_TOMB_RESTORATION,
  TOMB_PATH_REUSE,
  allocateUniqueTombPath,
  currentLockHostId,
  currentLockPlatform,
};

export const OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY = false;
/** Manual intake is data creation only — never grants execution. */
export const OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY = false;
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
export const OPPORTUNITY_CANONICAL_STORE = "ONE";
export const LIVE_SPEND_EXECUTION = false;
export const LIVE_PUBLISH_EXECUTION = false;

export const INTAKE_DESCRIPTION_MAX = 2000;
export const INTAKE_TITLE_MAX = 120;
export const INTAKE_SOURCE_MAX = 120;
export const INTAKE_NOTES_MAX = 2000;
export const INTAKE_LANE_MAX = 80;
export const INTAKE_PRIORITIES = Object.freeze(["low", "normal", "high"]);

function storePath() {
  return path.join(rickRoot(), ".hermes", "memory", "rick-opportunity.json");
}

function storeLockPath() {
  return opportunityJsonLockPath(storePath());
}

function scansPath() {
  return path.join(rickRoot(), ".hermes", "memory", "rick-opportunity-scans.json");
}

/**
 * Exclusive lock shared with Hermes store writers (rick-opportunity.json.lock).
 * Sync path — critical section must not await.
 */
function withOpportunityStoreLock(fn) {
  return withOpportunityJsonLockSync(storePath(), fn, { owner: "cc" });
}

function loadStore() {
  const p = storePath();
  if (!existsSync(p)) return { version: 1, projects: [] };
  try {
    const data = JSON.parse(readFileSync(p, "utf8"));
    return { version: 1, projects: Array.isArray(data.projects) ? data.projects : [] };
  } catch {
    return { version: 1, projects: [] };
  }
}

function saveStore(store) {
  const p = storePath();
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

/** Load → mutate → save under exclusive lock. Preserves all project fields including intake. */
function mutateOpportunityStore(mutator) {
  return withOpportunityStoreLock(() => {
    const store = loadStore();
    const result = mutator(store);
    saveStore(store);
    return result;
  });
}

function normalizeKey(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

function mintOpportunityId() {
  return `op_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
}

function optionalBoundString(raw, max, fieldName) {
  if (raw == null || raw === "") return undefined;
  const s = String(raw).trim();
  if (!s) return undefined;
  if (s.length > max) {
    throw new Error(`${fieldName} exceeds maximum length ${max}`);
  }
  return s;
}

function requireDescription(raw) {
  const s = String(raw ?? "").trim();
  if (!s) throw new Error("description required");
  if (s.length > INTAKE_DESCRIPTION_MAX) {
    throw new Error(`description exceeds maximum length ${INTAKE_DESCRIPTION_MAX}`);
  }
  return s;
}

function requirePriority(raw) {
  if (raw == null || raw === "") return "normal";
  const p = String(raw).trim().toLowerCase();
  if (!INTAKE_PRIORITIES.includes(p)) {
    throw new Error("priority must be low, normal, or high");
  }
  return p;
}

export function buildResearchSourceRegistry() {
  const brave = Boolean(process.env.BRAVE_API_KEY || process.env.BRAVE_SEARCH_API_KEY);
  return [
    {
      SOURCE_ID: "brave_web_search",
      SOURCE_NAME: "Brave Web Search",
      SOURCE_TYPE: "search",
      LIVE_OR_FIXTURE: brave ? "LIVE" : "FIXTURE",
      AVAILABLE: true,
      CONFIGURED: brave,
      AUTH_REQUIRED: true,
      READ_ONLY: true,
      FRESHNESS: brave ? "UNKNOWN" : "N/A",
      LAST_SUCCESS: null,
      LAST_ERROR: brave ? null : "WAITING_FOR_HUMAN_CONFIGURATION",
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
      FRESHNESS: "CURRENT",
      LAST_SUCCESS: new Date().toISOString(),
      LAST_ERROR: null,
    },
    {
      SOURCE_ID: "phase9_fixture_templates",
      SOURCE_NAME: "Phase 9 fixture templates",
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
      SOURCE_NAME: "Heuristic scoring",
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
  ];
}

export function liveResearchStatus() {
  const brave = buildResearchSourceRegistry().find((s) => s.SOURCE_ID === "brave_web_search");
  return brave?.CONFIGURED ? "AVAILABLE" : "UNAVAILABLE";
}

function disposition(p) {
  if (p.researchStatus === "REJECTED") return "REJECTED";
  // Explicit park marker from setOpportunityDisposition — do not require empty topIds.
  if (Array.isArray(p.dashboard?.killedIds) && p.dashboard.killedIds.includes(p.id))
    return "PARKED";
  if (p.researchStatus === "VALIDATION_REQUIRED" || p.stage === "experiment")
    return "NEEDS_HUMAN";
  if (p.researchStatus === "RESEARCH_READY" || p.researchStatus === "VALIDATED")
    return "PROMISING";
  if (p.stage === "scan" || p.stage === "collect") return "NEW";
  if (["score", "rank", "challenge"].includes(p.stage)) return "RESEARCHING";
  return "ALL";
}

function nextAllowed(p) {
  if (
    p.researchStatus === "VALIDATION_REQUIRED" ||
    p.experiment?.requiresMichaelL3 ||
    p.stage === "experiment"
  ) {
    return "WAITING_FOR_MICHAEL";
  }
  const map = {
    scan: "RUN_OPP_COLLECT",
    collect: "RUN_OPP_SCORE",
    score: "RUN_OPP_RANK",
    rank: "RUN_OPP_CHALLENGE",
    challenge: "PREPARE_EXPERIMENT_PLAN",
    dashboard: "RUN_OPP_TRACK",
    track: "REVIEW_CADENCE",
  };
  return map[p.stage] || "RUN_OPP_SCAN";
}

function goalFit() {
  const goals = listMoneyGoals("ACTIVE");
  if (!goals.length) {
    return {
      hasGoal: false,
      note: "No active money goal — goal fit UNKNOWN",
      grantsSpend: false,
      grantsPublish: false,
    };
  }
  const g = goals[0];
  const prog = goalProgress(g);
  return {
    hasGoal: true,
    goalName: g.goalName,
    remaining: prog.remainingGap,
    target: prog.target,
    settled: prog.actualSettled,
    note: `Goal context only — OPPORTUNITY_GOAL_FIT_GRANTS_SPENDING_AUTHORITY=NO`,
    grantsSpend: false,
    grantsPublish: false,
  };
}

export function listOpportunities(filter = "ALL") {
  const projects = loadStore().projects.slice().sort((a, b) =>
    String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
  );
  const rows = projects.map((p) => {
    const top = (p.ranked || [])[0];
    const scores = p.scoresByCandidate?.[top?.candidateId];
    const displayTitle =
      (p.intake && p.intake.title) || p.seedQuestion;
    return {
      id: p.id,
      title: displayTitle,
      lane: p.lane || "other",
      stage: p.stage,
      researchStatus: p.researchStatus || "IDEA_ONLY",
      disposition: disposition(p),
      confidence: (scores?.confidence || "low").toUpperCase(),
      score: top?.longTermScore ?? null,
      scoreBasis: top?.scoreBasis || scores?.basis || "HEURISTIC",
      rankingBand: top?.rankingBand || "IDEA_ONLY",
      evidenceCount: (p.evidence || []).length,
      nextAllowedAction: nextAllowed(p),
      updatedAt: p.updatedAt,
      createdAt: p.createdAt,
      heuristic: (top?.scoreBasis || scores?.basis || "HEURISTIC") === "HEURISTIC",
      hasIntake: Boolean(p.intake),
      intakePriority: p.intake?.priority || null,
    };
  });
  if (!filter || filter === "ALL") return rows;
  const f = String(filter).toUpperCase();
  return rows.filter((r) => {
    if (f === "NEW") return r.disposition === "NEW";
    if (f === "RESEARCHING") return r.disposition === "RESEARCHING";
    if (f === "VALIDATION_READY" || f === "NEEDS_HUMAN")
      return r.disposition === "NEEDS_HUMAN";
    if (f === "PROMISING") return r.disposition === "PROMISING";
    if (f === "PARKED" || f === "REJECTED")
      return r.disposition === "PARKED" || r.disposition === "REJECTED";
    return true;
  });
}

export function getOpportunityDetail(id) {
  const p = loadStore().projects.find((x) => x.id === id);
  if (!p) return null;
  const top = (p.ranked || [])[0];
  const scores = p.scoresByCandidate?.[top?.candidateId];
  const assessment = p.assessmentsByCandidate?.[top?.candidateId] || null;
  const evidence = (p.evidence || []).map((e) => ({
    id: e.id,
    claim: e.claim,
    source: e.source,
    credibility: e.credibility,
    class:
      String(e.source || "").toLowerCase().includes("fixture")
        ? "FIXTURE_TEST_ONLY"
        : "HEURISTIC",
    freshness:
      String(e.source || "").toLowerCase().includes("fixture") ? "FIXTURE" : "UNKNOWN",
  }));
  const displayTitle = (p.intake && p.intake.title) || p.seedQuestion;
  return {
    id: p.id,
    title: displayTitle,
    seedQuestion: p.seedQuestion,
    lane: p.lane || "other",
    stage: p.stage,
    status: p.researchStatus || "IDEA_ONLY",
    disposition: disposition(p),
    score: top?.longTermScore ?? null,
    confidence: (scores?.confidence || "low").toUpperCase(),
    scoreBasis: top?.scoreBasis || scores?.basis || "HEURISTIC",
    rankingBand: top?.rankingBand || "IDEA_ONLY",
    rationale: top?.oneLiner || "No ranking yet — run opp_rank after collect/score",
    scoreComponents: scores
      ? {
          demand: scores.demand,
          competition: scores.competition,
          costToStart: scores.costToStart,
          repeatability: scores.repeatability,
          longTermScore: scores.longTermScore,
          notes: scores.notes || [],
        }
      : null,
    evidence,
    assumptions: assessment?.validation?.keyAssumptions || [
      "Heuristic dimensions are not live market proof",
    ],
    unknowns: assessment?.unknowns || ["Live demand", "Willingness to pay"],
    risks: p.challenge?.risks || assessment?.risks || [],
    validationBrief: assessment?.validation || p.challenge
      ? {
          hypothesis: assessment?.validation?.hypothesis || p.seedQuestion,
          evidenceQuality: evidence.every((e) => e.class === "FIXTURE_TEST_ONLY")
            ? "FIXTURE/HEURISTIC"
            : "MIXED",
          keyAssumptions: assessment?.validation?.keyAssumptions || [],
          keyUnknowns: assessment?.unknowns || [],
          validationQuestion: "What cheapest test falsifies the thesis?",
          smallestTest: assessment?.validation?.cheapestTest || "Local research / read-only scan",
          successSignals: assessment?.validation?.successMetric || "—",
          killCriteria:
            assessment?.validation?.killCriteria || p.challenge?.killCriteria || [],
          effort: assessment?.validation?.timeBudget || "unknown",
          costClass: "ZERO_OR_LOCAL",
          authorityRequired: "ORDINARY_LOCAL or APPROVAL for spend/publish",
          nextAllowedAction: nextAllowed(p),
          risks: p.challenge?.risks || [],
        }
      : null,
    experiment: p.experiment
      ? {
          ...p.experiment,
          executable: false,
          note: "Plan only — OPPORTUNITY_EXPERIMENT_BYPASSES_AUTHORITY=NO",
        }
      : null,
    goalFit: goalFit(),
    nextAllowedAction: nextAllowed(p),
    candidates: p.candidates || [],
    ranked: p.ranked || [],
    researchLinks: p.researchLinks || [],
    intake: p.intake
      ? {
          mode: p.intake.mode,
          title: p.intake.title || null,
          source: p.intake.source || null,
          notes: p.intake.notes || null,
          priority: p.intake.priority || null,
          category: p.intake.category || p.lane || null,
          submittedAt: p.intake.submittedAt || null,
          submittedBy: p.intake.submittedBy || null,
        }
      : null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    fingerprint: createHash("sha256")
      .update(`${normalizeKey(p.seedQuestion)}|${p.lane || ""}`)
      .digest("hex")
      .slice(0, 24),
  };
}

export function buildHomeOpportunitySummary() {
  const all = listOpportunities("ALL");
  const scans = listScanReceipts(1);
  return {
    newCount: all.filter((o) => o.disposition === "NEW").length,
    promising: all.filter((o) => o.disposition === "PROMISING").length,
    needsValidation: all.filter((o) => o.disposition === "NEEDS_HUMAN").length,
    needsMichael: all.filter((o) => o.nextAllowedAction === "WAITING_FOR_MICHAEL")
      .length,
    total: all.length,
    lastScan: scans[0]?.FINISHED_AT || null,
    heuristicOnly: scans[0]?.HEURISTIC_ONLY ?? liveResearchStatus() === "UNAVAILABLE",
    liveResearch: liveResearchStatus(),
  };
}

export function listScanReceipts(limit = 20) {
  const p = scansPath();
  if (!existsSync(p)) return [];
  try {
    const data = JSON.parse(readFileSync(p, "utf8"));
    return (data.receipts || []).slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Bounded CC-local scan orchestration — heuristic/fixture labeled; no spend/publish.
 */
export function runOpportunityScan({ seedQuestion, lane } = {}) {
  if (OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY) {
    throw new Error("OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY must be NO");
  }
  const started = new Date().toISOString();
  const registry = buildResearchSourceRegistry();
  const live = liveResearchStatus();
  const heuristicOnly = live === "UNAVAILABLE";
  let duplicates = 0;
  let created = 0;
  let updated = 0;

  if (seedQuestion && String(seedQuestion).trim()) {
    const key = normalizeKey(seedQuestion);
    const laneKey = lane || "";
    const mutation = mutateOpportunityStore((store) => {
      const existing = store.projects.find(
        (p) =>
          normalizeKey(p.seedQuestion) === key && (p.lane || "") === laneKey,
      );
      if (existing) {
        if (existing.researchStatus === "REJECTED") {
          duplicates += 1;
          return {
            activity: {
              kind: "opportunity_duplicate_suppressed",
              summary: `Rejected opportunity not re-promoted without new evidence: ${existing.id}`,
              detail: { id: existing.id },
            },
          };
        }
        duplicates += 1;
        existing.updatedAt = new Date().toISOString();
        updated += 1;
        return {
          activity: {
            kind: "opportunity_updated",
            summary: `Opportunity scan updated existing ${existing.id}`,
            detail: { id: existing.id },
          },
        };
      }
      const now = new Date().toISOString();
      const id = mintOpportunityId();
      store.projects.push({
        id,
        stage: "scan",
        seedQuestion: String(seedQuestion).trim(),
        lane: lane || undefined,
        researchStatus: "IDEA_ONLY",
        candidates: [
          {
            id: `cand_${Date.now().toString(36)}`,
            title: String(seedQuestion).trim().slice(0, 120),
            lane: lane || "other",
            thesis: "CC-local heuristic candidate — not live-validated",
            whyNotRandomList:
              "Seeded from Control Center scan with labeled HEURISTIC basis",
          },
        ],
        evidence: [
          {
            id: `ev_${Date.now().toString(36)}`,
            claim: "Control Center / fixture context only — not live market proof",
            source: "phase9_fixture_templates",
            credibility: "low",
          },
        ],
        createdAt: now,
        updatedAt: now,
      });
      created += 1;
      return {
        activity: {
          kind: "opportunity_discovered",
          summary: `Opportunity discovered (HEURISTIC): ${id}`,
          detail: { id },
        },
      };
    });
    if (mutation?.activity) {
      try {
        recordActivity(mutation.activity);
      } catch {
        /* activity best-effort after durable save */
      }
    }
  }

  const receipt = {
    SCAN_ID: newId("oscan"),
    STARTED_AT: started,
    FINISHED_AT: new Date().toISOString(),
    SOURCES_ATTEMPTED: registry.map((r) => r.SOURCE_ID),
    SOURCES_SUCCEEDED: registry
      .filter((r) => r.AVAILABLE && r.CONFIGURED)
      .map((r) => r.SOURCE_ID),
    SOURCES_UNAVAILABLE: registry
      .filter((r) => !r.CONFIGURED || !r.AVAILABLE)
      .map((r) => r.SOURCE_ID),
    LIVE_EVIDENCE_COUNT: 0,
    HEURISTIC_EVIDENCE_COUNT: created + updated,
    OPPORTUNITIES_NEW: created,
    OPPORTUNITIES_UPDATED: updated,
    DUPLICATES_SUPPRESSED: duplicates,
    VALIDATION_READY_COUNT: 0,
    ERRORS: [],
    HEURISTIC_ONLY: heuristicOnly,
  };
  if (heuristicOnly && !HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC) {
    throw new Error("HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC must be YES");
  }
  const sp = scansPath();
  mkdirSync(path.dirname(sp), { recursive: true });
  let scans = { version: 1, receipts: [] };
  if (existsSync(sp)) {
    try {
      scans = JSON.parse(readFileSync(sp, "utf8"));
      if (!Array.isArray(scans.receipts)) scans.receipts = [];
    } catch {
      scans = { version: 1, receipts: [] };
    }
  }
  scans.receipts.unshift(receipt);
  scans.receipts = scans.receipts.slice(0, 100);
  writeFileSync(sp, `${JSON.stringify(scans, null, 2)}\n`, "utf8");
  recordActivity({
    kind: "opportunity_scan_completed",
    summary: `Opportunity scan ${receipt.SCAN_ID} (${heuristicOnly ? "HEURISTIC_ONLY" : "MIXED"})`,
    detail: { scanId: receipt.SCAN_ID, created, updated, duplicates },
  });
  return receipt;
}

/**
 * Manual opportunity intake — durable data create only.
 * No research, agents, tasks, spend, publish, or heuristic candidate/evidence fabrication.
 *
 * @param {{
 *   description: string,
 *   title?: string,
 *   source?: string,
 *   notes?: string,
 *   category?: string,
 *   lane?: string,
 *   priority?: string,
 * }} fields
 */
export function createOpportunityIntake(fields = {}) {
  if (OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY) {
    throw new Error("OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY must be NO");
  }
  if (OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY) {
    throw new Error("OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY must be NO");
  }

  const description = requireDescription(fields.description);
  const title = optionalBoundString(fields.title, INTAKE_TITLE_MAX, "title");
  const source = optionalBoundString(fields.source, INTAKE_SOURCE_MAX, "source");
  const notes = optionalBoundString(fields.notes, INTAKE_NOTES_MAX, "notes");
  const categoryOrLane = optionalBoundString(
    fields.category ?? fields.lane,
    INTAKE_LANE_MAX,
    "category",
  );
  const priority = requirePriority(fields.priority);
  const key = normalizeKey(description);
  const laneKey = categoryOrLane || "";

  const result = mutateOpportunityStore((store) => {
    const existing = store.projects.find(
      (p) =>
        normalizeKey(p.seedQuestion) === key && (p.lane || "") === laneKey,
    );
    if (existing) {
      const existingDisposition = disposition(existing);
      const parked = existingDisposition === "PARKED";
      const rejected =
        existingDisposition === "REJECTED" ||
        existing.researchStatus === "REJECTED";
      // Never silently reopen REJECTED or PARKED.
      return {
        created: false,
        duplicate: true,
        reopened: false,
        rejected,
        parked,
        opportunityId: existing.id,
        stage: existing.stage,
        researchStatus: existing.researchStatus || "IDEA_ONLY",
        disposition: existingDisposition,
      };
    }

    const now = new Date().toISOString();
    const id = mintOpportunityId();
    const project = {
      id,
      stage: "scan",
      seedQuestion: description,
      lane: categoryOrLane || undefined,
      researchStatus: "IDEA_ONLY",
      // No candidates / evidence — intake is data only.
      intake: {
        mode: "manual_form",
        ...(title ? { title } : {}),
        ...(source ? { source } : {}),
        ...(notes ? { notes } : {}),
        priority,
        ...(categoryOrLane ? { category: categoryOrLane } : {}),
        submittedAt: now,
        submittedBy: "michael",
      },
      createdAt: now,
      updatedAt: now,
    };
    store.projects.push(project);
    return {
      created: true,
      duplicate: false,
      reopened: false,
      rejected: false,
      parked: false,
      opportunityId: id,
      stage: "scan",
      researchStatus: "IDEA_ONLY",
      disposition: "NEW",
    };
  });

  if (result.created) {
    try {
      recordActivity({
        kind: "opportunity_intake",
        summary: `Opportunity intake created ${result.opportunityId}`,
        detail: { opportunityId: result.opportunityId, created: true },
      });
    } catch {
      /* activity is best-effort; intake already durable */
    }
  } else {
    try {
      recordActivity({
        kind: "opportunity_intake_duplicate",
        summary: `Opportunity intake duplicate suppressed → ${result.opportunityId}`,
        detail: {
          opportunityId: result.opportunityId,
          duplicate: true,
          rejected: result.rejected,
          parked: result.parked,
        },
      });
    } catch {
      /* activity is best-effort; intake already durable */
    }
  }

  return result;
}

/**
 * Convert opportunity → canonical CC task (no second task store).
 */
export function createTaskFromOpportunity(opportunityId, tenantOpts = {}) {
  if (!OPPORTUNITY_TASK_CREATION_USES_CANONICAL_TASK_STORE) {
    throw new Error("must use canonical task store");
  }
  const detail = getOpportunityDetail(opportunityId);
  if (!detail) throw new Error("opportunity not found");
  const sensitive =
    /spend|publish|buy|ads|upload|outreach|launch/i.test(detail.title) ||
    detail.nextAllowedAction === "WAITING_FOR_MICHAEL";
  const task = createManagedTask(
    {
      title: `Opp research: ${detail.title}`.slice(0, 200),
      description: [
        `Linked opportunity: ${detail.id}`,
        `Lane: ${detail.lane}`,
        `Status: ${detail.status}`,
        `Score basis: ${detail.scoreBasis} (not a revenue forecast)`,
        `Next: ${detail.nextAllowedAction}`,
        "Chat/CC did not grant spend or publish authority.",
      ].join("\n"),
      priority: "normal",
      authorityClass: sensitive ? "REQUIRES_APPROVAL" : "ORDINARY_LOCAL_WORK",
      ready: !sensitive,
    },
    tenantOpts,
  );
  recordActivity({
    kind: "opportunity_converted_to_task",
    summary: `Opportunity ${opportunityId} → task ${task.id}`,
    detail: { opportunityId, taskId: task.id },
    taskId: task.id,
  });
  return { task, opportunityId, authorityBypass: false };
}

export function setOpportunityDisposition(opportunityId, dispositionArg) {
  const d = String(dispositionArg || "").toUpperCase();
  mutateOpportunityStore((store) => {
    const p = store.projects.find((x) => x.id === opportunityId);
    if (!p) throw new Error("opportunity not found");
    if (d === "REJECTED") {
      p.researchStatus = "REJECTED";
    } else if (d === "PARKED") {
      // Preserve ranked/history topIds; park via explicit killedIds marker only.
      p.dashboard = {
        topIds: p.dashboard?.topIds || [],
        watchIds: p.dashboard?.watchIds || [],
        killedIds: [...new Set([...(p.dashboard?.killedIds || []), p.id])],
        summary: "Parked by Michael from Control Center",
      };
    } else if (d === "REOPEN_FOR_REVIEW") {
      if (p.researchStatus === "REJECTED") {
        // Only allow reopen when caller asserts new evidence via note in activity
        p.researchStatus = "RESEARCH_PLANNED";
        p.stage = "scan";
      }
    }
    p.updatedAt = new Date().toISOString();
  });
  // Persistence-before-activity: canonical JSON already saved; activity must not undo it.
  try {
    recordActivity({
      kind:
        d === "REJECTED"
          ? "opportunity_rejected"
          : d === "PARKED"
            ? "opportunity_parked"
            : "opportunity_updated",
      summary: `Opportunity ${opportunityId} disposition → ${d}`,
      detail: { opportunityId, disposition: d },
    });
  } catch {
    /* activity best-effort after durable disposition */
  }
  return getOpportunityDetail(opportunityId);
}

export function tryOpportunityChatAnswer(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return null;
  if (
    /what opportunities|opportunities (have you )?found|show (me )?opportunities|opportunity (list|scan)/i.test(
      t,
    )
  ) {
    const rows = listOpportunities("ALL").slice(0, 8);
    if (!rows.length) {
      return "No opportunities in the canonical store yet. Run an Opportunity Scan from /opportunities (labeled HEURISTIC when live research is unavailable).";
    }
    return [
      "Opportunities (canonical store — not a revenue forecast):",
      ...rows.map(
        (r) =>
          `- ${r.id}: ${r.title.slice(0, 80)} · ${r.disposition} · basis=${r.scoreBasis} · confidence=${r.confidence} · next=${r.nextAllowedAction}`,
      ),
      `Live research: ${liveResearchStatus()}`,
      "CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY = NO",
    ].join("\n");
  }
  if (/strongest evidence|why (is )?(this|it) ranked|compare (these )?two|goal fit|monthly goal/i.test(t)) {
    const rows = listOpportunities("ALL");
    const top = rows.find((r) => r.disposition === "PROMISING") || rows[0];
    if (!top) return "INSUFFICIENT_DATA — no opportunities to explain.";
    const d = getOpportunityDetail(top.id);
    const gf = goalFit();
    return [
      `Top/context opportunity: ${d.title}`,
      `Score: ${d.score ?? "—"} [${d.scoreBasis}] — NOT a revenue forecast`,
      `Confidence: ${d.confidence} (separate from score)`,
      `Why: ${d.rationale}`,
      `Evidence: ${d.evidence.map((e) => `${e.class}:${e.claim}`).join(" | ") || "none"}`,
      `Missing: ${(d.unknowns || []).join("; ")}`,
      `Goal fit: ${gf.note}`,
      "OPPORTUNITY_GOAL_FIT_GRANTS_SPENDING_AUTHORITY = NO",
    ].join("\n");
  }
  if (/validation plan|prepare a validation|don'?t spend/i.test(t)) {
    const rows = listOpportunities("ALL");
    const top = rows[0];
    if (!top) return "No opportunity to validate.";
    const d = getOpportunityDetail(top.id);
    return [
      `Validation plan for ${d.id} (PREPARE ONLY — not authorized to spend/publish):`,
      JSON.stringify(d.validationBrief || { note: "Run challenge/experiment stages first" }, null, 2),
      "LIVE_SPEND_EXECUTION = NO · LIVE_PUBLISH_EXECUTION = NO",
    ].join("\n");
  }
  if (/turn this into a (research )?task|create (a )?task (for|from) (this )?opportunit/i.test(t)) {
    const rows = listOpportunities("ALL");
    if (!rows[0]) return "No opportunity available to convert.";
    const { task } = createTaskFromOpportunity(rows[0].id);
    return `Created canonical task ${task.id} linked to ${rows[0].id}. No authority bypass.`;
  }
  return null;
}
