/**
 * Stage 8 — research plan validation (circular deps, budgets, capabilities).
 */
import type {
  ResearchCapability,
  ResearchPlan,
  ResearchSubquestion,
} from "@/lib/rick-research/types";
import { RESEARCH_CAPABILITIES } from "@/lib/rick-research/registry";

const KNOWN = new Set<string>(RESEARCH_CAPABILITIES);

export function hasCircularDependencies(
  subquestions: ResearchSubquestion[],
): { circular: boolean; cycle?: string[] } {
  const byId = new Map(subquestions.map((s) => [s.id, s]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];

  function dfs(id: string): boolean {
    if (visiting.has(id)) {
      stack.push(id);
      return true;
    }
    if (visited.has(id)) return false;
    visiting.add(id);
    stack.push(id);
    const node = byId.get(id);
    for (const dep of node?.dependsOnSubquestionIds ?? []) {
      if (!byId.has(dep)) continue;
      if (dfs(dep)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    stack.pop();
    return false;
  }

  for (const s of subquestions) {
    if (dfs(s.id)) {
      return { circular: true, cycle: [...stack] };
    }
  }
  return { circular: false };
}

export function dependencyDepth(
  subquestions: ResearchSubquestion[],
): number {
  const byId = new Map(subquestions.map((s) => [s.id, s]));
  const memo = new Map<string, number>();

  function depth(id: string, stack: Set<string>): number {
    if (memo.has(id)) return memo.get(id)!;
    if (stack.has(id)) return Infinity;
    stack.add(id);
    const deps = byId.get(id)?.dependsOnSubquestionIds ?? [];
    let max = 0;
    for (const d of deps) {
      if (!byId.has(d)) continue;
      max = Math.max(max, 1 + depth(d, stack));
    }
    stack.delete(id);
    memo.set(id, max);
    return max;
  }

  let m = 0;
  for (const s of subquestions) {
    m = Math.max(m, depth(s.id, new Set()));
  }
  return m;
}

export function validateResearchPlan(plan: ResearchPlan): {
  ok: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!plan.goal?.trim()) errors.push("goal required");
  if (!plan.normalizedGoal?.trim()) errors.push("normalizedGoal required");
  if (!plan.subquestions?.length) errors.push("empty critical questions");

  for (const s of plan.subquestions) {
    for (const c of s.capabilities) {
      if (!KNOWN.has(c)) errors.push(`unknown capability: ${c}`);
    }
  }
  for (const q of plan.plannedQueries) {
    if (!KNOWN.has(q.capability as ResearchCapability)) {
      errors.push(`unknown query capability: ${q.capability}`);
    }
    if (!plan.subquestions.some((s) => s.id === q.subquestionId)) {
      errors.push(`query references unknown subquestion ${q.subquestionId}`);
    }
  }

  const circ = hasCircularDependencies(plan.subquestions);
  if (circ.circular) {
    errors.push(`INVALID_RESEARCH_PLAN: circular dependency ${circ.cycle?.join("→")}`);
  }

  const depth = dependencyDepth(plan.subquestions);
  if (depth > 5) {
    errors.push(`dependency depth ${depth} exceeds max 5`);
  }

  const maxSq = plan.budget.maxSubquestions ?? 12;
  const maxQ = plan.budget.maxQueries ?? 30;
  if (plan.subquestions.length > maxSq) {
    errors.push(`subquestion budget exceeded (${plan.subquestions.length}>${maxSq})`);
  }
  if (plan.plannedQueries.length > maxQ) {
    errors.push(`query budget exceeded (${plan.plannedQueries.length}>${maxQ})`);
  }

  // Subquestion text must not equal its search queries (intent ≠ execution)
  for (const s of plan.subquestions) {
    const qs = plan.plannedQueries.filter((q) => q.subquestionId === s.id);
    for (const q of qs) {
      if (q.query.trim().toLowerCase() === s.question.trim().toLowerCase()) {
        errors.push(`query equals subquestion for ${s.id}`);
      }
    }
  }

  // Answer leakage: planner must not declare a niche/business "best"
  if (
    /\b(is the best|definitely best|clearly profitable|guaranteed)\b/i.test(
      plan.normalizedGoal + " " + plan.subquestions.map((s) => s.question).join(" "),
    )
  ) {
    errors.push("plan smuggles conclusions into decomposition");
  }

  return { ok: errors.length === 0, errors };
}

/** Stable execution order: priority then dependency order. */
export function orderSubquestions(
  subquestions: ResearchSubquestion[],
): ResearchSubquestion[] {
  const pri: Record<string, number> = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
    LOW: 3,
  };
  const byId = new Map(subquestions.map((s) => [s.id, s]));
  const result: ResearchSubquestion[] = [];
  const placed = new Set<string>();

  const sorted = [...subquestions].sort(
    (a, b) => (pri[a.priority] ?? 9) - (pri[b.priority] ?? 9),
  );

  function canPlace(s: ResearchSubquestion): boolean {
    return (s.dependsOnSubquestionIds ?? []).every(
      (d) => placed.has(d) || !byId.has(d),
    );
  }

  let guard = 0;
  while (result.length < sorted.length && guard < sorted.length * 3) {
    guard += 1;
    let progressed = false;
    for (const s of sorted) {
      if (placed.has(s.id)) continue;
      if (canPlace(s)) {
        result.push(s);
        placed.add(s.id);
        progressed = true;
      }
    }
    if (!progressed) {
      for (const s of sorted) {
        if (!placed.has(s.id)) {
          result.push(s);
          placed.add(s.id);
        }
      }
      break;
    }
  }
  return result;
}
