import type {
  CatalogModel,
  HealthReport,
  ManagerRoute,
  ModelCapability,
  ModelLocation,
  ModelManagerSnapshot,
  ModelPreference,
} from "@/lib/rick-models/types";
import type { ModelLane } from "@/lib/rick-core/types";
import {
  appendRoute,
  getLastHealthAt,
  getModelStore,
  listCatalog,
  listPreferences,
  saveCatalog,
  savePreferences,
  setLastHealthAt,
} from "@/lib/rick-models/store";
import {
  ROUTING_POLICIES,
  buildRoute,
  catalogToVaultNote,
  filterCatalog,
  fixtureHealth,
  policiesToVaultNote,
  routeToVaultNote,
} from "@/lib/rick-models/workflow";
import { assertPhaseAllowed } from "@/lib/rick-core/foundation-gate";

export type ModelPipelineResult = {
  text: string;
  route?: ManagerRoute;
  catalog?: CatalogModel[];
  preferences?: ModelPreference[];
  health?: HealthReport;
  snapshot?: ModelManagerSnapshot;
  vaultNotes?: Array<{ relPath: string; content: string }>;
};

async function gate(): Promise<void> {
  await assertPhaseAllowed(11);
}

export async function modelList(opts?: {
  location?: ModelLocation;
  capability?: ModelCapability;
  lane?: ModelLane;
}): Promise<ModelPipelineResult> {
  await gate();
  const catalog = filterCatalog(await listCatalog(), opts);
  const lines = [
    `Model catalog (${catalog.length})`,
    opts?.location ? `filter location=${opts.location}` : null,
    opts?.capability ? `filter capability=${opts.capability}` : null,
    opts?.lane ? `filter lane=${opts.lane}` : null,
    "",
    ...catalog.map(
      (m) =>
        `- ${m.name} [${m.location}/${m.provider}] caps=${m.capabilities.join("|")} health=${m.health} id=${m.id}`,
    ),
    "",
    "Policy: never permanently tied to one model.",
  ].filter(Boolean) as string[];
  return { text: lines.join("\n"), catalog };
}

export async function modelRoute(opts: {
  mode: "cloud" | "local" | "demo";
  intentKind?: string;
  preferredModel?: string;
  taskHint?: string;
}): Promise<ModelPipelineResult> {
  await gate();
  const catalog = await listCatalog();
  const preferences = await listPreferences();
  const route = buildRoute({
    catalog,
    preferences,
    mode: opts.mode,
    intentKind: opts.intentKind,
    preferredModel: opts.preferredModel,
    taskHint: opts.taskHint,
  });
  await appendRoute(route);
  const text = [
    `Route → ${route.model} (${route.location}) · lane=${route.lane}`,
    `id=${route.modelId}`,
    route.reason,
    `neverPermanentlyTied=${route.neverPermanentlyTied}`,
    "",
    "Alternatives:",
    ...(route.alternatives.length
      ? route.alternatives.map(
          (a) => `- ${a.model} [${a.location}] — ${a.reason}`,
        )
      : ["- (none)"]),
    "",
    "Next: `model_list` / `model_set_pref` / `model_health` / `model_status`",
  ].join("\n");
  return {
    text,
    route,
    vaultNotes: [
      {
        relPath: `RICK/Models/Routes/${route.createdAt.slice(0, 10)}-${route.modelId}.md`,
        content: routeToVaultNote(route),
      },
    ],
  };
}

export async function modelSetPref(opts: {
  modelId: string;
  lane?: ModelLane;
  reason?: string;
}): Promise<ModelPipelineResult> {
  await gate();
  const catalog = await listCatalog();
  const hit = catalog.find(
    (m) =>
      m.id === opts.modelId ||
      m.name.toLowerCase() === opts.modelId.toLowerCase(),
  );
  if (!hit) {
    throw new Error(
      `Unknown model for preference: ${opts.modelId}. Run model_list.`,
    );
  }
  const prefs = await listPreferences();
  const next: ModelPreference = {
    id: `pref_${Date.now().toString(36)}`,
    lane: opts.lane,
    modelId: hit.id,
    sticky: true,
    permanentLock: false,
    setAt: new Date().toISOString(),
    reason: opts.reason?.trim() || "Michael sticky preference (clearable)",
  };
  const filtered = prefs.filter((p) =>
    opts.lane ? !(p.sticky && p.lane === opts.lane) : !(p.sticky && !p.lane),
  );
  const preferences = await savePreferences([next, ...filtered]);
  return {
    text: [
      `Sticky preference set → ${hit.name} (${hit.id})`,
      opts.lane ? `lane=${opts.lane}` : "lane=(any)",
      "permanentLock=false — clear with model_clear_pref",
      "Rick is never permanently tied to one model.",
    ].join("\n"),
    preferences,
  };
}

export async function modelClearPref(opts?: {
  lane?: ModelLane;
  all?: boolean;
}): Promise<ModelPipelineResult> {
  await gate();
  const prefs = await listPreferences();
  let preferences: ModelPreference[];
  if (opts?.all) {
    preferences = await savePreferences([]);
  } else if (opts?.lane) {
    preferences = await savePreferences(
      prefs.filter((p) => p.lane !== opts.lane),
    );
  } else {
    preferences = await savePreferences(prefs.filter((p) => p.lane));
  }
  return {
    text: [
      "Preferences cleared (or narrowed).",
      `Remaining sticky prefs: ${preferences.filter((p) => p.sticky).length}`,
      "Catalog unchanged — multi-model routing still active.",
    ].join("\n"),
    preferences,
  };
}

export async function modelHealth(): Promise<ModelPipelineResult> {
  await gate();
  const catalog = await listCatalog();
  const results = fixtureHealth(catalog);
  const checkedAt = new Date().toISOString();
  await setLastHealthAt(checkedAt);
  const next = catalog.map((m) => {
    const r = results.find((x) => x.modelId === m.id);
    return r ? { ...m, health: r.health } : m;
  });
  await saveCatalog(next);
  const health: HealthReport = {
    checkedAt,
    fixtureMode: true,
    results,
    summary: `Fixture health for ${results.length} models — no invented uptime %.`,
  };
  return {
    text: [
      health.summary,
      `checkedAt=${checkedAt}`,
      "",
      ...results.map((r) => `- ${r.modelId}: ${r.health} — ${r.note}`),
    ].join("\n"),
    health,
    catalog: next,
  };
}

export async function modelPolicy(): Promise<ModelPipelineResult> {
  await gate();
  const text = [
    "Phase 11 routing policies",
    "",
    ...ROUTING_POLICIES.flatMap((p) => [
      `## ${p.title} (\`${p.id}\`)`,
      ...p.rules.map((r) => `- ${r}`),
      "",
    ]),
    "STRAY: forever-lock / only-ever-use-one-model / Phase 12+ dumps.",
  ].join("\n");
  return {
    text,
    vaultNotes: [
      {
        relPath: "RICK/Models/Policies/routing-policies.md",
        content: policiesToVaultNote(),
      },
    ],
  };
}

export async function modelSyncVault(): Promise<ModelPipelineResult> {
  await gate();
  const catalog = await listCatalog();
  const cloud = catalog.filter((m) => m.location === "cloud");
  const local = catalog.filter((m) => m.location === "local");
  const vaultNotes = [
    {
      relPath: "RICK/Models/Cloud/catalog.md",
      content: catalogToVaultNote("cloud", cloud),
    },
    {
      relPath: "RICK/Models/Local/catalog.md",
      content: catalogToVaultNote("local", local),
    },
    {
      relPath: "RICK/Models/Policies/routing-policies.md",
      content: policiesToVaultNote(),
    },
  ];
  return {
    text: [
      "Vault sync proposals ready (propose → approve → apply):",
      ...vaultNotes.map((v) => `- ${v.relPath}`),
      "",
      "Catalog is multi-model; sync does not pin a single model.",
    ].join("\n"),
    catalog,
    vaultNotes,
  };
}

export async function modelStatus(opts?: {
  detail?: boolean;
}): Promise<ModelPipelineResult> {
  await gate();
  const store = await getModelStore();
  const lastHealthAt = await getLastHealthAt();
  const snapshot: ModelManagerSnapshot = {
    catalogCount: store.catalog.length,
    cloudCount: store.catalog.filter((m) => m.location === "cloud").length,
    localCount: store.catalog.filter((m) => m.location === "local").length,
    preferenceCount: store.preferences.length,
    recentRouteCount: store.recentRoutes.length,
    policies: ROUTING_POLICIES,
    neverPermanentlyTied: true,
    lastHealthAt,
  };
  const lines = [
    "Phase 11 — Model Manager status",
    `catalog=${snapshot.catalogCount} (cloud=${snapshot.cloudCount}, local=${snapshot.localCount})`,
    `preferences=${snapshot.preferenceCount}`,
    `recentRoutes=${snapshot.recentRouteCount}`,
    `neverPermanentlyTied=${snapshot.neverPermanentlyTied}`,
    `lastHealthAt=${snapshot.lastHealthAt ?? "(none)"}`,
    "",
    "Tools: model_list · model_route · model_set_pref · model_clear_pref · model_health · model_policy · model_sync_vault · model_status",
  ];
  if (opts?.detail) {
    lines.push("", "Recent routes:");
    for (const r of store.recentRoutes.slice(0, 5)) {
      lines.push(`- ${r.createdAt} → ${r.model} [${r.lane}]`);
    }
    lines.push("", "Sticky prefs:");
    for (const p of store.preferences.filter((x) => x.sticky)) {
      lines.push(
        `- ${p.modelId} lane=${p.lane ?? "any"} permanentLock=${p.permanentLock}`,
      );
    }
  }
  return { text: lines.join("\n"), snapshot };
}
