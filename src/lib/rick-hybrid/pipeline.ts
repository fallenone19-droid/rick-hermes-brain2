import type {
  HybridClassification,
  HybridDecision,
  HybridSnapshot,
} from "@/lib/rick-hybrid/types";
import {
  appendDecision,
  getHybridStore,
  listDecisions,
} from "@/lib/rick-hybrid/store";
import {
  HYBRID_POLICIES,
  classifyTask,
  decisionToVaultNote,
  policiesToVaultNote,
  routesIndexVaultNote,
} from "@/lib/rick-hybrid/workflow";
import { modelRoute } from "@/lib/rick-models/pipeline";
import { assertPhaseAllowed } from "@/lib/rick-core/foundation-gate";

export type HybridPipelineResult = {
  text: string;
  classification?: HybridClassification;
  decision?: HybridDecision;
  snapshot?: HybridSnapshot;
  vaultNotes?: Array<{ relPath: string; content: string }>;
};

async function gate(): Promise<void> {
  await assertPhaseAllowed(12);
}

export async function hybridClassify(opts: {
  task: string;
  intentKind?: string;
}): Promise<HybridPipelineResult> {
  await gate();
  if (!opts.task.trim()) throw new Error("hybrid_classify needs task.");
  const classification = classifyTask({
    task: opts.task,
    intentKind: opts.intentKind,
  });
  return {
    text: [
      `Hybrid classify → ${classification.destination}`,
      `primary=${classification.primarySignal} confidence=${classification.confidence}`,
      `signals=${classification.signals.join("|")}`,
      `resultsLandInSharedVault=${classification.resultsLandInSharedVault}`,
      "",
      "Rationale:",
      ...classification.rationale.map((r) => `- ${r}`),
      "",
      "Next: `hybrid_route`",
    ].join("\n"),
    classification,
  };
}

export async function hybridRoute(opts: {
  task: string;
  intentKind?: string;
  preferredModel?: string;
}): Promise<HybridPipelineResult> {
  await gate();
  if (!opts.task.trim()) throw new Error("hybrid_route needs task.");
  const classification = classifyTask({
    task: opts.task,
    intentKind: opts.intentKind,
  });
  const mode = classification.destination === "local" ? "local" : "cloud";
  const routed = await modelRoute({
    mode,
    intentKind: opts.intentKind,
    preferredModel: opts.preferredModel,
    taskHint: `hybrid:${classification.primarySignal}`,
  });
  const decision: HybridDecision = {
    id: `hy_${Date.now().toString(36)}`,
    classification,
    modelId: routed.route?.modelId,
    model: routed.route?.model,
    lane: routed.route?.lane,
    neverPermanentlyTied: true,
    createdAt: new Date().toISOString(),
  };
  await appendDecision(decision);
  return {
    text: [
      `Hybrid route → ${classification.destination}`,
      `signal=${classification.primarySignal} confidence=${classification.confidence}`,
      `model=${decision.model ?? "?"} (${decision.modelId ?? "?"}) lane=${decision.lane ?? "?"}`,
      `neverPermanentlyTied=${decision.neverPermanentlyTied}`,
      `resultsLandInSharedVault=${classification.resultsLandInSharedVault}`,
      `decision_id=${decision.id}`,
      "",
      "Rationale:",
      ...classification.rationale.map((r) => `- ${r}`),
      "",
      "Model Manager alternatives:",
      ...(routed.route?.alternatives.length
        ? routed.route.alternatives.map(
            (a) => `- ${a.model} [${a.location}] — ${a.reason}`,
          )
        : ["- (none)"]),
      "",
      "Next: `hybrid_status` / `hybrid_sync_vault` / `hybrid_policy`",
    ].join("\n"),
    classification,
    decision,
    vaultNotes: [
      {
        relPath: `RICK/Hybrid/Decisions/${decision.createdAt.slice(0, 10)}-${decision.id}.md`,
        content: decisionToVaultNote(decision),
      },
    ],
  };
}

export async function hybridPolicy(): Promise<HybridPipelineResult> {
  await gate();
  return {
    text: [
      "Phase 12 hybrid policies",
      "",
      ...HYBRID_POLICIES.flatMap((p) => [
        `## ${p.title} (\`${p.id}\`)`,
        ...p.rules.map((r) => `- ${r}`),
        "",
      ]),
      "STRAY: Phase 13+ autonomy dumps / forever-lock / factory dumps.",
    ].join("\n"),
    vaultNotes: [
      {
        relPath: "RICK/Hybrid/Policies/routing-policies.md",
        content: policiesToVaultNote(),
      },
    ],
  };
}

export async function hybridSyncVault(): Promise<HybridPipelineResult> {
  await gate();
  const decisions = await listDecisions();
  const vaultNotes: Array<{ relPath: string; content: string }> = [
    {
      relPath: "RICK/Hybrid/Policies/routing-policies.md",
      content: policiesToVaultNote(),
    },
    {
      relPath: "RICK/Hybrid/Routes/index.md",
      content: routesIndexVaultNote(decisions),
    },
  ];
  if (decisions[0]) {
    vaultNotes.push({
      relPath: `RICK/Hybrid/Decisions/${decisions[0].createdAt.slice(0, 10)}-${decisions[0].id}.md`,
      content: decisionToVaultNote(decisions[0]),
    });
  }
  return {
    text: [
      "Hybrid vault sync proposals ready (propose → approve → apply):",
      ...vaultNotes.map((v) => `- ${v.relPath}`),
      "",
      "Results land in shared vault — Cloud Rick ↔ Local Rick.",
    ].join("\n"),
    vaultNotes,
  };
}

export async function hybridStatus(opts?: {
  detail?: boolean;
}): Promise<HybridPipelineResult> {
  await gate();
  const store = await getHybridStore();
  const snapshot: HybridSnapshot = {
    decisionCount: store.decisions.length,
    localCount: store.decisions.filter(
      (d) => d.classification.destination === "local",
    ).length,
    cloudCount: store.decisions.filter(
      (d) => d.classification.destination === "cloud",
    ).length,
    policies: HYBRID_POLICIES,
    resultsLandInSharedVault: true,
    lastDecisionAt: store.decisions[0]?.createdAt,
  };
  const lines = [
    "Phase 12 — Cloud/Local Hybrid status",
    `decisions=${snapshot.decisionCount} (local=${snapshot.localCount}, cloud=${snapshot.cloudCount})`,
    `resultsLandInSharedVault=${snapshot.resultsLandInSharedVault}`,
    `lastDecisionAt=${snapshot.lastDecisionAt ?? "(none)"}`,
    "",
    "Tools: hybrid_classify · hybrid_route · hybrid_policy · hybrid_sync_vault · hybrid_status",
  ];
  if (opts?.detail) {
    lines.push("", "Recent decisions:");
    for (const d of store.decisions.slice(0, 5)) {
      lines.push(
        `- ${d.createdAt} → ${d.classification.destination} (${d.classification.primarySignal}) model=${d.model ?? "?"}`,
      );
    }
  }
  return { text: lines.join("\n"), snapshot };
}
