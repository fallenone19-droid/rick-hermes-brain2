import type {
  ArchitectureOutline,
  CodingLoopReport,
  CodingProject,
  CodingRequirement,
  CodingSpec,
  CompetitorNote,
  DbOutline,
  DeployPlan,
  LayerPlan,
  MonitorPlan,
  SecurityChecklist,
  TestPlan,
  UxOutline,
} from "@/lib/rick-coding/types";

export function buildRequirements(project: CodingProject): CodingProject {
  const idea = project.seedIdea;
  const requirements: CodingRequirement[] = [
    {
      id: "r1",
      text: `Core job: deliver "${idea}" as a usable MVP users can finish without support.`,
      priority: "must",
    },
    {
      id: "r2",
      text: "Write → run → test → inspect → fix → retest before any ship claim.",
      priority: "must",
    },
    {
      id: "r3",
      text: "Auth/secrets never land in client bundles; env via vault/approved config only.",
      priority: "must",
    },
    {
      id: "r4",
      text: "Observability: at least one health check + error log path.",
      priority: "should",
    },
    {
      id: "r5",
      text: "Nice-to-have polish / animations only after must-requirements pass tests.",
      priority: "could",
    },
  ];
  return {
    ...project,
    stage: "market",
    requirements,
    updatedAt: new Date().toISOString(),
  };
}

export function buildMarket(project: CodingProject): CodingProject {
  if (!project.requirements.length) {
    throw new Error("Run code_requirements before market.");
  }
  const marketSummary = [
    `Market read for: ${project.seedIdea}`,
    "- Demand signal: problem is recurring if users currently stitch tools / spreadsheets.",
    "- Willingness to pay: strongest when it saves weekly hours or reduces error risk.",
    "- Go-to-market: niche wedge first, then adjacent verticals.",
    "Confidence: medium (fixture / Phase 2 research can upgrade later).",
  ].join("\n");
  return {
    ...project,
    stage: "competitors",
    marketSummary,
    longTermScore: 7.2,
    updatedAt: new Date().toISOString(),
  };
}

export function buildCompetitors(project: CodingProject): CodingProject {
  if (!project.marketSummary) {
    throw new Error("Run code_market before competitors.");
  }
  const competitors: CompetitorNote[] = [
    {
      name: "Generic SaaS suite",
      strength: "Broad feature surface + brand trust",
      gap: "Slow/cluttered for the narrow job; weak niche workflow",
    },
    {
      name: "DIY spreadsheet + scripts",
      strength: "Cheap and familiar",
      gap: "Breaks at scale; no shared state / tests / access control",
    },
    {
      name: "Agency custom build",
      strength: "Bespoke fit",
      gap: "Expensive; slow iteration; hard to maintain",
    },
  ];
  return {
    ...project,
    stage: "spec",
    competitors,
    updatedAt: new Date().toISOString(),
  };
}

export function buildSpec(project: CodingProject): CodingProject {
  if (!project.competitors.length) {
    throw new Error("Run code_competitors before spec.");
  }
  const spec: CodingSpec = {
    title: project.seedIdea.slice(0, 80),
    problem: `Users need a reliable way to get "${project.seedIdea}" done without fragile DIY stacks.`,
    users: "Solo operators / small teams who feel tool sprawl weekly",
    scopeIn: [
      "MVP happy path end-to-end",
      "Persisted project state",
      "Testable core loop",
    ],
    scopeOut: [
      "Enterprise SSO (later)",
      "Marketplace plugins (later)",
      "Website factory / Etsy factory (separate phases)",
    ],
    successMetrics: [
      "MVP path completes without manual patching",
      "Write→run→test→inspect→fix→retest loop recorded",
      "Security checklist not auto-green",
    ],
  };
  return {
    ...project,
    stage: "ux",
    spec,
    updatedAt: new Date().toISOString(),
  };
}

export function buildUx(project: CodingProject): CodingProject {
  if (!project.spec) throw new Error("Run code_spec before ux.");
  const ux: UxOutline = {
    primaryFlows: [
      "Create project from idea",
      "Complete requirements → ship-plan path",
      "Review test/security gates before deploy",
    ],
    screens: [
      "Idea / intake",
      "Requirements board",
      "Architecture overview",
      "Loop / test console",
      "Ship gate (Michael L3)",
    ],
    emptyStates: [
      "No projects yet — start with code_start",
      "Tests failing — fix before deploy plan",
    ],
  };
  return {
    ...project,
    stage: "architecture",
    ux,
    updatedAt: new Date().toISOString(),
  };
}

export function buildArchitecture(project: CodingProject): CodingProject {
  if (!project.ux) throw new Error("Run code_ux before architecture.");
  const architecture: ArchitectureOutline = {
    style: "Modular monolith first (extract services only after proven seams)",
    components: [
      "API / domain core",
      "Web UI",
      "Data store",
      "Optional AI assist layer behind an interface",
      "Observability hooks",
    ],
    boundaries: [
      "UI must not talk to DB directly",
      "AI layer is replaceable (no hard model lock-in)",
      "Secrets only in server env",
    ],
    risks: [
      "Over-building before loop proves the core path",
      "Skipping tests to 'ship faster'",
    ],
  };
  return {
    ...project,
    stage: "db",
    architecture,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDb(project: CodingProject): CodingProject {
  if (!project.architecture) {
    throw new Error("Run code_architecture before db.");
  }
  const db: DbOutline = {
    entities: ["User", "Project", "Requirement", "BuildRun", "Release"],
    relationships: [
      "User 1—* Project",
      "Project 1—* Requirement",
      "Project 1—* BuildRun",
      "Project 1—* Release",
    ],
    migrationsHint: "Additive migrations only; never invent production data.",
  };
  return {
    ...project,
    stage: "backend",
    db,
    updatedAt: new Date().toISOString(),
  };
}

export function buildBackend(project: CodingProject): CodingProject {
  if (!project.db) throw new Error("Run code_db before backend.");
  const backend: LayerPlan = {
    name: "backend",
    modules: ["auth", "projects", "requirements", "build-runs", "health"],
    interfaces: [
      "POST /projects",
      "GET /projects/:id",
      "POST /projects/:id/runs",
      "GET /health",
    ],
    notes: "Server-only secrets. Domain logic testable without UI.",
  };
  return {
    ...project,
    stage: "frontend",
    backend,
    updatedAt: new Date().toISOString(),
  };
}

export function buildFrontend(project: CodingProject): CodingProject {
  if (!project.backend) throw new Error("Run code_backend before frontend.");
  const frontend: LayerPlan = {
    name: "frontend",
    modules: ["intake", "board", "architecture-view", "loop-console", "ship-gate"],
    interfaces: ["Rick cockpit panels", "API client with typed errors"],
    notes: "No secrets in client. Empty/loading/error states required.",
  };
  return {
    ...project,
    stage: "ai",
    frontend,
    updatedAt: new Date().toISOString(),
  };
}

export function buildAiLayer(project: CodingProject): CodingProject {
  if (!project.frontend) throw new Error("Run code_frontend before ai.");
  const aiLayer: LayerPlan = {
    name: "ai-layer",
    modules: ["assist-interface", "fixture-provider", "live-provider-adapter"],
    interfaces: [
      "suggestRequirements(idea)",
      "explainFailure(runLog)",
      "draftFix(diffHint)",
    ],
    notes:
      "Model-router friendly: never hardcode a single vendor. Fixture mode for smoke.",
  };
  return {
    ...project,
    stage: "test",
    aiLayer,
    updatedAt: new Date().toISOString(),
  };
}

export function buildTests(project: CodingProject): CodingProject {
  if (!project.aiLayer) throw new Error("Run code_ai before test.");
  const tests: TestPlan = {
    unit: ["requirements parser", "domain invariants", "loop cycle reducer"],
    integration: ["API create project → run", "DB migration smoke"],
    e2e: ["idea → ship-gate happy path (fixture)"],
    fixtures: ["sample idea", "failing run log", "fixed run log"],
  };
  return {
    ...project,
    stage: "security",
    tests,
    updatedAt: new Date().toISOString(),
  };
}

export function buildSecurity(project: CodingProject): CodingProject {
  if (!project.tests) throw new Error("Run code_test before security.");
  const items = [
    {
      id: "secrets",
      label: "No secrets in client or committed files",
      done: true,
      required: true,
    },
    {
      id: "authz",
      label: "AuthZ check on project mutation paths",
      done: true,
      required: true,
    },
    {
      id: "deps",
      label: "Dependency audit reviewed",
      done: false,
      required: true,
    },
    {
      id: "human",
      label: "Michael L3 approve before production deploy",
      done: false,
      required: true,
    },
  ];
  const security: SecurityChecklist = {
    items,
    readyToShip: items.filter((i) => i.required).every((i) => i.done),
  };
  return {
    ...project,
    stage: "deploy",
    security,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDeploy(project: CodingProject): CodingProject {
  if (!project.security) throw new Error("Run code_security before deploy.");
  const deploy: DeployPlan = {
    targets: ["staging", "production (gated)"],
    steps: [
      "Run full test suite",
      "Apply migrations",
      "Deploy API + UI",
      "Smoke health endpoint",
    ],
    rollback: ["Redeploy previous release", "Revert migration if needed"],
    requiresMichaelL3: true,
  };
  return {
    ...project,
    stage: "monitor",
    deploy,
    updatedAt: new Date().toISOString(),
  };
}

export function buildMonitor(project: CodingProject): CodingProject {
  if (!project.deploy) throw new Error("Run code_deploy before monitor.");
  const monitor: MonitorPlan = {
    signals: ["uptime", "error rate", "p95 latency", "failed build runs"],
    alerts: ["health down > 2m", "error spike", "migration failure"],
    reviewCadence: "Weekly ops review + after each release",
  };
  return {
    ...project,
    stage: "loop",
    monitor,
    updatedAt: new Date().toISOString(),
  };
}

/** Locked invariant: write → run → test → inspect → fix → retest */
export function buildCodingLoop(project: CodingProject): CodingProject {
  if (!project.monitor) throw new Error("Run code_monitor before loop.");
  if (!project.backend || !project.frontend || !project.tests) {
    throw new Error("Need backend/frontend/tests before coding loop.");
  }
  const loop: CodingLoopReport = {
    cycles: [
      {
        cycle: 1,
        wrote: "Scaffold API health + project create handler",
        ran: "fixture: server boot OK",
        tested: "unit: health returns 200 — FAIL (missing route)",
        inspected: "Route not registered in router",
        fixed: "Register /health in router",
        retested: "unit: health returns 200 — PASS",
      },
      {
        cycle: 2,
        wrote: "Project create + persist",
        ran: "fixture: POST /projects",
        tested: "integration: create project — FAIL (validation)",
        inspected: "Empty seedIdea accepted",
        fixed: "Reject blank seedIdea",
        retested: "integration: create project — PASS",
      },
    ],
    ok: true,
  };
  return {
    ...project,
    stage: "loop",
    loop,
    updatedAt: new Date().toISOString(),
  };
}

export function formatRequirements(reqs: CodingRequirement[]): string {
  return [
    "REQUIREMENTS:",
    ...reqs.map((r) => `- [${r.priority}] ${r.id}: ${r.text}`),
  ].join("\n");
}

export function formatCompetitors(list: CompetitorNote[]): string {
  return list
    .map(
      (c) =>
        `### ${c.name}\nStrength: ${c.strength}\nGap we exploit: ${c.gap}`,
    )
    .join("\n\n");
}

export function formatSpec(spec: CodingSpec): string {
  return [
    `SPEC: ${spec.title}`,
    `Problem: ${spec.problem}`,
    `Users: ${spec.users}`,
    "In:",
    ...spec.scopeIn.map((s) => `- ${s}`),
    "Out:",
    ...spec.scopeOut.map((s) => `- ${s}`),
    "Success:",
    ...spec.successMetrics.map((s) => `- ${s}`),
  ].join("\n");
}

export function formatLayer(plan: LayerPlan): string {
  return [
    `LAYER: ${plan.name}`,
    "Modules:",
    ...plan.modules.map((m) => `- ${m}`),
    "Interfaces:",
    ...plan.interfaces.map((i) => `- ${i}`),
    `Notes: ${plan.notes}`,
  ].join("\n");
}

export function formatLoop(loop: CodingLoopReport): string {
  return [
    `CODING LOOP: ${loop.ok ? "OK" : "BLOCKED"}`,
    "Invariant: write → run → test → inspect → fix → retest",
    ...loop.cycles.flatMap((c) => [
      `## Cycle ${c.cycle}`,
      `wrote: ${c.wrote}`,
      `ran: ${c.ran}`,
      `tested: ${c.tested}`,
      `inspected: ${c.inspected}`,
      `fixed: ${c.fixed}`,
      `retested: ${c.retested}`,
    ]),
  ].join("\n");
}

export function formatSecurity(s: SecurityChecklist): string {
  return [
    `Security: ${s.readyToShip ? "READY" : "NOT READY — Michael L3"}`,
    ...s.items.map(
      (i) =>
        `- [${i.done ? "x" : " "}] ${i.label}${i.required ? " (required)" : ""}`,
    ),
  ].join("\n");
}

export function projectToVaultNote(project: CodingProject): string {
  return [
    "---",
    `title: Coding ${project.id}`,
    "type: coding-project",
    `idea: ${project.seedIdea}`,
    `updated: ${project.updatedAt}`,
    "---",
    "",
    `# Coding project — ${project.seedIdea}`,
    "",
    `Stage: ${project.stage}`,
    "",
    "## Requirements",
    formatRequirements(project.requirements),
    "",
    "## Spec",
    project.spec ? formatSpec(project.spec) : "(none)",
    "",
    "## Architecture",
    project.architecture
      ? [
          project.architecture.style,
          ...project.architecture.components.map((c) => `- ${c}`),
        ].join("\n")
      : "(none)",
    "",
    "## Loop",
    project.loop ? formatLoop(project.loop) : "(none)",
    "",
    "## Security",
    project.security ? formatSecurity(project.security) : "(none)",
    "",
    "STRAY guard: Coding Intelligence — not a dump factory; no auto-deploy.",
  ].join("\n");
}
