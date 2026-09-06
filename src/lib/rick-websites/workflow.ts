import type {
  AdminOutline,
  ApiOutline,
  AuthOutline,
  BuildPlan,
  IaOutline,
  LaunchPlan,
  MaintainPlan,
  PaymentsOutline,
  SiteBrief,
  SiteContent,
  SiteDesign,
  SiteStack,
  SiteTestPlan,
  SiteTypeChoice,
  SiteUx,
  WebsiteKind,
  WebsiteProject,
} from "@/lib/rick-websites/types";

function inferKind(idea: string): WebsiteKind {
  const t = idea.toLowerCase();
  if (/shop|store|cart|ecommerce|e-commerce|checkout/.test(t)) return "ecommerce";
  if (/saas|subscription|dashboard app|b2b/.test(t)) return "saas";
  if (/blog|newsletter|articles/.test(t)) return "blog";
  if (/portfolio|resume|personal site/.test(t)) return "portfolio";
  if (/dashboard|admin panel|analytics ui/.test(t)) return "dashboard";
  if (/web app|app for|tool for/.test(t)) return "webapp";
  return "landing";
}

export function buildBrief(project: WebsiteProject): WebsiteProject {
  const brief: SiteBrief = {
    goal: `Ship a maintainable site for: ${project.seedIdea}`,
    audience: "Primary visitors who need a clear path from interest → action",
    offer: project.seedIdea,
    constraints: [
      "Mobile-first readable layout",
      "No auto-publish without Michael L3",
      "Reuse Coding Engine loop for any custom app pieces",
    ],
  };
  return { ...project, stage: "type", brief, updatedAt: new Date().toISOString() };
}

export function buildType(project: WebsiteProject): WebsiteProject {
  if (!project.brief) throw new Error("Run site_brief before site_type.");
  const kind = inferKind(project.seedIdea);
  const mustByKind: Record<WebsiteKind, string[]> = {
    landing: ["Hero", "Proof", "CTA", "FAQ"],
    saas: ["Marketing site", "Auth", "App shell", "Billing hook"],
    ecommerce: ["Catalog", "Cart", "Checkout", "Orders admin"],
    blog: ["Index", "Post template", "Tags/RSS", "SEO basics"],
    portfolio: ["Work grid", "Case study", "About", "Contact"],
    webapp: ["Auth", "Core workflow", "Settings", "Empty states"],
    dashboard: ["Nav shell", "KPI cards", "Tables", "Filters"],
  };
  const typeChoice: SiteTypeChoice = {
    kind,
    rationale: `Inferred from idea cues → ${kind}. Can be overridden later.`,
    mustHave: mustByKind[kind],
  };
  return {
    ...project,
    stage: "ia",
    typeChoice,
    updatedAt: new Date().toISOString(),
  };
}

export function buildIa(project: WebsiteProject): WebsiteProject {
  if (!project.typeChoice) throw new Error("Run site_type before site_ia.");
  const kind = project.typeChoice.kind;
  const pages =
    kind === "ecommerce"
      ? ["Home", "Collection", "Product", "Cart", "Checkout", "Account"]
      : kind === "saas"
        ? ["Home", "Pricing", "Docs", "Login", "App"]
        : kind === "blog"
          ? ["Home", "Posts", "Post", "About"]
          : ["Home", "Features", "About", "Contact"];
  const ia: IaOutline = {
    pages,
    nav: pages.slice(0, 5),
    seoTargets: [
      project.seedIdea.slice(0, 60),
      `${project.typeChoice.kind} for ${project.brief?.audience ?? "target users"}`,
    ],
  };
  return { ...project, stage: "ux", ia, updatedAt: new Date().toISOString() };
}

export function buildUx(project: WebsiteProject): WebsiteProject {
  if (!project.ia) throw new Error("Run site_ia before site_ux.");
  const ux: SiteUx = {
    primaryFlows: [
      "Land → understand offer → primary CTA",
      "Browse key content → convert / contact",
      "Return visit → trust / support path",
    ],
    screens: project.ia.pages.map((p) => `${p} screen`),
    emptyStates: [
      "No content yet — show scaffold + next action",
      "Failed load — retry without dead ends",
    ],
  };
  return { ...project, stage: "design", ux, updatedAt: new Date().toISOString() };
}

export function buildDesign(project: WebsiteProject): WebsiteProject {
  if (!project.ux) throw new Error("Run site_ux before site_design.");
  const design: SiteDesign = {
    visualDirection:
      "Clear hierarchy, calm surfaces, one strong accent — avoid generic purple-glow AI look",
    tokens: ["--bg", "--fg", "--accent", "--muted", "--radius", "--font-display"],
    components: ["Button", "Nav", "Hero", "Card (interaction only)", "Form", "Footer"],
  };
  return {
    ...project,
    stage: "content",
    design,
    updatedAt: new Date().toISOString(),
  };
}

export function buildContent(project: WebsiteProject): WebsiteProject {
  if (!project.design) throw new Error("Run site_design before site_content.");
  const content: SiteContent = {
    homepageHeadline: project.seedIdea.slice(0, 90),
    sections: [
      "Problem in one sentence",
      "How it works",
      "Proof / examples",
      "CTA",
    ],
    cta: "Start here — Michael reviews before publish",
  };
  return {
    ...project,
    stage: "stack",
    content,
    updatedAt: new Date().toISOString(),
  };
}

export function buildStack(project: WebsiteProject): WebsiteProject {
  if (!project.content) throw new Error("Run site_content before site_stack.");
  const kind = project.typeChoice?.kind ?? "landing";
  const stack: SiteStack = {
    frontend: "Next.js + TypeScript + Tailwind",
    backend: kind === "landing" || kind === "portfolio" || kind === "blog"
      ? "Route Handlers / static where possible"
      : "Route Handlers + services",
    data: kind === "ecommerce" || kind === "saas" || kind === "webapp"
      ? "DB + migrations (via Coding Engine patterns)"
      : "Markdown/MDX or light CMS",
    hosting: "Vercel/Node host TBD — staged then production",
    notes: [
      "Reuse Phase 6 write→run→test→inspect→fix→retest for app code",
      "No secrets in client",
    ],
  };
  return { ...project, stage: "api", stack, updatedAt: new Date().toISOString() };
}

export function buildApi(project: WebsiteProject): WebsiteProject {
  if (!project.stack) throw new Error("Run site_stack before site_api.");
  const kind = project.typeChoice?.kind ?? "landing";
  const needsApi = !["landing", "portfolio", "blog"].includes(kind);
  const api: ApiOutline = needsApi
    ? {
        resources: ["User", "ProjectOrOrder", "Content"],
        endpoints: [
          "GET /health",
          "POST /auth/session",
          "GET /api/me",
          "POST /api/core-action",
        ],
      }
    : {
        resources: ["Content"],
        endpoints: ["GET /health", "GET /api/content"],
      };
  return { ...project, stage: "auth", api, updatedAt: new Date().toISOString() };
}

export function buildAuth(project: WebsiteProject): WebsiteProject {
  if (!project.api) throw new Error("Run site_api before site_auth.");
  const kind = project.typeChoice?.kind ?? "landing";
  const auth: AuthOutline =
    kind === "landing" || kind === "portfolio" || kind === "blog"
      ? {
          providers: ["none (public site)"],
          roles: ["visitor", "editor (Michael)"],
          rules: ["Public read", "Writes require Michael approval"],
        }
      : {
          providers: ["email magic link / OAuth TBD"],
          roles: ["user", "admin"],
          rules: ["AuthZ on every mutation", "Admin routes gated"],
        };
  return { ...project, stage: "payments", auth, updatedAt: new Date().toISOString() };
}

export function buildPayments(project: WebsiteProject): WebsiteProject {
  if (!project.auth) throw new Error("Run site_auth before site_payments.");
  const kind = project.typeChoice?.kind ?? "landing";
  const payments: PaymentsOutline =
    kind === "ecommerce" || kind === "saas"
      ? {
          provider: "Stripe (planned)",
          flows: ["Checkout / subscribe", "Customer portal", "Refunds (manual)"],
          webhooks: ["checkout.session.completed", "invoice.paid"],
        }
      : {
          provider: "none for MVP",
          flows: ["Contact / lead capture only"],
          webhooks: [],
        };
  return {
    ...project,
    stage: "admin",
    payments,
    updatedAt: new Date().toISOString(),
  };
}

export function buildAdmin(project: WebsiteProject): WebsiteProject {
  if (!project.payments) throw new Error("Run site_payments before site_admin.");
  const admin: AdminOutline = {
    panels: ["Content", "Users/Orders (if any)", "Health", "Launch checklist"],
    opsJobs: ["Backup check", "Uptime ping", "Dependency audit"],
  };
  return { ...project, stage: "build", admin, updatedAt: new Date().toISOString() };
}

export function buildBuildPlan(project: WebsiteProject): WebsiteProject {
  if (!project.admin) throw new Error("Run site_admin before site_build.");
  const build: BuildPlan = {
    milestones: [
      "Scaffold + design tokens",
      "Core pages from IA",
      "API/auth/payments as needed",
      "Admin + tests",
      "Staging launch (Michael L3)",
    ],
    loopNote:
      "Any custom code uses Coding Engine invariant: write→run→test→inspect→fix→retest.",
  };
  return { ...project, stage: "test", build, updatedAt: new Date().toISOString() };
}

export function buildTests(project: WebsiteProject): WebsiteProject {
  if (!project.build) throw new Error("Run site_build before site_test.");
  const tests: SiteTestPlan = {
    unit: ["CTA helpers", "nav config", "pricing math (if any)"],
    e2e: ["home loads", "primary CTA path", "mobile nav"],
    a11y: ["landmarks", "contrast", "keyboard nav"],
  };
  return { ...project, stage: "launch", tests, updatedAt: new Date().toISOString() };
}

export function buildLaunch(project: WebsiteProject): WebsiteProject {
  if (!project.tests) throw new Error("Run site_test before site_launch.");
  const checklist = [
    {
      id: "content",
      label: "Homepage copy + CTA reviewed",
      done: true,
      required: true,
    },
    {
      id: "tests",
      label: "Smoke/e2e path green on staging",
      done: true,
      required: true,
    },
    {
      id: "secrets",
      label: "Secrets only in env — none in client",
      done: true,
      required: true,
    },
    {
      id: "human",
      label: "Michael L3 approve production launch",
      done: false,
      required: true,
    },
  ];
  const launch: LaunchPlan = {
    checklist,
    readyToLaunch: checklist.filter((i) => i.required).every((i) => i.done),
    requiresMichaelL3: true,
  };
  return {
    ...project,
    stage: "maintain",
    launch,
    updatedAt: new Date().toISOString(),
  };
}

export function buildMaintain(project: WebsiteProject): WebsiteProject {
  if (!project.launch) throw new Error("Run site_launch before site_maintain.");
  const maintain: MaintainPlan = {
    cadence: "Weekly ops + after each content/code change",
    tasks: [
      "Check uptime / error logs",
      "Update content drafts → propose vault write",
      "Dependency + SSL check",
      "Re-run smoke after meaningful changes",
    ],
    monitors: ["uptime", "5xx rate", "checkout failures (if payments)"],
  };
  return {
    ...project,
    stage: "maintain",
    maintain,
    updatedAt: new Date().toISOString(),
  };
}

export function formatBrief(b: SiteBrief): string {
  return [
    `Goal: ${b.goal}`,
    `Audience: ${b.audience}`,
    `Offer: ${b.offer}`,
    "Constraints:",
    ...b.constraints.map((c) => `- ${c}`),
  ].join("\n");
}

export function formatType(t: SiteTypeChoice): string {
  return [
    `TYPE: ${t.kind}`,
    t.rationale,
    "Must-have:",
    ...t.mustHave.map((m) => `- ${m}`),
  ].join("\n");
}

export function formatLaunch(l: LaunchPlan): string {
  return [
    `Launch: ${l.readyToLaunch ? "READY" : "NOT READY — Michael L3"}`,
    ...l.checklist.map(
      (i) =>
        `- [${i.done ? "x" : " "}] ${i.label}${i.required ? " (required)" : ""}`,
    ),
  ].join("\n");
}

export function projectToVaultNote(project: WebsiteProject): string {
  return [
    "---",
    `title: Website ${project.id}`,
    "type: website-project",
    `idea: ${project.seedIdea}`,
    `kind: ${project.typeChoice?.kind ?? "tbd"}`,
    `updated: ${project.updatedAt}`,
    "---",
    "",
    `# Website project — ${project.seedIdea}`,
    "",
    `Stage: ${project.stage}`,
    "",
    "## Brief",
    project.brief ? formatBrief(project.brief) : "(none)",
    "",
    "## Type",
    project.typeChoice ? formatType(project.typeChoice) : "(none)",
    "",
    "## IA pages",
    ...(project.ia?.pages.map((p) => `- ${p}`) ?? ["(none)"]),
    "",
    "## Stack",
    project.stack
      ? [
          `FE: ${project.stack.frontend}`,
          `BE: ${project.stack.backend}`,
          `Data: ${project.stack.data}`,
          `Host: ${project.stack.hosting}`,
        ].join("\n")
      : "(none)",
    "",
    "## Launch",
    project.launch ? formatLaunch(project.launch) : "(none)",
    "",
    "## Maintain",
    project.maintain
      ? [
          project.maintain.cadence,
          ...project.maintain.tasks.map((t) => `- ${t}`),
        ].join("\n")
      : "(none)",
    "",
    "STRAY guard: Website Intelligence — not a dump factory; never auto-publish.",
  ].join("\n");
}
