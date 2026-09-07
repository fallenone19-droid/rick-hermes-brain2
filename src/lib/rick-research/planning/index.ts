/**
 * Stage 8 research planning public API.
 */
export {
  createResearchPlan,
  normalizeResearchGoal,
  deterministicResearchPlanner,
  type ResearchPlanner,
} from "@/lib/rick-research/planning/plan";
export {
  validateResearchPlan,
  hasCircularDependencies,
  dependencyDepth,
  orderSubquestions,
} from "@/lib/rick-research/planning/validate";
export {
  formatResearchPlan,
  formatSubquestionCoverage,
} from "@/lib/rick-research/planning/format";
export {
  executeResearchPlan,
  planAndExecuteResearch,
  researchPlanExecutor,
  type ResearchPlanExecutor,
} from "@/lib/rick-research/planning/execute";
