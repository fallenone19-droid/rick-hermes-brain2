import type {
  EtsyCreatePlan,
  EtsyDesign,
  EtsyEvaluation,
  EtsyImprovePlan,
  EtsyListing,
  EtsyMarketing,
  EtsyMockups,
  EtsyMonitorPlan,
  EtsyProject,
  EtsyPublishPlan,
  EtsyResearch,
  EtsySeo,
} from "@/lib/rick-etsy/types";

export function buildResearch(project: EtsyProject): EtsyProject {
  const research: EtsyResearch = {
    niche: project.seedIdea.slice(0, 80),
    demandSignals: [
      "Repeat gift / seasonal search interest (fixture)",
      "Adjacent preschool / parent craft demand (fixture)",
      "Printable / digital add-on potential (fixture)",
    ],
    competitionNotes: [
      "Many low-effort listings — differentiation required",
      "Top sellers lean on photo quality + keyword fit",
    ],
    sources: [
      "fixture:etsy-niche-signals",
      "fixture:search-trends-stub",
      "Research Engine long-term score hook",
    ],
    confidence: "low",
  };
  return {
    ...project,
    stage: "evaluate",
    research,
    updatedAt: new Date().toISOString(),
  };
}

export function buildEvaluate(project: EtsyProject): EtsyProject {
  if (!project.research) throw new Error("Run etsy_research before etsy_evaluate.");
  const evaluation: EtsyEvaluation = {
    longTermScore: 6.5,
    demand: "Medium-High (fixture)",
    competition: "High (fixture)",
    productionCost: "Low-Medium (fixture)",
    repeatability: "High if series/skus planned",
    recommendation:
      "Proceed only with a clear differentiator + Michael L3 before publish. Do not invent revenue.",
    goNoGo: "caution",
  };
  return {
    ...project,
    stage: "design",
    evaluation,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDesign(project: EtsyProject): EtsyProject {
  if (!project.evaluation) throw new Error("Run etsy_evaluate before etsy_design.");
  const design: EtsyDesign = {
    productName: `${project.seedIdea.slice(0, 40).trim()} — Series 01`,
    concept: `A focused Etsy SKU for: ${project.seedIdea}`,
    differentiators: [
      "One clear use-case (not a generic dump)",
      "Photo-first mockups before listing copy",
      "Series potential for repeat buyers",
    ],
    materials: ["Digital printable base (fixture)", "Optional physical print partner"],
    variants: ["Main SKU", "Gift bundle", "Seasonal variant"],
  };
  return {
    ...project,
    stage: "create",
    design,
    updatedAt: new Date().toISOString(),
  };
}

export function buildCreate(project: EtsyProject): EtsyProject {
  if (!project.design) throw new Error("Run etsy_design before etsy_create.");
  const createPlan: EtsyCreatePlan = {
    productionSteps: [
      "Finalize art/print files at listing resolution",
      "Export PNG/PDF deliverables with bleed",
      "Package download ZIP + usage note",
      "Quality pass on text legibility",
    ],
    toolsNeeded: ["Design tool", "Export checklist", "Vault note for SKU"],
    qualityChecks: [
      "No placeholder lorem",
      "Readable at mobile thumbnail size",
      "License/usage note included",
    ],
  };
  return {
    ...project,
    stage: "mockups",
    createPlan,
    updatedAt: new Date().toISOString(),
  };
}

export function buildMockups(project: EtsyProject): EtsyProject {
  if (!project.createPlan) throw new Error("Run etsy_create before etsy_mockups.");
  const mockups: EtsyMockups = {
    shots: [
      "Hero product on clean surface",
      "Close-up detail",
      "In-use / lifestyle",
      "Scale reference",
      "Digital download screen (if digital)",
    ],
    lifestyleScenes: [
      "Parent desk / craft table",
      "Gift-wrap context",
    ],
    notes: [
      "Fixture mockup plan only — no auto-upload to Etsy",
      "Prefer real photos over AI stock when shipping",
    ],
  };
  return {
    ...project,
    stage: "listing",
    mockups,
    updatedAt: new Date().toISOString(),
  };
}

export function buildListing(project: EtsyProject): EtsyProject {
  if (!project.mockups) throw new Error("Run etsy_mockups before etsy_listing.");
  const name = project.design?.productName ?? project.seedIdea;
  const listing: EtsyListing = {
    title: name.slice(0, 140),
    descriptionOutline: [
      "What it is (one sentence)",
      "Who it's for",
      "What's included",
      "How to use / print",
      "What it's not (scope guard)",
    ],
    tags: [
      "printable",
      "gift",
      "kids",
      "preschool",
      "digital download",
      "wall art",
      "classroom",
      "parent",
      "series",
      "instant download",
      "decor",
      "craft",
      "homeschool",
    ].slice(0, 13),
    priceBand: "Fixture band — set after cost + comps (no invented revenue)",
    shippingNotes: "Digital: instant download. Physical: standard shipping TBD.",
  };
  return {
    ...project,
    stage: "seo",
    listing,
    updatedAt: new Date().toISOString(),
  };
}

export function buildSeo(project: EtsyProject): EtsyProject {
  if (!project.listing) throw new Error("Run etsy_listing before etsy_seo.");
  const seo: EtsySeo = {
    primaryKeywords: [
      project.seedIdea.split(/\s+/).slice(0, 3).join(" ") || "etsy product",
      "printable gift",
    ],
    secondaryKeywords: ["digital download", "kids room", "preschool craft"],
    titleHints: [
      "Lead with use-case + audience",
      "Avoid keyword stuffing",
    ],
    attributeHints: ["Who made it", "Material", "Occasion"],
  };
  return {
    ...project,
    stage: "marketing",
    seo,
    updatedAt: new Date().toISOString(),
  };
}

export function buildMarketing(project: EtsyProject): EtsyProject {
  if (!project.seo) throw new Error("Run etsy_seo before etsy_marketing.");
  const marketing: EtsyMarketing = {
    channels: [
      "Etsy search",
      "Pinterest pin",
      "Short vertical clip",
      "Owned email list (fixture signup until gate)",
    ],
    angles: [
      "Problem → product in one glance",
      "Series tease (SKU 02 coming)",
      "Gift-ready framing",
    ],
    firstWeekPlan: [
      "Publish only after Michael L3",
      "Pin 3 mockups",
      "Watch impressions → favorites (no fake metrics)",
    ],
  };
  return {
    ...project,
    stage: "publish",
    marketing,
    updatedAt: new Date().toISOString(),
  };
}

export function buildPublish(project: EtsyProject): EtsyProject {
  if (!project.marketing) throw new Error("Run etsy_marketing before etsy_publish.");
  const publish: EtsyPublishPlan = {
    checklist: [
      { id: "photos", label: "Mockups/photos ready", done: false, required: true },
      { id: "copy", label: "Title + description reviewed", done: false, required: true },
      { id: "price", label: "Price set from cost + comps", done: false, required: true },
      { id: "policy", label: "Shop policies / digital license OK", done: false, required: true },
      { id: "l3", label: "Michael L3 approval", done: false, required: true },
    ],
    readyToPublish: false,
    requiresMichaelL3: true,
  };
  return {
    ...project,
    stage: "monitor",
    publish,
    updatedAt: new Date().toISOString(),
  };
}

export function buildMonitor(project: EtsyProject): EtsyProject {
  if (!project.publish) throw new Error("Run etsy_publish before etsy_monitor.");
  const monitor: EtsyMonitorPlan = {
    metrics: [
      "Impressions (from Etsy stats — cite when live)",
      "Views / favorites",
      "Orders (real only)",
      "Refund/message themes",
    ],
    cadence: "Weekly for first month, then biweekly",
    alertRules: [
      "Spike in messages about missing files → fix package",
      "Zero views after 14 days → SEO/photo revisit",
    ],
  };
  return {
    ...project,
    stage: "improve",
    monitor,
    updatedAt: new Date().toISOString(),
  };
}

export function buildImprove(project: EtsyProject): EtsyProject {
  if (!project.monitor) throw new Error("Run etsy_monitor before etsy_improve.");
  const improve: EtsyImprovePlan = {
    experiments: [
      "A/B hero photo",
      "Tighten title keyword lead",
      "Add one series SKU",
    ],
    learningsHook:
      "Feed measured results into Phase 14 learn-from-results (later) — never invent metrics.",
    nextActions: [
      "Pick one experiment",
      "Re-run etsy_seo / etsy_mockups if needed",
      "Keep publish gated by Michael L3",
    ],
  };
  return {
    ...project,
    stage: "improve",
    improve,
    updatedAt: new Date().toISOString(),
  };
}

export function formatResearch(r: EtsyResearch): string {
  return [
    `Niche: ${r.niche}`,
    `Confidence: ${r.confidence}`,
    "Demand signals:",
    ...r.demandSignals.map((s) => `- ${s}`),
    "Competition:",
    ...r.competitionNotes.map((s) => `- ${s}`),
    "Sources:",
    ...r.sources.map((s) => `- ${s}`),
  ].join("\n");
}

export function formatEvaluation(e: EtsyEvaluation): string {
  return [
    `Go/No-go: ${e.goNoGo}`,
    `Long-term score (fixture): ${e.longTermScore}/10`,
    `Demand: ${e.demand}`,
    `Competition: ${e.competition}`,
    `Production cost: ${e.productionCost}`,
    `Repeatability: ${e.repeatability}`,
    e.recommendation,
  ].join("\n");
}

export function formatPublish(p: EtsyPublishPlan): string {
  return [
    `Ready to publish: ${p.readyToPublish}`,
    "Requires Michael L3: true",
    "Checklist:",
    ...p.checklist.map(
      (c) => `- [${c.done ? "x" : " "}] ${c.label}${c.required ? " (required)" : ""}`,
    ),
  ].join("\n");
}

export function projectToVaultNote(project: EtsyProject): string {
  return [
    `# Etsy project ${project.id}`,
    "",
    `Stage: ${project.stage}`,
    `Idea: ${project.seedIdea}`,
    "",
    project.design ? `Product: ${project.design.productName}` : "",
    project.evaluation
      ? `Eval: ${project.evaluation.goNoGo} · score ${project.evaluation.longTermScore}/10`
      : "",
    project.publish
      ? `Publish ready: ${project.publish.readyToPublish} (L3 required)`
      : "",
    "",
    "STRAY guard: Etsy Business Engine — research→…→publish→monitor→improve. Not an Etsy dump factory; never auto-publish; never invent revenue.",
  ]
    .filter(Boolean)
    .join("\n");
}
