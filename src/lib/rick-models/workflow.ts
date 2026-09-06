import type { ModelLane } from "@/lib/rick-core/types";
import type {
  CatalogModel,
  ManagerRoute,
  ModelCapability,
  ModelHealthStatus,
  ModelLocation,
  ModelPreference,
  RouteAlternative,
  RoutingPolicy,
} from "@/lib/rick-models/types";

/** Seed catalog — mirrors Phase 0 defaults; never a single permanent lock. */
export const DEFAULT_CATALOG: CatalogModel[] = [
  {
    id: "cloud_glm_5_3",
    name: "glm-5.3",
    location: "cloud",
    provider: "ollama-cloud",
    capabilities: ["reason", "craft"],
    lanes: ["cloud_reason", "cloud_craft"],
    costTier: "medium",
    health: "fixture",
    notes: ["Default cloud reason / craft lane"],
  },
  {
    id: "cloud_kimi_k2_7_code",
    name: "kimi-k2.7-code",
    location: "cloud",
    provider: "ollama-cloud",
    capabilities: ["code"],
    lanes: ["cloud_code"],
    costTier: "medium",
    health: "fixture",
    notes: ["Default cloud code lane"],
  },
  {
    id: "cloud_deepseek_v4_flash",
    name: "deepseek-v4-flash",
    location: "cloud",
    provider: "ollama-cloud",
    capabilities: ["fast"],
    lanes: ["local_fast"],
    costTier: "low",
    health: "fixture",
    notes: ["Fast cloud option when local_fast maps to cloud mode"],
  },
  {
    id: "local_gemma4_31b",
    name: "gemma4:31b",
    location: "local",
    provider: "ollama-local",
    capabilities: ["reason", "craft", "fast"],
    lanes: ["local_reason", "local_fast", "cloud_craft"],
    costTier: "free",
    health: "fixture",
    notes: ["Default local reason / craft / fast"],
  },
  {
    id: "local_qwen3_6",
    name: "qwen3.6",
    location: "local",
    provider: "ollama-local",
    capabilities: ["code"],
    lanes: ["local_code"],
    costTier: "free",
    health: "fixture",
    notes: ["Default local code lane"],
  },
];

export const ROUTING_POLICIES: RoutingPolicy[] = [
  {
    id: "pol_never_permanent",
    title: "Never permanently tied to one model",
    rules: [
      "Preferences are sticky until cleared — never a permanent lock.",
      "Every route must include at least one alternative when catalog allows.",
      "Refuse forever-lock / only-ever-use-one-model asks (STRAY).",
    ],
  },
  {
    id: "pol_lane_defaults",
    title: "Lane defaults (Phase 0 inheritance)",
    rules: [
      "command → code lane",
      "brainstorm / plan → reason lane",
      "status → local_fast",
      "Preferred model override wins for one turn / sticky pref until cleared",
    ],
  },
  {
    id: "pol_cloud_local",
    title: "Cloud + local catalog",
    rules: [
      "Both cloud and local entries stay in the catalog at all times.",
      "Runtime mode biases primary pick; alternate side stays visible.",
      "Phase 12 Hybrid will refine private/cheap/offline vs specialized cloud.",
    ],
  },
  {
    id: "pol_health_honest",
    title: "Honest health",
    rules: [
      "Fixture health is labeled fixture — no invented uptime %.",
      "Degraded / offline models fall back to next catalog match.",
    ],
  },
];

export function pickLane(opts: {
  mode: "cloud" | "local" | "demo";
  intentKind?: string;
}): ModelLane {
  const localish = opts.mode === "local";
  if (opts.intentKind === "command") {
    return localish ? "local_code" : "cloud_code";
  }
  if (opts.intentKind === "status") return "local_fast";
  if (opts.intentKind === "brainstorm" || opts.intentKind === "plan") {
    return localish ? "local_reason" : "cloud_reason";
  }
  return localish ? "local_reason" : "cloud_reason";
}

export function filterCatalog(
  catalog: CatalogModel[],
  opts?: {
    location?: ModelLocation;
    capability?: ModelCapability;
    lane?: ModelLane;
    healthyOnly?: boolean;
  },
): CatalogModel[] {
  return catalog.filter((m) => {
    if (opts?.location && m.location !== opts.location) return false;
    if (opts?.capability && !m.capabilities.includes(opts.capability)) {
      return false;
    }
    if (opts?.lane && !m.lanes.includes(opts.lane)) return false;
    if (
      opts?.healthyOnly &&
      (m.health === "offline" || m.health === "unknown")
    ) {
      return false;
    }
    return true;
  });
}

function preferredForLane(
  prefs: ModelPreference[],
  lane: ModelLane,
): ModelPreference | undefined {
  return (
    prefs.find((p) => p.sticky && p.lane === lane) ??
    prefs.find((p) => p.sticky && !p.lane)
  );
}

function modelById(
  catalog: CatalogModel[],
  id: string,
): CatalogModel | undefined {
  return catalog.find((m) => m.id === id || m.name === id);
}

function capabilityForLane(lane: ModelLane): ModelCapability {
  if (lane.includes("code")) return "code";
  if (lane.includes("fast")) return "fast";
  if (lane.includes("craft")) return "craft";
  return "reason";
}

function candidatesForLane(
  catalog: CatalogModel[],
  lane: ModelLane,
  mode: "cloud" | "local" | "demo",
): CatalogModel[] {
  const preferLoc: ModelLocation = mode === "local" ? "local" : "cloud";
  const cap = capabilityForLane(lane);
  const matched = filterCatalog(catalog, { lane, healthyOnly: true });
  const byCap = filterCatalog(catalog, { capability: cap, healthyOnly: true });
  const seen = new Set<string>();
  const ordered: CatalogModel[] = [];
  const pushAll = (items: CatalogModel[]) => {
    const primary = items.filter((m) => m.location === preferLoc);
    const rest = items.filter((m) => m.location !== preferLoc);
    for (const m of [...primary, ...rest]) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      ordered.push(m);
    }
  };
  pushAll(matched);
  pushAll(byCap);
  // Always keep other healthy catalog entries as further alternatives so
  // Rick is never presented as locked to a single model when more exist.
  pushAll(filterCatalog(catalog, { healthyOnly: true }));
  return ordered;
}

export function buildRoute(opts: {
  catalog: CatalogModel[];
  preferences: ModelPreference[];
  mode: "cloud" | "local" | "demo";
  intentKind?: string;
  preferredModel?: string;
  taskHint?: string;
}): ManagerRoute {
  const lane = pickLane({ mode: opts.mode, intentKind: opts.intentKind });
  const now = new Date().toISOString();
  const policyIds = ROUTING_POLICIES.map((p) => p.id);

  if (opts.preferredModel?.trim()) {
    const hit =
      modelById(opts.catalog, opts.preferredModel.trim()) ??
      opts.catalog.find(
        (m) =>
          m.name.toLowerCase() === opts.preferredModel!.trim().toLowerCase(),
      );
    const alts = candidatesForLane(opts.catalog, lane, opts.mode)
      .filter((m) => m.id !== hit?.id)
      .slice(0, 3)
      .map(
        (m): RouteAlternative => ({
          modelId: m.id,
          model: m.name,
          location: m.location,
          lane,
          reason: "Catalog alternative (preferred override active)",
        }),
      );
    return {
      lane,
      model: hit?.name ?? opts.preferredModel.trim(),
      reason: `Preferred model override${opts.taskHint ? ` · task=${opts.taskHint}` : ""}`,
      modelId: hit?.id ?? `override_${opts.preferredModel.trim()}`,
      location: hit?.location ?? (opts.mode === "local" ? "local" : "cloud"),
      alternatives: alts,
      policyIds,
      neverPermanentlyTied: true,
      preferredOverride: opts.preferredModel.trim(),
      createdAt: now,
    };
  }

  const sticky = preferredForLane(opts.preferences, lane);
  if (sticky) {
    const hit = modelById(opts.catalog, sticky.modelId);
    if (hit && hit.health !== "offline") {
      const alts = candidatesForLane(opts.catalog, lane, opts.mode)
        .filter((m) => m.id !== hit.id)
        .slice(0, 3)
        .map(
          (m): RouteAlternative => ({
            modelId: m.id,
            model: m.name,
            location: m.location,
            lane,
            reason: "Ready if sticky preference is cleared",
          }),
        );
      return {
        lane,
        model: hit.name,
        reason: `Sticky preference (${sticky.reason}) — clearable, not permanent`,
        modelId: hit.id,
        location: hit.location,
        alternatives: alts,
        policyIds,
        neverPermanentlyTied: true,
        preferredOverride: hit.name,
        createdAt: now,
      };
    }
  }

  const cands = candidatesForLane(opts.catalog, lane, opts.mode);
  const primary = cands[0];
  if (!primary) {
    return {
      lane,
      model: opts.mode === "local" ? "gemma4:31b" : "glm-5.3",
      reason: "Empty catalog fallback seed",
      modelId: "fallback_seed",
      location: opts.mode === "local" ? "local" : "cloud",
      alternatives: [],
      policyIds,
      neverPermanentlyTied: true,
      createdAt: now,
    };
  }

  const alternatives = cands.slice(1, 4).map(
    (m): RouteAlternative => ({
      modelId: m.id,
      model: m.name,
      location: m.location,
      lane,
      reason: "Catalog alternative — Rick is not locked to one model",
    }),
  );

  return {
    lane,
    model: primary.name,
    reason: `Phase 11 router: intent=${opts.intentKind ?? "unknown"} mode=${opts.mode}${
      opts.taskHint ? ` task=${opts.taskHint}` : ""
    }`,
    modelId: primary.id,
    location: primary.location,
    alternatives,
    policyIds,
    neverPermanentlyTied: true,
    createdAt: now,
  };
}

export function fixtureHealth(
  catalog: CatalogModel[],
): Array<{ modelId: string; health: ModelHealthStatus; note: string }> {
  return catalog.map((m) => ({
    modelId: m.id,
    health: m.health === "offline" ? "offline" : "fixture",
    note:
      m.health === "offline"
        ? "Marked offline in catalog"
        : "Fixture probe — live ping deferred (no invented uptime %)",
  }));
}

export function catalogToVaultNote(
  location: ModelLocation,
  models: CatalogModel[],
): string {
  const lines = [
    "---",
    `title: RICK/Models/${location === "cloud" ? "Cloud" : "Local"}`,
    "authority: phase-11",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    `# ${location === "cloud" ? "Cloud" : "Local"} models`,
    "",
    "Phase 11 Model Manager catalog slice. Never permanently tied to one model.",
    "",
  ];
  for (const m of models) {
    lines.push(`## ${m.name}`);
    lines.push(`- id: \`${m.id}\``);
    lines.push(`- provider: ${m.provider}`);
    lines.push(`- capabilities: ${m.capabilities.join(", ")}`);
    lines.push(`- lanes: ${m.lanes.join(", ")}`);
    lines.push(`- cost: ${m.costTier}`);
    lines.push(`- health: ${m.health}`);
    lines.push("");
  }
  return lines.join("\n");
}

export function policiesToVaultNote(): string {
  return [
    "---",
    "title: RICK/Models/Policies",
    "authority: phase-11",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Model routing policies",
    "",
    ...ROUTING_POLICIES.flatMap((p) => [
      `## ${p.title}`,
      `id: \`${p.id}\``,
      ...p.rules.map((r) => `- ${r}`),
      "",
    ]),
  ].join("\n");
}

export function routeToVaultNote(route: ManagerRoute): string {
  return [
    "---",
    "title: RICK/Models/Routes/latest",
    "authority: phase-11",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Latest model route",
    "",
    `- lane: \`${route.lane}\``,
    `- model: \`${route.model}\` (\`${route.modelId}\`)`,
    `- location: ${route.location}`,
    `- reason: ${route.reason}`,
    `- neverPermanentlyTied: true`,
    "",
    "## Alternatives",
    ...(route.alternatives.length
      ? route.alternatives.map(
          (a) => `- ${a.model} (${a.location}) — ${a.reason}`,
        )
      : ["- (none in catalog for this lane)"]),
    "",
  ].join("\n");
}
