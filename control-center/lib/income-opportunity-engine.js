/**
 * Permanent income opportunity engine — weekly scout scan, ranked pool, top-3 proposal.
 * Owner: agent_scout. Does not launch the whole pool or grant spend/publish.
 */
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { rickRoot } from "./env.js";
import { recordActivity } from "./activity.js";
import { newId } from "./security.js";
import { listIncomeExperiments } from "./income-experiment-tracker.js";
import { createIncomeExperiment } from "./income-experiment-tracker.js";
import {
  applyExperimentFeedback,
  compositeScore,
  defaultExperimentPlanFromScores,
  INCOME_OPPORTUNITY_OWNER_AGENT,
  INCOME_OPPORTUNITY_ROADMAP_ITEM,
  INCOME_OPPORTUNITY_SOURCE,
  INCOME_OPPORTUNITY_WEEKLY_PROPOSAL_TOP_N,
  isIncomeOpportunityWeeklyEnabled,
  normalizeDimensions,
  weekIdFromIso,
  WEEKLY_OPPORTUNITY_SEEDS,
} from "./income-opportunity-engine-core.js";

export {
  INCOME_OPPORTUNITY_OWNER_AGENT,
  INCOME_OPPORTUNITY_SOURCE,
  INCOME_OPPORTUNITY_ROADMAP_ITEM,
  isIncomeOpportunityWeeklyEnabled,
  weekIdFromIso,
  compositeScore,
  normalizeDimensions,
  DIMENSION_LABELS,
} from "./income-opportunity-engine-core.js";

export const INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION = false;
export const INCOME_OPPORTUNITY_LAUNCHES_WHOLE_POOL = false;

function opportunityStorePath() {
  return path.join(rickRoot(), ".hermes", "memory", "rick-opportunity.json");
}

function weeklyMetaPath() {
  return path.join(rickRoot(), ".hermes", "memory", "rick-income-opportunity-weekly.json");
}

function loadOpportunityStore() {
  const p = opportunityStorePath();
  if (!existsSync(p)) return { version: 1, projects: [] };
  try {
    const data = JSON.parse(readFileSync(p, "utf8"));
    return { version: 1, projects: Array.isArray(data.projects) ? data.projects : [] };
  } catch {
    return { version: 1, projects: [] };
  }
}

function saveOpportunityStore(store) {
  const p = opportunityStorePath();
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

function loadWeeklyMeta() {
  const p = weeklyMetaPath();
  if (!existsSync(p)) {
    return {
      version: 1,
      lastScanWeekId: null,
      proposals: [],
      settings: { weeklyEnabled: isIncomeOpportunityWeeklyEnabled() },
    };
  }
  try {
    const data = JSON.parse(readFileSync(p, "utf8"));
    return {
      version: 1,
      lastScanWeekId: data.lastScanWeekId ?? null,
      proposals: Array.isArray(data.proposals) ? data.proposals : [],
      settings: {
        weeklyEnabled: Boolean(data.settings?.weeklyEnabled),
      },
    };
  } catch {
    return {
      version: 1,
      lastScanWeekId: null,
      proposals: [],
      settings: { weeklyEnabled: isIncomeOpportunityWeeklyEnabled() },
    };
  }
}

function saveWeeklyMeta(meta) {
  const p = weeklyMetaPath();
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
}

function experimentFeedbackRows() {
  try {
    const rows = listIncomeExperiments();
    return rows
      .filter((r) => r.status && r.status !== "ACTIVE" && r.decision)
      .map((r) => ({
        avenue: r.avenue,
        decision: String(r.decision).toLowerCase(),
      }));
  } catch {
    return [];
  }
}

function laneToExperimentKind(lane) {
  const l = String(lane || "").toLowerCase();
  if (l === "video" || l === "youtube" || l === "tiktok") return "video";
  if (l === "etsy" || l === "listing" || l === "merch") return "listing";
  return "product";
}

function mintWeeklyOpportunityId(seedId, weekId) {
  const slug = String(seedId).replace(/[^a-z0-9]+/gi, "_").slice(0, 24);
  return `op_scout_${weekId.replace(/[^0-9A-Za-z]/g, "")}_${slug}`;
}

function buildScoredProject(seed, weekId, feedback, now) {
  const dims = applyExperimentFeedback(
    normalizeDimensions(seed.base),
    feedback,
    seed.lane,
  );
  const composite = compositeScore(dims);
  const candidateId = "c_weekly";
  const plan = defaultExperimentPlanFromScores(dims, composite);
  const id = mintWeeklyOpportunityId(seed.seedId, weekId);
  return {
    id,
    stage: "dashboard",
    seedQuestion: seed.title,
    lane: seed.lane,
    researchStatus: "IDEA_ONLY",
    ownerAgent: INCOME_OPPORTUNITY_OWNER_AGENT,
    weeklyScout: {
      seedId: seed.seedId,
      weekId,
      compositeScore: composite,
      dimensions: dims,
      basis: "HEURISTIC",
      proposedToMichael: false,
      approvedExperiment: false,
    },
    candidates: [
      {
        id: candidateId,
        title: seed.title,
        lane: seed.lane,
        thesis: seed.thesis,
        whyNotRandomList:
          seed.researchNote ||
          "Weekly scout pool — scored heuristic tied to skills; not live market validation.",
      },
    ],
    evidence: [
      {
        id: `ev_${randomBytes(4).toString("hex")}`,
        claim: seed.researchNote
          ? `Income opportunity pool research (${seed.sourceTaskId || "worker"}): ${String(seed.researchNote).slice(0, 160)}`
          : "Weekly scout heuristic dimensions — not live market proof",
        source: seed.sourceTaskId
          ? "income_opportunity_pool_research"
          : "income_opportunity_engine_weekly",
        credibility: "low",
      },
    ],
    scoresByCandidate: {
      [candidateId]: {
        demand: dims.demand,
        competition: dims.competition,
        costToStart: dims.startupCost,
        repeatability: dims.recurringPotential,
        ipUpside: dims.skillFit,
        merchOrSpinoff: dims.recurringPotential,
        longTermScore: composite,
        confidence: "low",
        basis: "HEURISTIC",
        basisLabel: "Weekly scout heuristic — not revenue forecast",
        timeToFirstDollar: dims.timeToFirstDollar,
        recurringPotential: dims.recurringPotential,
        risk: dims.risk,
        platformRuleExposure: dims.platformRuleExposure,
        skillFit: dims.skillFit,
        notes: [
          `Owner ${INCOME_OPPORTUNITY_OWNER_AGENT}`,
          "INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION=NO",
          "Whole pool is not auto-launched",
        ],
      },
    },
    ranked: [
      {
        candidateId,
        rank: 1,
        longTermScore: composite,
        oneLiner: `${seed.title} · composite ${composite}`,
        researchStatus: "IDEA_ONLY",
        rankingBand: "IDEA_ONLY",
        scoreBasis: "HEURISTIC",
      },
    ],
    experiment: {
      hypothesis: seed.thesis,
      steps: ["Define smallest test", "Run within budget", "Review on check date"],
      measure: [plan.measure],
      stopRules: [plan.killCriteria],
      requiresMichaelL3: true,
      budgetUsd: plan.budgetUsd,
      checkOn: plan.checkOn,
      scaleCriteria: plan.scaleCriteria,
      killCriteria: plan.killCriteria,
    },
    dashboard: {
      topIds: [id],
      watchIds: [],
      killedIds: [],
      summary: `Weekly scout ${weekId} · ranked pool row`,
    },
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * @param {{ force?: boolean, now?: string, enabledOverride?: boolean }} [opts]
 */
export function runWeeklyIncomeOpportunityScan(opts = {}) {
  if (INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION) {
    throw new Error("INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION must be NO");
  }
  const now = opts.now || new Date().toISOString();
  const weekId = weekIdFromIso(now);
  const meta = loadWeeklyMeta();
  const envEnabled = isIncomeOpportunityWeeklyEnabled();
  const enabled =
    opts.enabledOverride === true ||
    opts.force === true ||
    envEnabled ||
    meta.settings.weeklyEnabled;
  if (!enabled) {
    return {
      status: "SKIPPED",
      reason: "INCOME_OPPORTUNITY_WEEKLY_ENABLED is not 1 (ships switched OFF)",
      weekId,
      ownerAgent: INCOME_OPPORTUNITY_OWNER_AGENT,
    };
  }
  if (!opts.force && meta.lastScanWeekId === weekId) {
    return {
      status: "SKIPPED",
      reason: "already_scanned_this_week",
      weekId,
      ownerAgent: INCOME_OPPORTUNITY_OWNER_AGENT,
    };
  }

  const feedback = experimentFeedbackRows();
  const store = loadOpportunityStore();
  const scored = WEEKLY_OPPORTUNITY_SEEDS.map((seed) =>
    buildScoredProject(seed, weekId, feedback, now),
  ).sort(
    (a, b) =>
      (b.weeklyScout?.compositeScore ?? 0) - (a.weeklyScout?.compositeScore ?? 0),
  );

  const byId = new Map(store.projects.map((p) => [p.id, p]));
  let created = 0;
  let updated = 0;
  for (const row of scored) {
    const existing = byId.get(row.id);
    if (existing) {
      Object.assign(existing, row, {
        createdAt: existing.createdAt || row.createdAt,
        updatedAt: now,
        weeklyScout: {
          ...row.weeklyScout,
          approvedExperiment: existing.weeklyScout?.approvedExperiment ?? false,
          proposedToMichael: existing.weeklyScout?.proposedToMichael ?? false,
        },
      });
      updated += 1;
    } else {
      store.projects.push(row);
      byId.set(row.id, row);
      created += 1;
    }
  }
  saveOpportunityStore(store);

  const top = scored.slice(0, INCOME_OPPORTUNITY_WEEKLY_PROPOSAL_TOP_N);
  const proposal = {
    proposalId: newId("ioprop"),
    weekId,
    proposedAt: now,
    ownerAgent: INCOME_OPPORTUNITY_OWNER_AGENT,
    opportunityIds: top.map((t) => t.id),
    titles: top.map((t) => t.title),
    compositeScores: top.map((t) => t.weeklyScout.compositeScore),
    status: "PENDING_MICHAEL",
    note:
      "Top 3 weekly scout picks — approve individually to create income experiments; pool is not auto-launched.",
  };
  meta.lastScanWeekId = weekId;
  meta.proposals = [proposal, ...meta.proposals].slice(0, 52);
  saveWeeklyMeta(meta);

  for (const p of store.projects) {
    if (proposal.opportunityIds.includes(p.id) && p.weeklyScout) {
      p.weeklyScout.proposedToMichael = true;
    }
  }
  saveOpportunityStore(store);

  try {
    recordActivity({
      kind: "income_opportunity_weekly_scan",
      summary: `Weekly scout scan ${weekId}: proposed ${top.length} to Michael`,
      detail: {
        weekId,
        ownerAgent: INCOME_OPPORTUNITY_OWNER_AGENT,
        created,
        updated,
        topIds: proposal.opportunityIds,
        roadmap_item: INCOME_OPPORTUNITY_ROADMAP_ITEM,
      },
    });
  } catch {
    /* activity best-effort */
  }

  return {
    status: "OK",
    weekId,
    ownerAgent: INCOME_OPPORTUNITY_OWNER_AGENT,
    created,
    updated,
    poolSize: scored.length,
    proposal,
    heuristicOnly: true,
  };
}

export function getLatestWeeklyProposal() {
  const meta = loadWeeklyMeta();
  return meta.proposals[0] || null;
}

export function listWeeklyScoutOpportunities() {
  const store = loadOpportunityStore();
  return store.projects
    .filter((p) => p.weeklyScout && p.ownerAgent === INCOME_OPPORTUNITY_OWNER_AGENT)
    .map((p) => {
      const top = (p.ranked || [])[0];
      return {
        id: p.id,
        title: p.seedQuestion,
        lane: p.lane,
        compositeScore: p.weeklyScout.compositeScore,
        dimensions: p.weeklyScout.dimensions,
        weekId: p.weeklyScout.weekId,
        proposed: Boolean(p.weeklyScout.proposedToMichael),
        approved: Boolean(p.weeklyScout.approvedExperiment),
        score: top?.longTermScore ?? p.weeklyScout.compositeScore,
        suggestedCheckOn: p.experiment?.checkOn || null,
        suggestedBudgetUsd: p.experiment?.budgetUsd ?? null,
      };
    })
    .sort((a, b) => (b.compositeScore ?? 0) - (a.compositeScore ?? 0));
}

/**
 * Michael approves one proposed opportunity → single income experiment (not whole pool).
 * @param {string} opportunityId
 * @param {{ budgetUsd?: number, checkOn?: string, scaleCriteria?: string, killCriteria?: string, startedOn?: string }} fields
 */
export function approveWeeklyOpportunityExperiment(opportunityId, fields = {}) {
  const store = loadOpportunityStore();
  const p = store.projects.find((x) => x.id === opportunityId);
  if (!p || !p.weeklyScout) throw new Error("weekly scout opportunity not found");
  if (p.weeklyScout.approvedExperiment) {
    throw new Error("opportunity already approved as experiment");
  }
  const plan = p.experiment || {};
  const budgetUsd = Number(fields.budgetUsd ?? plan.budgetUsd ?? 25);
  const checkOn =
    fields.checkOn ||
    plan.checkOn ||
    computeCheckOn(
      fields.startedOn || new Date().toISOString().slice(0, 10),
      laneToExperimentKind(p.lane),
    );
  const scaleCriteria = String(
    fields.scaleCriteria || plan.scaleCriteria || defaultExperimentPlanFromScores(p.weeklyScout.dimensions, p.weeklyScout.compositeScore).scaleCriteria,
  );
  const killCriteria = String(
    fields.killCriteria || plan.killCriteria || defaultExperimentPlanFromScores(p.weeklyScout.dimensions, p.weeklyScout.compositeScore).killCriteria,
  );

  const exp = createIncomeExperiment({
    kind: laneToExperimentKind(p.lane),
    title: p.seedQuestion.slice(0, 200),
    avenue: p.lane || "other",
    refUrl: `/opportunities/${encodeURIComponent(p.id)}`,
    startedOn: fields.startedOn || new Date().toISOString().slice(0, 10),
    checkOn,
  });

  p.weeklyScout.approvedExperiment = true;
  p.researchStatus = "VALIDATION_REQUIRED";
  p.stage = "experiment";
  p.experiment = {
    ...plan,
    budgetUsd,
    checkOn,
    scaleCriteria,
    killCriteria,
    requiresMichaelL3: true,
    linkedExperimentId: exp.experimentId,
    executable: false,
    note: "Approved from weekly proposal — still no spend/publish authority from CC",
  };
  p.updatedAt = new Date().toISOString();
  saveOpportunityStore(store);

  try {
    recordActivity({
      kind: "income_opportunity_weekly_approved",
      summary: `Approved weekly scout ${opportunityId} → experiment ${exp.experimentId}`,
      detail: {
        opportunityId,
        experimentId: exp.experimentId,
        budgetUsd,
        checkOn,
        ownerAgent: INCOME_OPPORTUNITY_OWNER_AGENT,
      },
    });
  } catch {
    /* best-effort */
  }

  return { opportunity: p, experiment: exp, budgetUsd, checkOn, scaleCriteria, killCriteria };
}
