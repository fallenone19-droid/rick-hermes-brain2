/**
 * Stage C projects / passive-income views — aggregate real data only.
 */
import { listProjects } from "./tasks.js";
import { listManagedTasks } from "./task-mgmt.js";
import { listIncomeSources, aggregateIncome } from "./income-providers.js";
import { listMoneyGoals, goalProgress } from "./money-goals.js";
import { listActivity } from "./activity.js";
import { listHumanAttentionItems } from "./approvals-inbox.js";
import { listBoundApprovals } from "./bound-approvals.js";

/** Canonical display projects (may map to SQLite projects when present). */
export const CANONICAL_PROJECT_VIEWS = [
  { key: "books", name: "Books", type: "digital", match: /book|kdp/i },
  { key: "youtube", name: "YouTube", type: "ads", match: /youtube|yt/i },
  { key: "creator_brand", name: "Creator Brand", type: "brand", match: /creator|brand/i },
];

export function listProjectOverviews() {
  let dbProjects = [];
  try {
    dbProjects = listProjects();
  } catch {
    dbProjects = [];
  }
  const tasks = listManagedTasks({});
  const income = listIncomeSources();
  const agg = aggregateIncome(income);
  const goals = listMoneyGoals().filter((g) => g.status === "ACTIVE" || g.status === "PAUSED");
  const activity = listActivity(30);
  const approvals = [
    ...listHumanAttentionItems().filter(
      (i) => i.status === "WAITING_FOR_YOU" || i.status === "PARKED_HUMAN",
    ),
  ];
  let bound = [];
  try {
    bound = listBoundApprovals("PENDING");
  } catch {
    bound = [];
  }

  const views = CANONICAL_PROJECT_VIEWS.map((c) => {
    const dbMatch = dbProjects.find((p) => c.match.test(p.name || ""));
    const projectTasks = tasks.filter(
      (t) =>
        t.projectId === c.key ||
        (dbMatch && t.projectId === dbMatch.id) ||
        c.match.test(t.title || "") ||
        c.match.test(t.description || ""),
    );
    const working = projectTasks.find((t) => t.workflowState === "WORKING");
    const blockers = projectTasks.filter(
      (t) =>
        t.workflowState === "BLOCKED" ||
        t.workflowState === "RECONCILE_REQUIRED" ||
        t.workflowState === "WAITING_FOR_YOU",
    );
    const goal =
      goals.find((g) => g.scope === "PROJECT" && g.scopeRef === (dbMatch?.id || c.key)) ||
      goals.find((g) => c.match.test(g.goalName || "")) ||
      null;
    const incomeSrc = income.find(
      (s) =>
        (c.key === "youtube" && s.sourceId === "youtube_ads") ||
        (c.key === "books" && s.sourceId === "books_kdp") ||
        (c.key === "creator_brand" && s.sourceId === "creator_brand"),
    );
    const hasData =
      projectTasks.length > 0 ||
      (incomeSrc &&
        (incomeSrc.connectionStatus === "CONNECTED" ||
          incomeSrc.connectionStatus === "MANUAL_ONLY")) ||
      Boolean(goal);

    return {
      projectId: dbMatch?.id || null,
      projectKey: c.key,
      projectName: dbMatch?.name || c.name,
      projectType: c.type,
      status: working ? "ACTIVE" : blockers.length ? "BLOCKED" : hasData ? "IDLE" : "NO_DATA",
      currentFocus: working?.title || blockers[0]?.title || null,
      currentTask: working || null,
      activeGoal: goal,
      settledRevenue: incomeSrc?.actualSettled ?? null,
      pendingRevenue: incomeSrc?.pending ?? null,
      estimatedRevenue: incomeSrc?.estimated ?? null,
      expenses: incomeSrc?.expenses ?? null,
      net:
        typeof incomeSrc?.actualSettled === "number"
          ? incomeSrc.actualSettled - (incomeSrc.expenses || 0)
          : null,
      progress: goal ? goalProgress(goal) : null,
      recentActivity: activity
        .filter(
          (e) =>
            e.project_id === dbMatch?.id ||
            c.match.test(e.summary || "") ||
            projectTasks.some((t) => t.id === e.task_id),
        )
        .slice(0, 5),
      blockers,
      approvalsNeeded: [
        ...approvals.filter((a) => a.project === dbMatch?.id || c.match.test(String(a.project || a.what || ""))),
        ...bound.filter((b) => b.project === dbMatch?.id || b.project === c.key),
      ],
      nextRecommendedActions: working
        ? [`Continue: ${working.title}`]
        : blockers.length
          ? [`Unblock: ${blockers[0].title}`]
          : hasData
            ? ["Review income / goals", "Create ordinary research task"]
            : ["NO DATA — add MANUAL income or create a task"],
      hasData,
      strategy: {
        recommendation: hasData
          ? "Prioritize already-authorized ordinary work toward goals"
          : "No real data yet — start with MANUAL tracking or connect a read-only provider",
        authorizedAction: "None automatic — recommendations ≠ authorized spend/publish",
      },
    };
  });

  // Also include unmatched SQLite projects
  for (const p of dbProjects) {
    if (views.some((v) => v.projectId === p.id)) continue;
    const projectTasks = tasks.filter((t) => t.projectId === p.id);
    views.push({
      projectId: p.id,
      projectKey: p.id,
      projectName: p.name,
      projectType: "other",
      status: projectTasks.length ? "ACTIVE" : "NO_DATA",
      currentFocus: projectTasks[0]?.title || null,
      currentTask: projectTasks[0] || null,
      activeGoal: null,
      settledRevenue: null,
      pendingRevenue: null,
      estimatedRevenue: null,
      expenses: null,
      net: null,
      progress: null,
      recentActivity: activity.filter((e) => e.project_id === p.id).slice(0, 5),
      blockers: projectTasks.filter((t) => t.workflowState === "BLOCKED"),
      approvalsNeeded: [],
      nextRecommendedActions: projectTasks.length
        ? ["Continue project tasks"]
        : ["NO DATA"],
      hasData: projectTasks.length > 0,
      strategy: {
        recommendation: "Ordinary local work only unless approved",
        authorizedAction: "None automatic",
      },
    });
  }

  return {
    projects: views,
    overallIncome: agg,
  };
}

/** DB projects plus the canonical views, so task forms are not an empty select. */
export function taskProjectChoices(dbProjects = []) {
  const rows = (dbProjects || []).map((p) => ({ id: p.id, name: p.name }));
  for (const c of CANONICAL_PROJECT_VIEWS) {
    if (rows.some((p) => p.id === c.key || c.match.test(String(p.name || "")))) {
      continue;
    }
    rows.push({ id: c.key, name: c.name });
  }
  return rows;
}

export function getProjectOverview(keyOrId) {
  return (
    listProjectOverviews().projects.find(
      (p) => p.projectKey === keyOrId || p.projectId === keyOrId,
    ) || null
  );
}
