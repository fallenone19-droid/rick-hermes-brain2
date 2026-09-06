import type {
  CommandBrief,
  CommandDomain,
  CommandPolicy,
  CommandProject,
  CommandRecommendation,
  MarketIntelItem,
  ProjectStatus,
} from "@/lib/rick-command/types";

export const COMMAND_DOMAINS: CommandDomain[] = [
  "etsy",
  "youtube",
  "books",
  "apps",
  "businesses",
  "websites",
  "research",
  "ailab",
  "learn",
  "hybrid",
  "autonomy",
];

export const COMMAND_POLICIES: CommandPolicy[] = [
  {
    id: "pol_command_surfaces",
    title: "Three dashboard surfaces",
    rules: [
      "Always show: active projects, market intelligence, Rick recommends.",
      "Brief rolls those three into one readable command brief for Michael.",
      "Empty states must say what is missing — never invent filler metrics.",
    ],
  },
  {
    id: "pol_no_invented_metrics",
    title: "Never invent metrics",
    rules: [
      "Intel and recommendations cite fixture/stated sources only.",
      "No invented revenue, RPM, conversion, or accuracy numbers.",
      "Mark confidence low when evidence is thin.",
    ],
  },
  {
    id: "pol_recommend_not_auto_start",
    title: "Recommend ≠ auto-start",
    rules: [
      "Recommendations propose next moves; they do not start factories.",
      "Factory dumps and forever-locks remain STRAY.",
      "Vault writes stay propose → approve → apply.",
    ],
  },
  {
    id: "pol_shared_vault",
    title: "Shared vault landing",
    rules: [
      "Projects, intel, recommendations, and policies land under RICK/Command/.",
      "Cloud Rick ↔ Local Rick share the same vault.",
    ],
  },
];

export function parseDomain(raw: string | undefined): CommandDomain | null {
  const d = (raw ?? "").trim().toLowerCase();
  return (COMMAND_DOMAINS as string[]).includes(d)
    ? (d as CommandDomain)
    : null;
}

export function parseStatus(raw: string | undefined): ProjectStatus {
  const s = (raw ?? "active").trim().toLowerCase();
  if (s === "paused" || s === "blocked" || s === "done" || s === "active") {
    return s;
  }
  return "active";
}

export function seedCommandStore(): {
  version: 1;
  projects: CommandProject[];
  intel: MarketIntelItem[];
  recommendations: CommandRecommendation[];
  briefs: CommandBrief[];
} {
  const now = new Date().toISOString();
  const projects: CommandProject[] = [
    {
      id: "cp_books_robot",
      name: "Preschool robot chapter series",
      domain: "books",
      status: "active",
      summary: "Chapter-by-chapter Book Intelligence on calm robot stories.",
      nextStep: "Pressure-test chapter 2 hook via book_market",
      confidence: "medium",
      inventedMetrics: false,
      updatedAt: now,
    },
    {
      id: "cp_etsy_posters",
      name: "Etsy printable posters",
      domain: "etsy",
      status: "active",
      summary: "Research→listing loop; monitor stated views only.",
      nextStep: "learn_measure latest listing photo refresh",
      confidence: "medium",
      inventedMetrics: false,
      updatedAt: now,
    },
    {
      id: "cp_youtube_shorts",
      name: "YouTube short clips from long",
      domain: "youtube",
      status: "paused",
      summary: "Repurpose package ready; waiting on Michael publish gate.",
      nextStep: "Resume when publish approved — never auto-post",
      confidence: "low",
      inventedMetrics: false,
      updatedAt: now,
    },
  ];
  const intel: MarketIntelItem[] = [
    {
      id: "mi_calm_kids",
      niche: "preschool calm content",
      signal:
        "Fixture: parents search for short calm bedtime stories with gentle characters.",
      source: "fixture:research-compare (phase-2)",
      confidence: "medium",
      inventedMetrics: false,
      createdAt: now,
    },
    {
      id: "mi_printable_wall",
      niche: "printable wall art",
      signal:
        "Fixture: educational printable posters show steady browse interest; no revenue claimed.",
      source: "fixture:etsy-research (phase-8)",
      confidence: "low",
      inventedMetrics: false,
      createdAt: now,
    },
  ];
  const recommendations = buildRecommendations({ projects, intel });
  return {
    version: 1,
    projects,
    intel,
    recommendations,
    briefs: [],
  };
}

export function buildRecommendations(opts: {
  projects: CommandProject[];
  intel: MarketIntelItem[];
}): CommandRecommendation[] {
  const now = new Date().toISOString();
  const active = opts.projects.filter((p) => p.status === "active");
  const items: CommandRecommendation[] = [];

  for (const p of active.slice(0, 5)) {
    items.push({
      id: `cr_${p.id}_${Date.now().toString(36)}`,
      projectId: p.id,
      title: `Advance ${p.name}`,
      rationale: [
        `Project status=${p.status} domain=${p.domain}.`,
        `Next step already on record: ${p.nextStep}`,
        "Do not invent metrics — measure only stated results after the move.",
      ],
      priority: p.confidence === "high" ? "high" : "medium",
      inventedMetrics: false,
      createdAt: now,
    });
  }

  for (const i of opts.intel.slice(0, 3)) {
    const match = active.find((p) =>
      i.niche.toLowerCase().includes(p.domain) ||
      p.summary.toLowerCase().includes(i.niche.split(" ")[0] ?? ""),
    );
    items.push({
      id: `cr_intel_${i.id}_${Date.now().toString(36)}`,
      projectId: match?.id,
      title: `Use intel: ${i.niche}`,
      rationale: [
        `Signal: ${i.signal}`,
        `Source: ${i.source} (confidence=${i.confidence})`,
        match
          ? `Aligns with project ${match.name}.`
          : "No exact project match — park or open discovery, do not invent a market size.",
      ],
      priority: i.confidence === "low" ? "low" : "medium",
      inventedMetrics: false,
      createdAt: now,
    });
  }

  if (items.length === 0) {
    items.push({
      id: `cr_empty_${Date.now().toString(36)}`,
      title: "Register an active project",
      rationale: [
        "Command Center needs at least one active project or intel item.",
        "Use command_projects / command_intel — never invent opportunity scores.",
      ],
      priority: "medium",
      inventedMetrics: false,
      createdAt: now,
    });
  }

  return items.slice(0, 12);
}

export function composeBrief(opts: {
  projects: CommandProject[];
  intel: MarketIntelItem[];
  recommendations: CommandRecommendation[];
}): CommandBrief {
  const now = new Date().toISOString();
  const active = opts.projects.filter((p) => p.status === "active");
  const top = opts.recommendations[0];
  const headline =
    active.length === 0
      ? "Command Center idle — register a project"
      : `Rick recommends: ${top?.title ?? "review active projects"}`;

  const lines = [
    `Active projects: ${active.length} / ${opts.projects.length}`,
    `Market intel items: ${opts.intel.length}`,
    `Recommendations: ${opts.recommendations.length}`,
    `inventedMetricsForbidden=true`,
    "",
    "## Active projects",
    ...(active.length
      ? active.map(
          (p) =>
            `- **${p.name}** (${p.domain}) — ${p.nextStep}`,
        )
      : ["- (none)"]),
    "",
    "## Market intelligence",
    ...(opts.intel.length
      ? opts.intel.slice(0, 5).map(
          (i) =>
            `- **${i.niche}** — ${i.signal.slice(0, 120)} _(source: ${i.source})_`,
        )
      : ["- (none)"]),
    "",
    "## Rick recommends",
    ...(opts.recommendations.length
      ? opts.recommendations.slice(0, 5).map(
          (r) => `- [${r.priority}] ${r.title}`,
        )
      : ["- (none)"]),
  ];

  return {
    id: `cb_${Date.now().toString(36)}`,
    generatedAt: now,
    headline,
    lines,
    projectCount: opts.projects.length,
    intelCount: opts.intel.length,
    recommendationCount: opts.recommendations.length,
    inventedMetricsForbidden: true,
  };
}

export function projectVaultNote(project: CommandProject): string {
  return [
    "---",
    `title: RICK/Command/Projects/${project.id}`,
    "authority: phase-15",
    `updated: ${project.updatedAt.slice(0, 10)}`,
    "---",
    "",
    `# ${project.name}`,
    "",
    `- id: \`${project.id}\``,
    `- domain: **${project.domain}**`,
    `- status: ${project.status}`,
    `- summary: ${project.summary}`,
    `- nextStep: ${project.nextStep}`,
    `- confidence: ${project.confidence}`,
    `- inventedMetrics: false`,
    "",
  ].join("\n");
}

export function intelVaultNote(item: MarketIntelItem): string {
  return [
    "---",
    `title: RICK/Command/Intelligence/${item.id}`,
    "authority: phase-15",
    `updated: ${item.createdAt.slice(0, 10)}`,
    "---",
    "",
    `# Intel — ${item.niche}`,
    "",
    `- id: \`${item.id}\``,
    `- signal: ${item.signal}`,
    `- source: ${item.source}`,
    `- confidence: ${item.confidence}`,
    `- inventedMetrics: false`,
    "",
  ].join("\n");
}

export function recommendationVaultNote(
  rec: CommandRecommendation,
): string {
  return [
    "---",
    `title: RICK/Command/Recommendations/${rec.id}`,
    "authority: phase-15",
    `updated: ${rec.createdAt.slice(0, 10)}`,
    "---",
    "",
    `# Recommend — ${rec.title}`,
    "",
    `- id: \`${rec.id}\``,
    `- priority: ${rec.priority}`,
    `- projectId: ${rec.projectId ?? "(none)"}`,
    `- inventedMetrics: false`,
    "",
    "## Rationale",
    ...rec.rationale.map((r) => `- ${r}`),
    "",
  ].join("\n");
}

export function briefVaultNote(brief: CommandBrief): string {
  return [
    "---",
    "title: RICK/Command/brief-latest",
    "authority: phase-15",
    `updated: ${brief.generatedAt.slice(0, 10)}`,
    "---",
    "",
    `# Command brief`,
    "",
    `## ${brief.headline}`,
    "",
    ...brief.lines,
    "",
  ].join("\n");
}

export function policiesVaultNote(): string {
  return [
    "---",
    "title: RICK/Command/Policies",
    "authority: phase-15",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Command Center policies",
    "",
    ...COMMAND_POLICIES.flatMap((p) => [
      `## ${p.title}`,
      `id: \`${p.id}\``,
      ...p.rules.map((r) => `- ${r}`),
      "",
    ]),
  ].join("\n");
}

export function projectsIndexVaultNote(projects: CommandProject[]): string {
  return [
    "---",
    "title: RICK/Command/Projects",
    "authority: phase-15",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Active projects index",
    "",
    ...projects.slice(0, 15).map(
      (p) =>
        `- **${p.name}** · ${p.domain} · ${p.status} · ${p.nextStep.slice(0, 80)} · \`${p.id}\``,
    ),
    projects.length === 0 ? "- (none yet)" : "",
    "",
  ].join("\n");
}
