/**
 * Income opportunity engine — pure scoring and ranking (no I/O).
 * Owner: agent_scout · Source: 01 Human/Goals.md
 */

import { INCOME_OPPORTUNITY_POOL_RESEARCH_SEEDS } from "./income-opportunity-pool-seeds.js";

export const INCOME_OPPORTUNITY_OWNER_AGENT = "agent_scout";
export const INCOME_OPPORTUNITY_SOURCE = "01 Human/Goals.md";
export const INCOME_OPPORTUNITY_ROADMAP_ITEM = "income-opportunity-engine";
export const INCOME_OPPORTUNITY_WEEKLY_PROPOSAL_TOP_N = 3;

/** Default OFF — set INCOME_OPPORTUNITY_WEEKLY_ENABLED=1 to run scheduled scans. */
export function isIncomeOpportunityWeeklyEnabled(env = process.env) {
  return String(env.INCOME_OPPORTUNITY_WEEKLY_ENABLED || "").trim() === "1";
}

/** @typedef {{
 *   demand: number,
 *   competition: number,
 *   startupCost: number,
 *   timeToFirstDollar: number,
 *   recurringPotential: number,
 *   risk: number,
 *   platformRuleExposure: number,
 *   skillFit: number,
 * }} IncomeOppDimensions */

const DIM_KEYS = [
  "demand",
  "competition",
  "startupCost",
  "timeToFirstDollar",
  "recurringPotential",
  "risk",
  "platformRuleExposure",
  "skillFit",
];

const WEIGHTS = {
  demand: 0.2,
  competition: 0.1,
  startupCost: 0.1,
  timeToFirstDollar: 0.12,
  recurringPotential: 0.14,
  risk: 0.1,
  platformRuleExposure: 0.08,
  skillFit: 0.16,
};

/** Lower-is-better dimensions are inverted for composite (10 = best). */
const INVERT_FOR_COMPOSITE = new Set([
  "competition",
  "startupCost",
  "risk",
  "platformRuleExposure",
]);

export function clampScore(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(10, Number(x.toFixed(2))));
}

/** @param {Partial<IncomeOppDimensions>} raw */
export function normalizeDimensions(raw = {}) {
  /** @type {IncomeOppDimensions} */
  const out = {
    demand: 5,
    competition: 5,
    startupCost: 5,
    timeToFirstDollar: 5,
    recurringPotential: 5,
    risk: 5,
    platformRuleExposure: 5,
    skillFit: 5,
  };
  for (const k of DIM_KEYS) {
    if (raw[k] != null) out[k] = clampScore(raw[k]);
  }
  return out;
}

/** @param {IncomeOppDimensions} dims */
export function compositeScore(dims) {
  let sum = 0;
  let w = 0;
  for (const k of DIM_KEYS) {
    const weight = WEIGHTS[k] ?? 0;
    if (!weight) continue;
    const v = dims[k];
    const oriented = INVERT_FOR_COMPOSITE.has(k) ? 10 - v : v;
    sum += oriented * weight;
    w += weight;
  }
  if (!w) return 0;
  return Number((sum / w).toFixed(1));
}

/**
 * Fixture seed catalog — heuristic only, not live market proof.
 * Does not launch experiments; scan materializes ranked rows for CC.
 */
export { INCOME_OPPORTUNITY_POOL_RESEARCH_SEEDS } from "./income-opportunity-pool-seeds.js";

const CORE_WEEKLY_OPPORTUNITY_SEEDS = [
  {
    seedId: "etsy_calm_printables",
    title: "Calm preschool printable bundles on Etsy",
    lane: "etsy",
    thesis: "Repeatable digital SKUs with classroom + parent gift angles",
    base: {
      demand: 7.2,
      competition: 6.8,
      startupCost: 2.5,
      timeToFirstDollar: 7.5,
      recurringPotential: 6.5,
      risk: 2.5,
      platformRuleExposure: 4,
      skillFit: 8.5,
    },
  },
  {
    seedId: "youtube_short_scenes",
    title: "Short-scene educational YouTube series",
    lane: "video",
    thesis: "Scene-by-scene kids content with book and Etsy spinoffs",
    base: {
      demand: 7,
      competition: 7.5,
      startupCost: 3,
      timeToFirstDollar: 5.5,
      recurringPotential: 7.5,
      risk: 3.5,
      platformRuleExposure: 6,
      skillFit: 8,
    },
  },
  {
    seedId: "kdp_chapter_series",
    title: "Chaptered kids book series (KDP)",
    lane: "books",
    thesis: "Long-horizon IP with merch and classroom adjacency",
    base: {
      demand: 6.5,
      competition: 7,
      startupCost: 4,
      timeToFirstDollar: 4,
      recurringPotential: 8,
      risk: 3,
      platformRuleExposure: 5.5,
      skillFit: 7.5,
    },
  },
  {
    seedId: "digital_template_shop",
    title: "Notion / Canva template shop (digital products)",
    lane: "digital",
    thesis: "Low marginal cost SKUs aimed at creators and parents",
    base: {
      demand: 6.8,
      competition: 6.2,
      startupCost: 2,
      timeToFirstDollar: 8,
      recurringPotential: 5.5,
      risk: 2,
      platformRuleExposure: 3.5,
      skillFit: 7,
    },
  },
  {
    seedId: "micro_saas_waitlist",
    title: "Micro-SaaS waitlist for parent productivity",
    lane: "apps",
    thesis: "Typed landing + waitlist before build; L3 gate on launch",
    base: {
      demand: 5.5,
      competition: 5,
      startupCost: 6.5,
      timeToFirstDollar: 3.5,
      recurringPotential: 9,
      risk: 5.5,
      platformRuleExposure: 4.5,
      skillFit: 6.5,
    },
  },
  {
    seedId: "affiliate_research_hub",
    title: "Affiliate research hub (content + disclosure-first)",
    lane: "websites",
    thesis: "Editorial comparisons; no invented revenue claims",
    base: {
      demand: 6,
      competition: 6.5,
      startupCost: 3.5,
      timeToFirstDollar: 6,
      recurringPotential: 7,
      risk: 4,
      platformRuleExposure: 7.5,
      skillFit: 6,
    },
  },
];

/** Fixture + researched pool rows (heuristic only; scan materializes ranked CC rows). */
export const WEEKLY_OPPORTUNITY_SEEDS = Object.freeze([
  ...CORE_WEEKLY_OPPORTUNITY_SEEDS,
  ...INCOME_OPPORTUNITY_POOL_RESEARCH_SEEDS,
]);

/**
 * Apply experiment decision feedback to dimensions (bounded nudges).
 * @param {IncomeOppDimensions} dims
 * @param {{ avenue: string, decision: string }[]} feedback
 * @param {string} lane
 */
export function applyExperimentFeedback(dims, feedback, lane) {
  const out = { ...dims };
  const laneKey = String(lane || "").toLowerCase();
  for (const row of feedback) {
    const av = String(row.avenue || "").toLowerCase();
    const decision = String(row.decision || "").toLowerCase();
    if (!av || av !== laneKey) continue;
    if (decision === "scale") {
      out.skillFit = clampScore(out.skillFit + 0.6);
      out.demand = clampScore(out.demand + 0.4);
    } else if (decision === "improve") {
      out.skillFit = clampScore(out.skillFit + 0.2);
    } else if (decision === "kill") {
      out.demand = clampScore(out.demand - 0.8);
      out.risk = clampScore(out.risk + 0.5);
    }
  }
  return out;
}

/** ISO week id e.g. 2026-W42 */
export function weekIdFromIso(iso) {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error("invalid date for weekId");
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function defaultExperimentPlanFromScores(dims, composite) {
  const budgetUsd = composite >= 7.5 ? 50 : composite >= 6 ? 25 : 15;
  const checkDays = dims.timeToFirstDollar >= 7 ? 14 : 21;
  const started = new Date().toISOString().slice(0, 10);
  const check = new Date(`${started}T12:00:00.000Z`);
  check.setUTCDate(check.getUTCDate() + checkDays);
  return {
    budgetUsd,
    checkOn: check.toISOString().slice(0, 10),
    scaleCriteria:
      "Repeatable signups/sales or strong organic reach with positive unit economics at micro budget.",
    killCriteria:
      "No meaningful signal before check date, or platform/policy friction blocks distribution.",
    measure:
      "Track leading indicators only (traffic, saves, waitlist, first dollars) — not revenue forecasts.",
  };
}

export const DIMENSION_LABELS = Object.freeze({
  demand: "Demand",
  competition: "Competition (higher = more crowded)",
  startupCost: "Startup cost (higher = more expensive)",
  timeToFirstDollar: "Time to first dollar (higher = faster)",
  recurringPotential: "Recurring potential",
  risk: "Risk (higher = riskier)",
  platformRuleExposure: "Platform rules (higher = more exposure)",
  skillFit: "Skill fit",
});
