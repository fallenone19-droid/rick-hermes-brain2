/**
 * Rick Eyes Stage 8 — query planning smoke.
 * Run: npm run smoke:eyes-stage8
 */
import {
  createResearchPlan,
  executeResearchPlan,
  formatResearchPlan,
  hasCircularDependencies,
  normalizeResearchGoal,
  orderSubquestions,
  planAndExecuteResearch,
  runResearch,
  validateResearchPlan,
} from "../src/lib/rick-research";
import type { ResearchSubquestion } from "../src/lib/rick-research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Rick Eyes Stage 8 query planning smoke ===\n");

  const goal = "Is an Etsy digital-download store worth entering?";
  const plan = createResearchPlan({ goal, mode: "live" });

  assert(!!plan.id && /^plan_/.test(plan.id), "Test 1: ResearchPlan created");
  assert(plan.goal === goal, "Test 2: goal preserved");
  assert(!!plan.normalizedGoal?.trim(), "Test 3: normalizedGoal created");
  assert(!!plan.purpose, "Test 4: purpose assigned");
  assert(plan.subquestions.length >= 5, `Test 5: subquestions created (${plan.subquestions.length})`);
  assert(
    plan.subquestions.every((s) =>
      ["CRITICAL", "HIGH", "MEDIUM", "LOW"].includes(s.priority),
    ),
    "Test 6: priorities valid",
  );
  assert(
    plan.subquestions.every((s) => s.capabilities.length > 0),
    "Test 7: capabilities attached",
  );
  assert(plan.evidenceRequirements.length >= 1, "Test 8: evidence requirements created");
  assert(!!plan.stopCriteria, "Test 9: stop criteria created");

  // Constraints / assumptions / unknowns
  const g2 = createResearchPlan({
    goal: "Find AI passive income under $500 budget, 10 hours/week, no inventory",
    mode: "fixture",
    userConstraints: ["wants AI-heavy automation"],
  });
  assert(g2.userConstraints.length >= 1, "Test 10: user constraints preserved");
  assert(Array.isArray(g2.assumptions), "Test 11: assumptions separate");
  assert(g2.criticalUnknowns.length >= 1, "Test 12: unknowns represented");

  // query != subquestion
  assert(
    plan.plannedQueries.every((q) => {
      const sq = plan.subquestions.find((s) => s.id === q.subquestionId);
      return sq && q.query.trim().toLowerCase() !== sq.question.trim().toLowerCase();
    }),
    "Test 13: query != subquestion",
  );
  assert(plan.plannedQueries.length >= 3, "Test 14: planned queries created");

  // Dedupe
  const dupPlan = createResearchPlan({
    goal: "What does Etsy charge? How much does Etsy cost for sellers?",
    mode: "fixture",
  });
  const qTexts = dupPlan.subquestions.map((s) => s.question.toLowerCase());
  assert(new Set(qTexts).size === qTexts.length, "Test 15: duplicate subquestions reduced");
  const pq = dupPlan.plannedQueries.map((q) => q.query.toLowerCase());
  assert(new Set(pq).size === pq.length, "Test 16: duplicate queries reduced");

  // Circular dependency
  const a: ResearchSubquestion = {
    id: "subq_a",
    question: "A?",
    rationale: "r",
    priority: "HIGH",
    capabilities: ["GENERAL_WEB_SEARCH"],
    dependsOnSubquestionIds: ["subq_b"],
    status: "PLANNED",
    warnings: [],
  };
  const b: ResearchSubquestion = {
    id: "subq_b",
    question: "B?",
    rationale: "r",
    priority: "HIGH",
    capabilities: ["GENERAL_WEB_SEARCH"],
    dependsOnSubquestionIds: ["subq_a"],
    status: "PLANNED",
    warnings: [],
  };
  assert(hasCircularDependencies([a, b]).circular, "Test 17: circular dependency detected");

  const ordered = orderSubquestions(plan.subquestions);
  assert(ordered.length === plan.subquestions.length, "Test 18: dependency ordering valid");

  // Capability honesty — ETSY
  const etsyBind = plan.capabilityBindings.find((c) => c.desired === "ETSY_RESEARCH");
  assert(!!etsyBind, "Test 19 setup: ETSY_RESEARCH desired");
  assert(etsyBind!.status === "UNAVAILABLE", "Test 19/61 CRITICAL: unavailable capability surfaced");
  assert(
    etsyBind!.executionCapability === "GENERAL_WEB_SEARCH" &&
      /fallback/i.test(etsyBind!.fallbackReason ?? ""),
    "Test 20: fallback explicitly labeled",
  );
  assert(
    !plan.capabilityBindings.some(
      (c) => c.desired === "ETSY_RESEARCH" && c.status === "AVAILABLE",
    ),
    "Test 21: no silent capability substitution as AVAILABLE",
  );
  assert(
    plan.plannedQueries.some((q) => q.capability === "GENERAL_WEB_SEARCH"),
    "Test 22: GENERAL_WEB_SEARCH fallback works",
  );
  assert(
    plan.status === "PARTIAL" || plan.warnings.some((w) => /ETSY_RESEARCH UNAVAILABLE/i.test(w)),
    "Test 23: dedicated marketplace remains unavailable / PARTIAL",
  );

  // POLICY primary
  const ytPolicy = createResearchPlan({
    goal: "What are YouTube's monetization rules?",
    mode: "live",
  });
  assert(
    ytPolicy.evidenceRequirements.some(
      (r) =>
        r.purpose === "POLICY" &&
        r.preferredSourceClasses?.includes("PRIMARY_OFFICIAL"),
    ) ||
      ytPolicy.subquestions.some((s) =>
        s.preferredSourceClasses?.includes("PRIMARY_OFFICIAL"),
      ),
    "Test 24/62 CRITICAL: primary-source requirement for POLICY",
  );

  // PRICING primary
  assert(
    plan.evidenceRequirements.some(
      (r) =>
        r.purpose === "PRICING" &&
        (r.preferredSourceClasses?.includes("PRIMARY_OFFICIAL") ||
          r.preferredSourceClasses?.includes("MARKETPLACE")),
    ),
    "Test 25: primary-source requirement for PRICING",
  );

  // CUSTOMER_PAIN community
  const pain = createResearchPlan({
    goal: "What frustrates Etsy sellers?",
    mode: "fixture",
  });
  assert(
    pain.subquestions.some((s) =>
      s.preferredSourceClasses?.some((c) =>
        ["FORUM", "COMMUNITY", "SOCIAL"].includes(c),
      ),
    ),
    "Test 26/63 CRITICAL: community evidence target for CUSTOMER_PAIN",
  );

  // TREND recency
  const trend = createResearchPlan({
    goal: "What trends are rising in AI tools this year?",
    purpose: "TREND",
    mode: "fixture",
  });
  assert(
    trend.evidenceRequirements.some(
      (r) => r.purpose === "TREND" && /recent/i.test(r.freshnessRequirement ?? ""),
    ),
    "Test 27: recency requirement for TREND",
  );

  const hist = createResearchPlan({
    goal: "How have Etsy seller fees changed over time?",
    mode: "fixture",
  });
  assert(
    hist.evidenceRequirements.some((r) =>
      /historical|older and recent|mix/i.test(
        `${r.description} ${r.freshnessRequirement ?? ""}`,
      ),
    ) || hist.subquestions.some((s) => /histor/i.test(s.question)),
    "Test 28: historical vs current treated differently",
  );

  // Budgets
  const budgeted = createResearchPlan({
    goal: "Find me a micro-SaaS opportunity",
    mode: "fixture",
    budget: { maxQueries: 5, maxSubquestions: 6, maxPages: 10 },
  });
  assert(
    budgeted.plannedQueries.length <= 5,
    `Test 29/65 CRITICAL: query budget enforced (${budgeted.plannedQueries.length})`,
  );
  assert(
    budgeted.subquestions.length <= 6,
    `Test 30: subquestion budget enforced (${budgeted.subquestions.length})`,
  );
  assert(budgeted.budget.maxPages === 10, "Test 31: page budget represented");

  // Execution order deterministic
  const o1 = orderSubquestions(plan.subquestions).map((s) => s.id).join(",");
  const o2 = orderSubquestions(plan.subquestions).map((s) => s.id).join(",");
  assert(o1 === o2, "Test 32: execution order deterministic");

  // Decomposition critical — not one query
  const topics = plan.subquestions.map((s) => s.question.toLowerCase()).join(" ");
  assert(
    /fee/.test(topics) &&
      /demand|competition|pricing|pain|policy|operational|burden|crowded/.test(
        topics,
      ),
    "Test 60 CRITICAL: one query is not a plan — multi-topic decomposition",
  );
  assert(
    !plan.plannedQueries.every((q) => /is etsy worth it/i.test(q.query)) &&
      plan.plannedQueries.length > 1,
    "Test 60b: not a single generic query",
  );

  // Revenue guarantee
  const rev = normalizeResearchGoal(
    "Find me something guaranteed to make $10k/month.",
  );
  assert(
    /unknown|validat/i.test(rev.normalizedGoal) &&
      !/guaranteed \$10k/i.test(rev.normalizedGoal),
    "Test 37/64 CRITICAL: income guarantee normalized",
  );
  const revPlan = createResearchPlan({
    goal: "Find me something guaranteed to make $10k/month.",
    mode: "fixture",
  });
  assert(
    !revPlan.subquestions.some((s) =>
      /prove guaranteed \$10k|evidence proving guaranteed/i.test(s.question),
    ),
    "Test 38: unsupported revenue promise absent",
  );

  // No answer leakage
  const best = createResearchPlan({
    goal: "What is the best AI business?",
    mode: "fixture",
  });
  const blob = formatResearchPlan(best);
  assert(
    !/AI automation agency is the best/i.test(blob) &&
      !/\bis the best\b/i.test(
        best.subquestions.map((s) => s.question).join(" "),
      ),
    "Test 67 CRITICAL: no answer leakage in planner",
  );

  // Unknown profit margin
  const margin = createResearchPlan({
    goal: "Which niche has the highest true profit margin?",
    mode: "fixture",
  });
  assert(
    margin.criticalUnknowns.some((u) =>
      /profit margin|not be publicly measurable/i.test(`${u.question} ${u.reason}`),
    ),
    "Test 66 CRITICAL: critical unknown preserved",
  );

  // Validation ok for normal plan
  assert(validateResearchPlan(plan).ok, "validateResearchPlan ok for normal plan");

  // Pipeline attach
  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
    planFirst: true,
  });
  assert(!!run.researchPlan, "Test 39: plan attached to ResearchRun");

  const executed = await executeResearchPlan(plan, { mode: "fixture" });
  assert(
    Array.isArray(executed.subquestionCoverage),
    "Test 34: evidence coverage tracked",
  );
  assert(
    executed.subquestionCoverage!.some((c) => c.notes?.some((n) => /blocked/i.test(n))) ||
      executed.subquestionCoverage!.length === plan.subquestions.length,
    "Test 33: partial/blocked subquestion failure preserved in coverage",
  );
  assert(
    (executed.syntheses?.length ?? 0) >= 1,
    "Test 35: Stage 7 synthesis callable (run-level and/or per-subquestion)",
  );
  assert(
    executed.warnings.some((w) => /not opportunity ranking/i.test(w)),
    "Test 36: top-level summary does not become opportunity ranking",
  );

  const pe = await planAndExecuteResearch(
    "Find me a passive-income opportunity using AI.",
    { mode: "fixture" },
  );
  assert(!!pe.researchPlan && pe.researchPlan.subquestions.length >= 4, "DoD: AI passive plan");

  console.log("\n=== Rick Eyes Stage 8 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
