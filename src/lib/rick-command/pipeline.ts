import type { CommandSnapshot } from "@/lib/rick-command/types";
import {
  appendBrief,
  appendIntel,
  getCommandStore,
  listBriefs,
  listIntel,
  listProjects,
  listRecommendations,
  replaceRecommendations,
  upsertProject,
} from "@/lib/rick-command/store";
import {
  COMMAND_DOMAINS,
  COMMAND_POLICIES,
  briefVaultNote,
  buildRecommendations,
  composeBrief,
  intelVaultNote,
  parseDomain,
  parseStatus,
  policiesVaultNote,
  projectVaultNote,
  projectsIndexVaultNote,
  recommendationVaultNote,
} from "@/lib/rick-command/workflow";
import { assertPhaseAllowed } from "@/lib/rick-core/foundation-gate";

export type CommandPipelineResult = {
  text: string;
  project?: Awaited<ReturnType<typeof upsertProject>>;
  intel?: Awaited<ReturnType<typeof appendIntel>>;
  recommendations?: Awaited<ReturnType<typeof replaceRecommendations>>;
  brief?: Awaited<ReturnType<typeof appendBrief>>;
  snapshot?: CommandSnapshot;
  vaultNotes?: Array<{ relPath: string; content: string }>;
};

async function phaseGate(): Promise<void> {
  await assertPhaseAllowed(15);
}

export async function commandProjects(opts?: {
  name?: string;
  domain?: string;
  status?: string;
  summary?: string;
  nextStep?: string;
}): Promise<CommandPipelineResult> {
  await phaseGate();
  let project: Awaited<ReturnType<typeof upsertProject>> | undefined;

  if (opts?.name?.trim()) {
    const domain = parseDomain(opts.domain);
    if (!domain) {
      throw new Error(
        `command_projects needs domain one of: ${COMMAND_DOMAINS.join(", ")}`,
      );
    }
    project = await upsertProject({
      id: `cp_${Date.now().toString(36)}`,
      name: opts.name.trim(),
      domain,
      status: parseStatus(opts.status),
      summary: (opts.summary ?? "").trim() || "Registered from Command Center.",
      nextStep:
        (opts.nextStep ?? "").trim() ||
        "Define next measurable step (no invented metrics).",
      confidence: "low",
      inventedMetrics: false,
      updatedAt: new Date().toISOString(),
    });
  }

  const projects = await listProjects();
  const active = projects.filter((p) => p.status === "active");
  return {
    text: [
      project
        ? `Command project registered → ${project.name} (${project.domain})`
        : "Command projects",
      `total=${projects.length} active=${active.length}`,
      `inventedMetrics=false`,
      "",
      ...projects.slice(0, 10).map(
        (p) =>
          `- [${p.status}] **${p.name}** · ${p.domain} · next: ${p.nextStep}`,
      ),
      projects.length === 0 ? "- (none — pass name+domain to register)" : "",
    ]
      .filter(Boolean)
      .join("\n"),
    project,
    vaultNotes: project
      ? [
          {
            relPath: `RICK/Command/Projects/${project.id}.md`,
            content: projectVaultNote(project),
          },
        ]
      : [
          {
            relPath: "RICK/Command/Projects/index.md",
            content: projectsIndexVaultNote(projects),
          },
        ],
  };
}

export async function commandIntel(opts?: {
  niche?: string;
  signal?: string;
  source?: string;
  confidence?: string;
}): Promise<CommandPipelineResult> {
  await phaseGate();
  let intel: Awaited<ReturnType<typeof appendIntel>> | undefined;

  if (opts?.niche?.trim() && opts?.signal?.trim()) {
    const confRaw = (opts.confidence ?? "low").trim().toLowerCase();
    const confidence =
      confRaw === "high" || confRaw === "medium" || confRaw === "low"
        ? confRaw
        : "low";
    intel = await appendIntel({
      id: `mi_${Date.now().toString(36)}`,
      niche: opts.niche.trim(),
      signal: opts.signal.trim(),
      source: (opts.source ?? "").trim() || "stated:michael",
      confidence,
      inventedMetrics: false,
      createdAt: new Date().toISOString(),
    });
  }

  const items = await listIntel();
  return {
    text: [
      intel
        ? `Command intel added → ${intel.niche}`
        : "Command market intelligence",
      `count=${items.length} inventedMetrics=false`,
      "",
      ...items.slice(0, 10).map(
        (i) =>
          `- **${i.niche}** · ${i.signal.slice(0, 100)} · source=${i.source} · conf=${i.confidence}`,
      ),
      items.length === 0
        ? "- (none — pass niche+signal; never invent revenue)"
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
    intel,
    vaultNotes: intel
      ? [
          {
            relPath: `RICK/Command/Intelligence/${intel.id}.md`,
            content: intelVaultNote(intel),
          },
        ]
      : undefined,
  };
}

export async function commandRecommend(): Promise<CommandPipelineResult> {
  await phaseGate();
  const projects = await listProjects();
  const intel = await listIntel();
  const recommendations = await replaceRecommendations(
    buildRecommendations({ projects, intel }),
  );
  return {
    text: [
      "Rick recommends",
      `count=${recommendations.length} inventedMetrics=false`,
      "",
      ...recommendations.map(
        (r) =>
          `- [${r.priority}] ${r.title}${r.projectId ? ` · project=${r.projectId}` : ""}`,
      ),
      "",
      "Recommend ≠ auto-start factories. Measure stated results only.",
    ].join("\n"),
    recommendations,
    vaultNotes: recommendations.slice(0, 3).map((r) => ({
      relPath: `RICK/Command/Recommendations/${r.id}.md`,
      content: recommendationVaultNote(r),
    })),
  };
}

export async function commandBrief(): Promise<CommandPipelineResult> {
  await phaseGate();
  const projects = await listProjects();
  const intel = await listIntel();
  let recommendations = await listRecommendations();
  if (recommendations.length === 0) {
    recommendations = await replaceRecommendations(
      buildRecommendations({ projects, intel }),
    );
  }
  const brief = await appendBrief(
    composeBrief({ projects, intel, recommendations }),
  );
  return {
    text: [
      "Command brief",
      `id=${brief.id}`,
      `headline=${brief.headline}`,
      `projects=${brief.projectCount} intel=${brief.intelCount} recs=${brief.recommendationCount}`,
      `inventedMetricsForbidden=true`,
      "",
      ...brief.lines,
    ].join("\n"),
    brief,
    recommendations,
    vaultNotes: [
      {
        relPath: "RICK/Command/brief-latest.md",
        content: briefVaultNote(brief),
      },
    ],
  };
}

export async function commandPolicy(): Promise<CommandPipelineResult> {
  await phaseGate();
  return {
    text: [
      "Phase 15 Command Center policies",
      "",
      ...COMMAND_POLICIES.flatMap((p) => [
        `## ${p.title} (\`${p.id}\`)`,
        ...p.rules.map((r) => `- ${r}`),
        "",
      ]),
      "STRAY: factory dumps / forever-lock / one-shot long video / spam / MMO lists / invented metrics.",
    ].join("\n"),
    vaultNotes: [
      {
        relPath: "RICK/Command/Policies/operating-policies.md",
        content: policiesVaultNote(),
      },
    ],
  };
}

export async function commandSyncVault(): Promise<CommandPipelineResult> {
  await phaseGate();
  const projects = await listProjects();
  const intel = await listIntel();
  const recommendations = await listRecommendations();
  const briefs = await listBriefs();
  const vaultNotes: Array<{ relPath: string; content: string }> = [
    {
      relPath: "RICK/Command/Policies/operating-policies.md",
      content: policiesVaultNote(),
    },
    {
      relPath: "RICK/Command/Projects/index.md",
      content: projectsIndexVaultNote(projects),
    },
  ];
  if (intel[0]) {
    vaultNotes.push({
      relPath: `RICK/Command/Intelligence/${intel[0].id}.md`,
      content: intelVaultNote(intel[0]),
    });
  }
  if (recommendations[0]) {
    vaultNotes.push({
      relPath: `RICK/Command/Recommendations/${recommendations[0].id}.md`,
      content: recommendationVaultNote(recommendations[0]),
    });
  }
  if (briefs[0]) {
    vaultNotes.push({
      relPath: "RICK/Command/brief-latest.md",
      content: briefVaultNote(briefs[0]),
    });
  }
  return {
    text: [
      "Command vault sync proposals ready (propose → approve → apply):",
      ...vaultNotes.map((v) => `- ${v.relPath}`),
      "",
      "Results land in shared vault — Cloud Rick ↔ Local Rick.",
    ].join("\n"),
    vaultNotes,
  };
}

export async function commandStatus(opts?: {
  detail?: boolean;
}): Promise<CommandPipelineResult> {
  await phaseGate();
  const store = await getCommandStore();
  const snapshot: CommandSnapshot = {
    projectCount: store.projects.length,
    activeCount: store.projects.filter((p) => p.status === "active").length,
    intelCount: store.intel.length,
    recommendationCount: store.recommendations.length,
    briefCount: store.briefs.length,
    inventedMetricsForbidden: true,
    lastBriefAt: store.briefs[0]?.generatedAt,
  };
  const lines = [
    "Phase 15 — Rick Command Center status",
    `projects=${snapshot.projectCount} active=${snapshot.activeCount} intel=${snapshot.intelCount} recommendations=${snapshot.recommendationCount} briefs=${snapshot.briefCount}`,
    `inventedMetricsForbidden=${snapshot.inventedMetricsForbidden}`,
    `lastBriefAt=${snapshot.lastBriefAt ?? "(none)"}`,
    "",
    "Tools: command_projects · command_intel · command_recommend · command_brief · command_policy · command_sync_vault · command_status",
    "Dashboard: /command — active projects · market intelligence · Rick recommends",
  ];
  if (opts?.detail) {
    lines.push("", "Projects:");
    for (const p of store.projects.slice(0, 5)) {
      lines.push(`- [${p.status}] ${p.name} · ${p.domain}`);
    }
    lines.push("", "Intel:");
    for (const i of store.intel.slice(0, 5)) {
      lines.push(`- ${i.niche} · ${i.source}`);
    }
    lines.push("", "Recommendations:");
    for (const r of store.recommendations.slice(0, 5)) {
      lines.push(`- [${r.priority}] ${r.title}`);
    }
  }
  return { text: lines.join("\n"), snapshot };
}
