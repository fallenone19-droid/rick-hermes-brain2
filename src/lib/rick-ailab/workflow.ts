import type {
  AiApproach,
  AiLabApproachPlan,
  AiLabDataPlan,
  AiLabDeployPlan,
  AiLabEvaluation,
  AiLabModelChoice,
  AiLabMonitorPlan,
  AiLabProblem,
  AiLabProject,
  AiLabRequirements,
  AiLabResearch,
  AiLabTrainPlan,
} from "@/lib/rick-ailab/types";

export function buildProblem(project: AiLabProject): AiLabProject {
  const seed = project.seed;
  const problem: AiLabProblem = {
    title: seed.slice(0, 80),
    problemStatement: `Help Michael ship a useful AI system for: ${seed}`,
    users: ["Michael (operator)", "End customer / audience for the system"],
    successLooksLike: [
      "Clear problem → measurable eval fixtures",
      "Chosen approach (RAG / finetune / train) with honest limits",
      "Deploy plan gated by Michael L3 — never auto-deploy",
    ],
    nonGoals: [
      "Train-everything dump / AI factory spam",
      "Invented accuracy or revenue claims",
      "Skipping to Phase 11–15 autonomy / command center",
    ],
  };
  return {
    ...project,
    stage: "research",
    problem,
    updatedAt: new Date().toISOString(),
  };
}

export function buildResearch(project: AiLabProject): AiLabProject {
  if (!project.problem) throw new Error("Run ailab_problem before ailab_research.");
  const research: AiLabResearch = {
    questions: [
      "What exact user job must the system do?",
      "Is retrieval enough, or do we need weights changed?",
      "What data do we legally/ethically have?",
      "What failure modes are unacceptable?",
    ],
    findings: [
      "Fixture research: prefer RAG when knowledge changes often.",
      "Finetune when style/format must stick and data is clean.",
      "Full train is rare — cost/risk high; defer unless justified.",
      "Reuse Phase 2 Research Engine for market/problem evidence when live.",
    ],
    confidence: "low",
    notes: [
      "Fixture-first lab — live corpus/GPU later.",
      "No invented benchmark scores.",
    ],
  };
  return {
    ...project,
    stage: "requirements",
    research,
    updatedAt: new Date().toISOString(),
  };
}

export function buildRequirements(project: AiLabProject): AiLabProject {
  if (!project.research) throw new Error("Run ailab_research before ailab_requirements.");
  const requirements: AiLabRequirements = {
    functional: [
      "Accept a problem brief and produce a lab plan",
      "Select approach: RAG | finetune | train | hybrid",
      "Emit eval fixtures and a deploy checklist",
    ],
    nonFunctional: [
      "Vault writes propose → approve → apply",
      "No auto-deploy",
      "Honest confidence labels",
    ],
    constraints: [
      "Michael L3 before any production deploy",
      "Shared Obsidian AI_LAB/ paths only",
      "Phase 11 model router owns permanent multi-model routing later",
    ],
    acceptanceTests: [
      "Fixture path completes problem→monitor without GPU",
      "deployPlan.readyToDeploy === false && requiresMichaelL3 === true",
      "AI factory dump phrasing remains STRAY",
    ],
  };
  return {
    ...project,
    stage: "model",
    requirements,
    updatedAt: new Date().toISOString(),
  };
}

export function buildModel(project: AiLabProject): AiLabProject {
  if (!project.requirements) throw new Error("Run ailab_requirements before ailab_model.");
  const model: AiLabModelChoice = {
    primary: "fixture-cloud-chat (placeholder)",
    fallbacks: ["local-small-instruct (placeholder)", "rag-only path"],
    whereItRuns: "hybrid",
    rationale: [
      "Lab chooses a starting lane; Phase 11 router will specialize later.",
      "Do not hard-lock Rick to one vendor model.",
    ],
    deferToPhase11Router: true,
  };
  return {
    ...project,
    stage: "data",
    model,
    updatedAt: new Date().toISOString(),
  };
}

export function buildData(project: AiLabProject): AiLabProject {
  if (!project.model) throw new Error("Run ailab_model before ailab_data.");
  const data: AiLabDataPlan = {
    sources: [
      "Fixture corpus stubs under AI_LAB/Datasets",
      "Approved vault notes (propose→apply)",
      "Optional live sources later (never invent)",
    ],
    corpusNotes: [
      "Keep PII out unless Michael explicitly approves",
      "Prefer small high-signal sets over scrape dumps",
    ],
    privacy: [
      "No silent training on private vault without L3",
      "Label synthetic vs real data",
    ],
    vaultPath: `AI_LAB/Datasets/${project.id}.md`,
  };
  return {
    ...project,
    stage: "approach",
    data,
    updatedAt: new Date().toISOString(),
  };
}

function pickApproach(seed: string): AiApproach {
  const s = seed.toLowerCase();
  if (/\b(train|from scratch|pretrain)\b/.test(s)) return "train";
  if (/\b(finetune|fine-tune|style|voice)\b/.test(s)) return "finetune";
  if (/\b(hybrid|rag\s*\+\s*finetune)\b/.test(s)) return "hybrid";
  return "rag";
}

export function buildApproach(project: AiLabProject): AiLabProject {
  if (!project.data) throw new Error("Run ailab_data before ailab_approach.");
  const approach = pickApproach(project.seed);
  const approachPlan: AiLabApproachPlan = {
    approach,
    why:
      approach === "rag"
        ? [
            "Knowledge may change; retrieval is cheaper to update",
            "Lower risk than weight training for first ship",
          ]
        : approach === "finetune"
          ? [
              "Need sticky format/style beyond prompting",
              "Corpus assumed cleaner than full-train case",
            ]
          : approach === "train"
            ? [
                "Only when problem truly needs new weights",
                "High cost — keep fixture plan honest about risk",
              ]
            : [
                "Retrieval for facts + light finetune for format",
                "Still L3 before deploy",
              ],
    pipelineSteps:
      approach === "rag"
        ? ["chunk", "embed", "index", "retrieve", "answer", "cite"]
        : approach === "finetune"
          ? ["curate", "format", "train-fixture", "eval", "gate"]
          : approach === "train"
            ? ["data-scale plan", "train-fixture stub", "eval", "gate"]
            : ["rag index", "light finetune stub", "eval", "gate"],
  };
  return {
    ...project,
    stage: "train_plan",
    approachPlan,
    updatedAt: new Date().toISOString(),
  };
}

export function buildTrainPlan(project: AiLabProject): AiLabProject {
  if (!project.approachPlan) throw new Error("Run ailab_approach before ailab_train_plan.");
  const trainPlan: AiLabTrainPlan = {
    steps: project.approachPlan.pipelineSteps.map(
      (s, i) => `${i + 1}. ${s} (fixture)`,
    ),
    compute: "fixture-only — no GPU job launched",
    fixtureMode: true,
    artifacts: [
      `plan:${project.id}`,
      `index-or-checkpoint-stub:${project.id}`,
    ],
    vaultPath: `AI_LAB/Training/${project.id}.md`,
  };
  return {
    ...project,
    stage: "evaluate",
    trainPlan,
    updatedAt: new Date().toISOString(),
  };
}

export function buildEvaluate(project: AiLabProject): AiLabProject {
  if (!project.trainPlan) throw new Error("Run ailab_train_plan before ailab_evaluate.");
  const evaluation: AiLabEvaluation = {
    metrics: [
      "task_success_fixture (pass/fail)",
      "citation_present (RAG)",
      "refusal_on_disallowed",
      "latency_budget_fixture",
    ],
    fixtures: [
      "golden_prompts.json (stub)",
      "adversarial_prompts.json (stub)",
    ],
    passBar: [
      "All golden fixtures pass in stub harness",
      "No invented accuracy percentages in status text",
      "Failures logged with next fix step",
    ],
    resultsSummary:
      "Fixture eval harness planned — live numbers only after real runs (not invented).",
    vaultPath: `AI_LAB/Evaluations/${project.id}.md`,
  };
  return {
    ...project,
    stage: "deploy_plan",
    evaluation,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDeployPlan(project: AiLabProject): AiLabProject {
  if (!project.evaluation) throw new Error("Run ailab_evaluate before ailab_deploy_plan.");
  const deployPlan: AiLabDeployPlan = {
    steps: [
      "Confirm eval fixtures green",
      "Michael L3 approval",
      "Deploy to staging/target",
      "Smoke check + monitor hooks",
    ],
    requiresMichaelL3: true,
    readyToDeploy: false,
    rollback: [
      "Revert to previous artifact",
      "Disable endpoint / feature flag",
      "Write postmortem note in AI_LAB/Deployments",
    ],
    vaultPath: `AI_LAB/Deployments/${project.id}.md`,
  };
  return {
    ...project,
    stage: "monitor",
    deployPlan,
    updatedAt: new Date().toISOString(),
  };
}

export function buildMonitor(project: AiLabProject): AiLabProject {
  if (!project.deployPlan) throw new Error("Run ailab_deploy_plan before ailab_monitor.");
  const monitor: AiLabMonitorPlan = {
    signals: [
      "error_rate",
      "eval_regression",
      "user_thumbs",
      "cost_per_task",
    ],
    driftChecks: [
      "Input distribution shift",
      "Retrieval miss spike (RAG)",
      "Policy/refusal drift",
    ],
    reviewCadence: "Weekly lab review until stable; escalate regressions to Michael",
  };
  return {
    ...project,
    stage: "monitor",
    monitor,
    updatedAt: new Date().toISOString(),
  };
}

export function projectToVaultNote(project: AiLabProject): string {
  return [
    `# AI Lab — ${project.id}`,
    "",
    `Seed: ${project.seed}`,
    `Stage: ${project.stage}`,
    `Domain: ${project.domain ?? "n/a"}`,
    "",
    "## Problem",
    project.problem
      ? [
          project.problem.problemStatement,
          ...project.problem.nonGoals.map((n) => `- Non-goal: ${n}`),
        ].join("\n")
      : "(pending)",
    "",
    "## Approach",
    project.approachPlan
      ? `${project.approachPlan.approach}: ${project.approachPlan.why.join("; ")}`
      : "(pending)",
    "",
    "## Deploy gate",
    project.deployPlan
      ? `requiresMichaelL3=${project.deployPlan.requiresMichaelL3}; readyToDeploy=${project.deployPlan.readyToDeploy}`
      : "(pending)",
    "",
    "_Fixture lab note — propose→approve→apply. No invented metrics._",
    "",
  ].join("\n");
}
