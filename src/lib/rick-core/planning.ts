import type { Plan, PlanStep, TaskStatus } from "@/lib/rick-core/types";

function nid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function buildPlan(goal: string, stepTitles: string[]): Plan {
  const now = new Date().toISOString();
  const steps: PlanStep[] = stepTitles.map((title) => ({
    id: nid("step"),
    title,
    status: "todo" as TaskStatus,
  }));
  return {
    id: nid("plan"),
    goal: goal.trim(),
    steps,
    createdAt: now,
    updatedAt: now,
  };
}

export function defaultCorePlanForIntent(kind: string, userText: string): Plan {
  if (kind === "brainstorm") {
    return buildPlan(`Explore: ${userText.slice(0, 80)}`, [
      "Clarify goal (commercial vs brand vs experiment)",
      "Capture idea to vault RICK/Memory (no factory start)",
      "List 3 stronger alternative directions",
      "Ask Michael which direction to pressure-test",
    ]);
  }
  if (kind === "command") {
    return buildPlan(`Requested: ${userText.slice(0, 80)}`, [
      "Confirm which locked-plan phase owns this",
      "If not active phase → STRAY and stop",
      "If allowed → draft steps + approval gate",
      "Execute only after approval for L2+",
    ]);
  }
  return buildPlan(`Clarify: ${userText.slice(0, 80)}`, [
    "Ask one clarifying question",
    "Classify intent again",
    "Propose next Phase 0 Core action only",
  ]);
}

export function formatPlan(plan: Plan): string {
  return [
    `Plan ${plan.id}`,
    `Goal: ${plan.goal}`,
    ...plan.steps.map((s, i) => `${i + 1}. [${s.status}] ${s.title}`),
  ].join("\n");
}
