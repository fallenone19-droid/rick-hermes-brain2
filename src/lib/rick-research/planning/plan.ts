/**
 * Stage 8 — deterministic research planner / query decomposition.
 * Plans research; does not decide business winners or truth.
 */
import type {
  EvidenceRequirement,
  PlannedCapabilityBinding,
  PlannedSearchQuery,
  ResearchAssumption,
  ResearchBudget,
  ResearchCapability,
  ResearchPlan,
  ResearchPlanningRequest,
  ResearchPlanStatus,
  ResearchPurpose,
  ResearchSubquestion,
  ResearchUserConstraint,
  SourceClass,
} from "@/lib/rick-research/types";
import { DEFAULT_RESEARCH_BUDGET } from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import { normalizeResearchUnknown } from "@/lib/rick-research/normalize";
import { inferCredibilityPurpose } from "@/lib/rick-research/assess";
import { routeResearchCapability } from "@/lib/rick-research/router";
import {
  orderSubquestions,
  validateResearchPlan,
} from "@/lib/rick-research/planning/validate";

type DraftSubq = {
  question: string;
  rationale: string;
  priority: ResearchSubquestion["priority"];
  purpose?: ResearchPurpose;
  capabilities: ResearchCapability[];
  preferredSourceClasses?: SourceClass[];
  expectedEvidenceTypes?: ResearchSubquestion["expectedEvidenceTypes"];
  dependsOnIndex?: number[];
  stage?: "DISCOVERY" | "SCREENING" | "DEEP_DIVE";
};

function detectDomain(goal: string): {
  etsy: boolean;
  youtube: boolean;
  saas: boolean;
  books: boolean;
  passive: boolean;
  ai: boolean;
  policy: boolean;
  pricing: boolean;
  pain: boolean;
  niche: boolean;
} {
  const g = goal.toLowerCase();
  return {
    etsy: /\betsy\b/.test(g),
    youtube: /\byoutube\b|\byt\b/.test(g),
    saas: /\bsaas\b|software (tool|product)|micro-?saas/.test(g),
    books: /\bbook\b|\bgenre\b|\bpublish/.test(g),
    passive: /passive.?income|side.?hustle/.test(g),
    ai: /\bai\b|artificial intelligence|automation/.test(g),
    policy: /policy|monetization rules|allowed|can i use|terms of service/.test(g),
    pricing: /fee|pricing|how much|cost|price/.test(g),
    pain: /frustrat|complaint|pain|hate|struggle/.test(g),
    niche: /niche|opportunity|worth (starting|entering)|should i/.test(g),
  };
}

/**
 * Normalize goals that demand guaranteed income into investigation goals.
 */
export function normalizeResearchGoal(goal: string): {
  normalizedGoal: string;
  warnings: string[];
  assumptions: ResearchAssumption[];
  constraints: ResearchUserConstraint[];
} {
  const warnings: string[] = [];
  const assumptions: ResearchAssumption[] = [];
  const constraints: ResearchUserConstraint[] = [];
  let normalized = goal.trim();

  const guarantee = normalized.match(
    /\bguaranteed?\s+(?:to\s+)?(?:make\s+)?\$?\d[\d,]*(?:k|\/month| per month)?/i,
  );
  if (guarantee || /\bguaranteed?\b.*\$?\d/i.test(normalized)) {
    warnings.push(
      "Income guarantee language normalized — actual revenue remains unknown and must be validated.",
    );
    normalized =
      "Research opportunities with potential for meaningful revenue while treating actual earnings as unknown and requiring validation.";
    assumptions.push({
      id: newResearchId("assume"),
      text: "User desires strong revenue potential; guaranteed outcomes are not researchable claims.",
      status: "UNVERIFIED",
    });
  }

  // Soften "best" into investigation framing without picking a winner
  if (/\bthe best\b|\bbest (ai|business|niche|opportunity)\b/i.test(goal)) {
    warnings.push(
      "Superative 'best' reframed as investigation — planner does not pre-select a winner.",
    );
    if (!guarantee) {
      normalized = normalized.replace(
        /\b(what is|find( me)?|tell me)\s+the best\b/i,
        "Identify candidates worth deeper investigation instead of declaring a single best",
      );
      if (normalized === goal.trim()) {
        normalized = `Identify options worth deeper investigation for: ${goal.trim()}`;
      }
    }
  }

  const budget = goal.match(/\$\s?(\d[\d,]*)\s*(budget|to spend)?/i);
  if (budget && /budget|only have|can spend|under \$/i.test(goal)) {
    constraints.push({
      id: newResearchId("constraint"),
      text: `Budget constraint mentioned: ${budget[0]}`,
      kind: "budget",
    });
  }
  const hours = goal.match(/(\d+)\s*hours?\s*\/?\s*(week|wk)/i);
  if (hours) {
    constraints.push({
      id: newResearchId("constraint"),
      text: `Time available: ${hours[0]}`,
      kind: "time",
    });
  }
  if (/no inventory|digital only|without inventory/i.test(goal)) {
    constraints.push({
      id: newResearchId("constraint"),
      text: "No inventory / digital-preferred constraint",
      kind: "inventory",
    });
  }
  if (/\bai[- ]?(heavy|assisted|first)|using ai|with ai\b/i.test(goal)) {
    constraints.push({
      id: newResearchId("constraint"),
      text: "Prefers AI-assisted / automation-heavy approaches",
      kind: "ai",
    });
  }

  return { normalizedGoal: normalized, warnings, assumptions, constraints };
}

function capabilityStatus(
  capability: ResearchCapability,
  mode: "live" | "mixed" | "fixture",
): PlannedCapabilityBinding {
  const route = routeResearchCapability({
    capability,
    mode,
    requireLive: mode === "live",
    fallbackPolicy: "none",
  });
  if (route.status === "READY") {
    return { desired: capability, status: "AVAILABLE" };
  }
  if (route.status === "PARTIAL") {
    return {
      desired: capability,
      status: "PARTIAL",
      executionCapability: route.selectedSources[0] ? capability : undefined,
      fallbackReason: route.rejectedSources[0]?.reasons?.join(", "),
    };
  }

  // Dedicated marketplace/platform caps → explicit web fallback (never silent)
  const webFallback: ResearchCapability[] = [
    "ETSY_RESEARCH",
    "YOUTUBE_RESEARCH",
    "SOFTWARE_MARKET_RESEARCH",
    "PRICE_RESEARCH",
    "COMPETITOR_RESEARCH",
    "NEWS_SEARCH",
    "CUSTOMER_PAIN_RESEARCH",
    "TREND_RESEARCH",
    "MARKET_RESEARCH",
    "BOOK_MARKET_RESEARCH",
  ];
  if (webFallback.includes(capability)) {
    return {
      desired: capability,
      status: "UNAVAILABLE",
      executionCapability: "GENERAL_WEB_SEARCH",
      fallbackReason: `${capability} adapter unavailable. Fallback: GENERAL_WEB_SEARCH + PAGE_FETCH for public-web evidence only (not a silent substitution). Marketplace/platform-native metrics remain unavailable.`,
    };
  }

  return {
    desired: capability,
    status: "UNAVAILABLE",
    fallbackReason:
      route.rejectedSources
        .flatMap((r) => r.reasons)
        .join("; ") || "No adapter available",
  };
}

function dedupeSubquestions(items: DraftSubq[]): DraftSubq[] {
  const seen = new Set<string>();
  const out: DraftSubq[] = [];
  for (const item of items) {
    const key = item.question
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\b(what|how|are|is|the|a|an|does|do|current|currently)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (seen.has(key)) continue;
    // Near-dup: cost vs how much cost
    let near = false;
    for (const s of seen) {
      if (s.includes(key) || key.includes(s)) {
        if (Math.abs(s.length - key.length) < 12) {
          near = true;
          break;
        }
      }
    }
    if (near) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function buildDrafts(goal: string, purpose: ResearchPurpose): DraftSubq[] {
  const d = detectDomain(goal);
  const drafts: DraftSubq[] = [];
  const web: ResearchCapability[] = ["GENERAL_WEB_SEARCH", "PAGE_FETCH"];

  const push = (item: DraftSubq) => drafts.push(item);

  // Domain-specific dedicated caps (may be unavailable — honesty via bindings)
  if (d.etsy) {
    push({
      question: "What are the current Etsy seller listing and transaction fees?",
      rationale: "Fee structure is decision-critical before entering the marketplace.",
      priority: "CRITICAL",
      purpose: "PRICING",
      capabilities: ["ETSY_RESEARCH", ...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL", "MARKETPLACE"],
      stage: "DISCOVERY",
    });
    push({
      question: "What platform policy rules affect digital download sellers on Etsy?",
      rationale: "Policy risk can block the business model.",
      priority: "CRITICAL",
      purpose: "POLICY",
      capabilities: ["ETSY_RESEARCH", ...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      stage: "DISCOVERY",
    });
    push({
      question: "What demand signals exist for Etsy digital download / digital product categories?",
      rationale: "Need evidence of interest before deeper investment research.",
      priority: "HIGH",
      purpose: "TREND",
      capabilities: ["ETSY_RESEARCH", "TREND_RESEARCH", ...web],
      preferredSourceClasses: ["INDUSTRY_PUBLICATION", "MAJOR_NEWS", "MARKETPLACE"],
      stage: "SCREENING",
    });
    push({
      question: "How crowded is competition in candidate Etsy digital categories?",
      rationale: "Competition density affects viability screening.",
      priority: "HIGH",
      purpose: "GENERAL",
      capabilities: ["COMPETITOR_RESEARCH", ...web],
      stage: "SCREENING",
      dependsOnIndex: [2],
    });
    push({
      question: "What frustrates Etsy sellers about operations, fees, or customer support?",
      rationale: "Firsthand pain reveals operational burden and opportunity gaps.",
      priority: "HIGH",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY", "SOCIAL"],
      expectedEvidenceTypes: ["social", "web"],
      stage: "SCREENING",
    });
    push({
      question: "What pricing examples are common for successful digital download listings?",
      rationale: "Willingness-to-pay signals without inventing margins.",
      priority: "MEDIUM",
      purpose: "PRICING",
      capabilities: ["PRICE_RESEARCH", ...web],
      preferredSourceClasses: ["MARKETPLACE", "COMPANY"],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What operational burden do digital-download sellers report (fulfillment, support, ads)?",
      rationale: "Passive-income claims must confront real workload evidence.",
      priority: "HIGH",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY"],
      stage: "DEEP_DIVE",
    });
  }

  if (d.youtube) {
    push({
      question: "What topic categories show current audience interest on YouTube?",
      rationale: "Discovery of candidate niches before ranking.",
      priority: "CRITICAL",
      purpose: "TREND",
      capabilities: ["YOUTUBE_RESEARCH", "TREND_RESEARCH", ...web],
      stage: "DISCOVERY",
    });
    push({
      question: "What content formats are attracting views in candidate niches?",
      rationale: "Format fit affects production complexity.",
      priority: "HIGH",
      purpose: "TREND",
      capabilities: ["YOUTUBE_RESEARCH", ...web],
      stage: "SCREENING",
    });
    push({
      question: "How crowded are the candidate YouTube niches?",
      rationale: "Saturation screening before deep dive.",
      priority: "HIGH",
      purpose: "GENERAL",
      capabilities: ["YOUTUBE_RESEARCH", "COMPETITOR_RESEARCH", ...web],
      stage: "SCREENING",
    });
    push({
      question: "What creator or audience pain points / underserved needs appear?",
      rationale: "Pain/gaps may indicate differentiation opportunities.",
      priority: "HIGH",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY", "SOCIAL"],
      stage: "SCREENING",
    });
    push({
      question: "What monetization models exist and what does YouTube officially require?",
      rationale: "Official monetization policy is high-stakes factual research.",
      priority: "CRITICAL",
      purpose: "POLICY",
      capabilities: ["YOUTUBE_RESEARCH", ...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What production complexity is typically required for candidate formats?",
      rationale: "Operational burden screening.",
      priority: "MEDIUM",
      purpose: "GENERAL",
      capabilities: [...web],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What platform-policy risks matter for the candidate content types?",
      rationale: "Policy risk can invalidate a niche.",
      priority: "HIGH",
      purpose: "POLICY",
      capabilities: ["YOUTUBE_RESEARCH", ...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      stage: "DEEP_DIVE",
    });
  }

  if (d.saas || (d.passive && d.ai) || /\bmicro-?saas\b/i.test(goal)) {
    push({
      question: "What recurring user pain points appear in candidate problem areas?",
      rationale: "Pain-first discovery before solution inventing.",
      priority: "CRITICAL",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY", "SOCIAL"],
      stage: "DISCOVERY",
    });
    push({
      question: "What existing tools / competitors already address these pains?",
      rationale: "Competition map before building.",
      priority: "CRITICAL",
      purpose: "PRODUCT_FEATURE",
      capabilities: ["SOFTWARE_MARKET_RESEARCH", "COMPETITOR_RESEARCH", ...web],
      stage: "SCREENING",
    });
    push({
      question: "How do existing tools price their plans?",
      rationale: "Pricing comparables; not a revenue promise.",
      priority: "HIGH",
      purpose: "PRICING",
      capabilities: ["PRICE_RESEARCH", ...web],
      preferredSourceClasses: ["COMPANY", "PRIMARY_OFFICIAL"],
      stage: "SCREENING",
    });
    push({
      question: "What complaints and unresolved gaps appear in reviews of existing tools?",
      rationale: "Gap discovery from firsthand users.",
      priority: "HIGH",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY"],
      stage: "SCREENING",
    });
    push({
      question: "What implementation complexity and AI/automation potential do candidates imply?",
      rationale: "Feasibility vs automation fit.",
      priority: "MEDIUM",
      purpose: "PRODUCT_FEATURE",
      capabilities: ["SOFTWARE_MARKET_RESEARCH", ...web],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What acquisition channels and willingness-to-pay signals are publicly discussed?",
      rationale: "Go-to-market unknowns without inventing ARR.",
      priority: "MEDIUM",
      purpose: "MARKET_SIZE",
      capabilities: ["MARKET_RESEARCH", ...web],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What platform/API dependencies or policy constraints apply?",
      rationale: "Dependency and policy risk.",
      priority: "HIGH",
      purpose: "POLICY",
      capabilities: [...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL", "COMPANY"],
      stage: "DEEP_DIVE",
    });
  }

  if (d.books) {
    push({
      question: "Which genres currently attract reader attention?",
      rationale: "Attention signals before choosing a genre.",
      priority: "CRITICAL",
      purpose: "TREND",
      capabilities: ["BOOK_MARKET_RESEARCH", "TREND_RESEARCH", ...web],
      stage: "DISCOVERY",
    });
    push({
      question: "What reader expectations and tropes appear in candidate genres?",
      rationale: "Fit-to-market without declaring a winner.",
      priority: "HIGH",
      purpose: "GENERAL",
      capabilities: ["BOOK_MARKET_RESEARCH", ...web],
      stage: "SCREENING",
    });
    push({
      question: "What successful comparable titles exist and how crowded is the shelf?",
      rationale: "Competition density.",
      priority: "HIGH",
      purpose: "GENERAL",
      capabilities: ["BOOK_MARKET_RESEARCH", "COMPETITOR_RESEARCH", ...web],
      stage: "SCREENING",
    });
    push({
      question: "What complaints appear in reviews of comparable titles?",
      rationale: "Gap/pain from readers.",
      priority: "HIGH",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["COMMUNITY", "FORUM"],
      stage: "SCREENING",
    });
    push({
      question: "What pricing and release patterns are common in the candidate genre?",
      rationale: "Market norms.",
      priority: "MEDIUM",
      purpose: "PRICING",
      capabilities: ["BOOK_MARKET_RESEARCH", ...web],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What publishing constraints or platform policies matter?",
      rationale: "Policy/platform constraints.",
      priority: "MEDIUM",
      purpose: "POLICY",
      capabilities: [...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      stage: "DEEP_DIVE",
    });
  }

  // Purpose-driven defaults when domain templates thin
  if (purpose === "POLICY" || d.policy) {
    push({
      question: "What do official platform/help documents currently state about this policy?",
      rationale: "Primary official sources required for policy facts.",
      priority: "CRITICAL",
      purpose: "POLICY",
      capabilities: [...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      stage: "DISCOVERY",
    });
    push({
      question: "Have there been recent official policy updates?",
      rationale: "Recency matters for current rules.",
      priority: "HIGH",
      purpose: "POLICY",
      capabilities: [...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      stage: "SCREENING",
    });
    push({
      question: "How do community discussions interpret or struggle with the policy?",
      rationale: "Community supplements but does not replace official policy.",
      priority: "MEDIUM",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY"],
      stage: "DEEP_DIVE",
    });
  }

  if (purpose === "PRICING" || (d.pricing && !d.etsy)) {
    push({
      question: "What do primary/company sources currently list as prices or fees?",
      rationale: "Prefer primary sources for current pricing.",
      priority: "CRITICAL",
      purpose: "PRICING",
      capabilities: ["PRICE_RESEARCH", ...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL", "COMPANY"],
      stage: "DISCOVERY",
    });
  }

  if (purpose === "CUSTOMER_PAIN" || (d.pain && !drafts.some((x) => x.purpose === "CUSTOMER_PAIN"))) {
    push({
      question: "What firsthand frustrations do users/sellers report in communities and reviews?",
      rationale: "Community/firsthand evidence is the target for pain research.",
      priority: "CRITICAL",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY", "SOCIAL"],
      stage: "DISCOVERY",
    });
  }

  if (purpose === "TREND" || (d.niche && !d.etsy && !d.youtube && !d.saas && !d.books)) {
    push({
      question: "What recent multi-source signals indicate current demand or attention?",
      rationale: "Trend research prefers recent multi-publisher evidence.",
      priority: "CRITICAL",
      purpose: "TREND",
      capabilities: ["TREND_RESEARCH", ...web],
      preferredSourceClasses: ["MAJOR_NEWS", "INDUSTRY_PUBLICATION"],
      stage: "DISCOVERY",
    });
  }

  // Generic opportunity / passive-income skeleton if still sparse
  if (drafts.length < 4) {
    push({
      question: "What candidate problem areas or categories are receiving current demand?",
      rationale: "Discovery before screening.",
      priority: "CRITICAL",
      purpose: "TREND",
      capabilities: ["TREND_RESEARCH", "MARKET_RESEARCH", ...web],
      stage: "DISCOVERY",
    });
    push({
      question: "Which candidates appear to have lower startup cost?",
      rationale: "Constraint-aligned screening.",
      priority: "HIGH",
      purpose: "GENERAL",
      capabilities: [...web],
      stage: "SCREENING",
    });
    push({
      question: "Which candidates appear to have lower operational burden?",
      rationale: "Passive/automation fit is unknown until researched.",
      priority: "HIGH",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY"],
      stage: "SCREENING",
    });
    push({
      question: "How crowded are candidate categories?",
      rationale: "Competition density screening.",
      priority: "HIGH",
      purpose: "GENERAL",
      capabilities: ["COMPETITOR_RESEARCH", ...web],
      stage: "SCREENING",
    });
    push({
      question: "What are customers complaining about in related products/services?",
      rationale: "Pain and gap discovery.",
      priority: "CRITICAL",
      purpose: "CUSTOMER_PAIN",
      capabilities: ["CUSTOMER_PAIN_RESEARCH", ...web],
      preferredSourceClasses: ["FORUM", "COMMUNITY", "SOCIAL"],
      stage: "SCREENING",
    });
    push({
      question: "What successful competitors already exist and how do they price?",
      rationale: "Comparables without inventing margins.",
      priority: "HIGH",
      purpose: "PRICING",
      capabilities: ["COMPETITOR_RESEARCH", "PRICE_RESEARCH", ...web],
      preferredSourceClasses: ["COMPANY"],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What platform dependencies or policy risks apply?",
      rationale: "Dependency and policy unknowns.",
      priority: "HIGH",
      purpose: "POLICY",
      capabilities: [...web],
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      stage: "DEEP_DIVE",
    });
    push({
      question: "What critical evidence is still missing after public-web research?",
      rationale: "Unknown-first closure — including privately held profitability data.",
      priority: "MEDIUM",
      purpose: "GENERAL",
      capabilities: [...web],
      stage: "DEEP_DIVE",
    });
  }

  return dedupeSubquestions(drafts);
}

function makeSearchQuery(
  subq: ResearchSubquestion,
  goal: string,
  domain: ReturnType<typeof detectDomain>,
): string[] {
  const q = subq.question;
  const queries: string[] = [];
  const purpose = subq.purpose ?? "GENERAL";

  if (purpose === "POLICY" && domain.youtube) {
    queries.push("YouTube Partner Program monetization requirements official help");
    queries.push("site:support.google.com youtube monetization eligibility");
  } else if (purpose === "POLICY" && domain.etsy) {
    queries.push("Etsy seller handbook digital downloads policy official");
    queries.push("site:etsy.com help seller policy digital");
  } else if (purpose === "PRICING" && domain.etsy) {
    queries.push("Etsy seller fees listing transaction official 2026");
    queries.push("site:etsy.com help fees and payments");
  } else if (purpose === "CUSTOMER_PAIN" && domain.etsy) {
    queries.push("Etsy sellers reddit complaints fees ads customer messages");
    queries.push("Etsy digital download seller frustrations forum");
  } else if (purpose === "CUSTOMER_PAIN") {
    queries.push(`${extractTopic(goal)} user complaints reddit OR forum`);
    queries.push(`${extractTopic(q)} frustration OR pain points reviews`);
  } else if (purpose === "TREND") {
    queries.push(`${extractTopic(goal)} demand trends 2025 OR 2026`);
    queries.push(`${extractTopic(q)} market interest recent`);
  } else if (purpose === "PRICING") {
    queries.push(`${extractTopic(q)} pricing plans official`);
  } else {
    // Concise purposeful query — not a copy of the subquestion
    queries.push(compressToQuery(q, goal));
  }

  return [...new Set(queries.map((x) => x.trim()).filter(Boolean))];
}

function extractTopic(text: string): string {
  return text
    .replace(/[?]/g, "")
    .replace(
      /\b(what|which|how|are|is|the|a|an|do|does|current|currently|find|me|should|i)\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 8)
    .join(" ");
}

function compressToQuery(subquestion: string, goal: string): string {
  const topic = extractTopic(subquestion);
  const domain = extractTopic(goal).split(" ").slice(0, 4).join(" ");
  return `${domain} ${topic}`.replace(/\s+/g, " ").trim().slice(0, 120);
}

function buildEvidenceRequirements(
  purpose: ResearchPurpose,
  subquestions: ResearchSubquestion[],
  domain: ReturnType<typeof detectDomain>,
): EvidenceRequirement[] {
  const reqs: EvidenceRequirement[] = [];
  const purposes = new Set(
    subquestions.map((s) => s.purpose).filter(Boolean) as ResearchPurpose[],
  );

  if (purposes.has("POLICY") || purpose === "POLICY") {
    reqs.push({
      id: newResearchId("req"),
      purpose: "POLICY",
      description:
        "Must attempt official/primary documentation before relying on blogs for policy facts.",
      preferredSourceClasses: ["PRIMARY_OFFICIAL"],
      minimumDistinctSources: 1,
      freshnessRequirement: "Prefer current/recent official pages",
      required: true,
    });
  }
  if (purposes.has("PRICING") || purpose === "PRICING") {
    reqs.push({
      id: newResearchId("req"),
      purpose: "PRICING",
      description:
        "Prefer company/platform primary sources for current fees and prices.",
      preferredSourceClasses: ["PRIMARY_OFFICIAL", "COMPANY", "MARKETPLACE"],
      minimumDistinctSources: 1,
      freshnessRequirement: "Current/recent required",
      required: true,
    });
  }
  if (purposes.has("CUSTOMER_PAIN") || purpose === "CUSTOMER_PAIN") {
    reqs.push({
      id: newResearchId("req"),
      purpose: "CUSTOMER_PAIN",
      description:
        "Deliberately seek community/forum/review firsthand evidence — not only corporate pages.",
      preferredSourceClasses: ["FORUM", "COMMUNITY", "SOCIAL"],
      minimumDistinctSources: 2,
      freshnessRequirement: "Recent discussions preferred",
      required: true,
    });
  }
  if (purposes.has("TREND") || purpose === "TREND") {
    reqs.push({
      id: newResearchId("req"),
      purpose: "TREND",
      description: "Recent multi-source evidence preferred for trend/demand signals.",
      preferredSourceClasses: ["MAJOR_NEWS", "INDUSTRY_PUBLICATION"],
      minimumDistinctSources: 3,
      freshnessRequirement: "Recent evidence strongly preferred",
      required: false,
    });
  }
  if (purposes.has("MARKET_SIZE")) {
    reqs.push({
      id: newResearchId("req"),
      purpose: "MARKET_SIZE",
      description:
        "Prefer methodological/industry/official data; anecdotes are insufficient for averages.",
      preferredSourceClasses: ["INDUSTRY_PUBLICATION", "GOVERNMENT", "ACADEMIC"],
      minimumDistinctSources: 2,
      freshnessRequirement: "Recent when claiming current size",
      required: false,
    });
  }

  // Historical vs current
  if (/over time|history|changed|historical/i.test(domain ? "" : "")) {
    /* filled below via goal in caller */
  }
  void domain;
  return reqs;
}

export function createResearchPlan(
  request: ResearchPlanningRequest,
): ResearchPlan {
  const mode = request.mode ?? "fixture";
  const budget: Required<ResearchBudget> = {
    ...DEFAULT_RESEARCH_BUDGET,
    ...request.budget,
  };

  const norm = normalizeResearchGoal(request.goal);
  const purpose =
    request.purpose ??
    inferCredibilityPurpose(request.goal) ??
    "GENERAL";

  const domain = detectDomain(request.goal);
  let drafts = buildDrafts(request.goal, purpose);

  // Historical vs current distinction
  if (/over time|history|how have .* changed|historical/i.test(request.goal)) {
    drafts.unshift({
      question: "How have the relevant fees/policies/metrics changed historically?",
      rationale: "Historical change research differs from current snapshot.",
      priority: "HIGH",
      purpose: purpose === "PRICING" ? "PRICING" : "GENERAL",
      capabilities: ["GENERAL_WEB_SEARCH", "PAGE_FETCH"],
      stage: "DISCOVERY",
    });
  }

  drafts = dedupeSubquestions(drafts).slice(0, budget.maxSubquestions);

  // Materialize subquestions with IDs
  const subquestions: ResearchSubquestion[] = drafts.map((d) => ({
    id: newResearchId("subq"),
    question: d.question,
    rationale: d.rationale,
    priority: d.priority,
    purpose: d.purpose,
    capabilities: d.capabilities,
    preferredSourceClasses: d.preferredSourceClasses,
    expectedEvidenceTypes: d.expectedEvidenceTypes,
    status: "PLANNED" as const,
    warnings: [],
  }));

  // Wire dependsOn by draft index
  for (let i = 0; i < drafts.length; i++) {
    const deps = drafts[i]!.dependsOnIndex ?? [];
    if (deps.length) {
      subquestions[i]!.dependsOnSubquestionIds = deps
        .map((di) => subquestions[di]?.id)
        .filter(Boolean) as string[];
    }
  }

  // Capability bindings for all desired caps
  const desiredCaps = [
    ...new Set(subquestions.flatMap((s) => s.capabilities)),
  ];
  const capabilityBindings = desiredCaps.map((c) =>
    capabilityStatus(c, mode),
  );

  // Mark subquestions blocked if all dedicated caps unavailable and no web fallback usable
  for (const s of subquestions) {
    const bindings = s.capabilities.map(
      (c) => capabilityBindings.find((b) => b.desired === c)!,
    );
    const anyUsable = bindings.some(
      (b) =>
        b.status === "AVAILABLE" ||
        b.status === "PARTIAL" ||
        !!b.executionCapability,
    );
    if (!anyUsable) {
      s.status = "BLOCKED";
      s.warnings.push("No usable capability for this subquestion");
    } else {
      s.status = "READY";
      const unavailable = bindings.filter((b) => b.status === "UNAVAILABLE");
      for (const u of unavailable) {
        if (u.fallbackReason) {
          s.warnings.push(
            `Desired ${u.desired} UNAVAILABLE — ${u.fallbackReason}`,
          );
        }
      }
    }
  }

  // Generate planned queries (distinct from subquestions), enforce budget + dedupe
  const plannedQueries: PlannedSearchQuery[] = [];
  const seenQueries = new Set<string>();
  const ordered = orderSubquestions(subquestions);

  for (const s of ordered) {
    if (plannedQueries.length >= budget.maxQueries) break;
    if (s.status === "BLOCKED") continue;
    const variants = makeSearchQuery(s, request.goal, domain);
    let prio = 1;
    for (const query of variants) {
      if (plannedQueries.length >= budget.maxQueries) break;
      const key = query.toLowerCase().replace(/\s+/g, " ").trim();
      if (seenQueries.has(key)) continue;
      seenQueries.add(key);

      const binding =
        capabilityBindings.find(
          (b) =>
            s.capabilities.includes(b.desired) &&
            (b.status === "AVAILABLE" || b.executionCapability),
        ) ?? capabilityBindings.find((b) => s.capabilities.includes(b.desired));

      const execCap =
        binding?.status === "AVAILABLE"
          ? binding.desired
          : binding?.executionCapability ?? "GENERAL_WEB_SEARCH";

      // Never silently claim dedicated cap when unavailable
      plannedQueries.push({
        id: newResearchId("query"),
        subquestionId: s.id,
        query,
        capability: execCap,
        priority: prio++,
        rationale:
          binding?.status === "UNAVAILABLE"
            ? `Fallback query via ${execCap}; desired ${binding.desired} unavailable`
            : `Supports subquestion: ${s.question}`,
      });
    }
  }

  const evidenceRequirements = buildEvidenceRequirements(
    purpose,
    subquestions,
    domain,
  );
  if (/over time|history|changed/i.test(request.goal)) {
    evidenceRequirements.push({
      id: newResearchId("req"),
      purpose: purpose,
      description:
        "Historical change questions need both older and recent evidence; current-only sources are incomplete.",
      freshnessRequirement: "Mix of historical and recent",
      required: false,
    });
  }

  const criticalUnknowns = [
    normalizeResearchUnknown({
      question: "Actual demand / willingness to pay",
      reason: "Public web may not establish private demand metrics.",
    }),
    normalizeResearchUnknown({
      question: "True profit margins",
      reason:
        "True profit margin may not be publicly measurable; plan does not guarantee an answer.",
    }),
  ];
  if (domain.etsy || domain.youtube) {
    criticalUnknowns.push(
      normalizeResearchUnknown({
        question: "Marketplace/platform-native performance metrics",
        reason: "Dedicated native research adapters are unavailable; public-web only.",
      }),
    );
  }

  const userConstraints: ResearchUserConstraint[] = [
    ...norm.constraints,
    ...(request.userConstraints ?? []).map((t) => ({
      id: newResearchId("constraint"),
      text: t,
    })),
  ];

  // Plan status from capability honesty
  const unavailableDedicated = capabilityBindings.filter(
    (b) =>
      b.status === "UNAVAILABLE" &&
      ["ETSY_RESEARCH", "YOUTUBE_RESEARCH", "SOFTWARE_MARKET_RESEARCH"].includes(
        b.desired,
      ),
  );
  let status: ResearchPlanStatus = "READY";
  const warnings = [...norm.warnings];

  if (unavailableDedicated.length) {
    status = "PARTIAL";
    for (const u of unavailableDedicated) {
      warnings.push(
        `${u.desired} UNAVAILABLE — ${u.fallbackReason ?? "no adapter"}`,
      );
    }
    warnings.push(
      "Public-web research can proceed; marketplace/platform-native metrics remain unavailable. Do not label native research complete.",
    );
  }
  if (subquestions.every((s) => s.status === "BLOCKED")) {
    status = "INSUFFICIENT_CAPABILITY";
  } else if (subquestions.some((s) => s.status === "BLOCKED")) {
    status = "PARTIAL";
  }

  // Stages
  const stages = (
    ["DISCOVERY", "SCREENING", "DEEP_DIVE"] as const
  ).map((name) => ({
    name,
    subquestionIds: drafts
      .map((d, i) => (d.stage === name ? subquestions[i]!.id : null))
      .filter(Boolean) as string[],
  })).filter((s) => s.subquestionIds.length);

  const plan: ResearchPlan = {
    id: newResearchId("plan"),
    runId: request.runId,
    goal: request.goal.trim(),
    normalizedGoal: norm.normalizedGoal,
    purpose,
    status,
    subquestions: ordered.map((s) => subquestions.find((x) => x.id === s.id)!),
    plannedQueries,
    evidenceRequirements,
    preferredCapabilities: desiredCaps,
    capabilityBindings,
    stopCriteria: {
      minimumUsableEvidence: 3,
      minimumDistinctSources: 2,
      requiredPurposesCovered: [
        ...new Set(
          subquestions
            .filter((s) => s.priority === "CRITICAL")
            .map((s) => s.purpose)
            .filter(Boolean) as ResearchPurpose[],
        ),
      ],
      requirePrimarySourceFor: [
        ...(evidenceRequirements.some((r) => r.purpose === "POLICY")
          ? (["POLICY"] as ResearchPurpose[])
          : []),
        ...(evidenceRequirements.some((r) => r.purpose === "PRICING")
          ? (["PRICING"] as ResearchPurpose[])
          : []),
      ],
      allowInsufficientEvidence: true,
    },
    budget,
    userConstraints,
    assumptions: norm.assumptions,
    criticalUnknowns,
    stages,
    warnings,
    createdAt: nowIso(),
    method: "DETERMINISTIC",
  };

  const validation = validateResearchPlan(plan);
  if (!validation.ok) {
    plan.warnings.push(...validation.errors.map((e) => `VALIDATION: ${e}`));
    if (validation.errors.some((e) => /circular/i.test(e))) {
      throw new Error(validation.errors.find((e) => /circular/i.test(e))!);
    }
  }

  return plan;
}

export type ResearchPlanner = {
  plan(request: ResearchPlanningRequest): Promise<ResearchPlan> | ResearchPlan;
};

export const deterministicResearchPlanner: ResearchPlanner = {
  plan: (request) => createResearchPlan(request),
};
