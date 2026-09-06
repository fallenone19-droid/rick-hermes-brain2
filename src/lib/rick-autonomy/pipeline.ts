import type {
  AutonomyLevelId,
  AutonomySnapshot,
} from "@/lib/rick-autonomy/types";
import {
  appendDecision,
  appendEscalation,
  getAutonomyStore,
  getCurrentLevel,
  listDecisions,
  listEscalations,
  setCurrentLevel,
} from "@/lib/rick-autonomy/store";
import {
  AUTONOMY_LEVELS,
  AUTONOMY_POLICIES,
  decisionToVaultNote,
  decisionsIndexVaultNote,
  escalationToVaultNote,
  gateAction,
  levelDef,
  levelName,
  levelsVaultNote,
  policiesToVaultNote,
  recommendLevel,
} from "@/lib/rick-autonomy/workflow";
import { assertPhaseAllowed } from "@/lib/rick-core/foundation-gate";

export type AutonomyPipelineResult = {
  text: string;
  recommendation?: ReturnType<typeof recommendLevel>;
  gate?: ReturnType<typeof gateAction>;
  snapshot?: AutonomySnapshot;
  vaultNotes?: Array<{ relPath: string; content: string }>;
};

async function phaseGate(): Promise<void> {
  await assertPhaseAllowed(13);
}

function parseLevel(raw: unknown): AutonomyLevelId | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 5) return null;
  return n as AutonomyLevelId;
}

export async function autonomyLevels(): Promise<AutonomyPipelineResult> {
  await phaseGate();
  const current = await getCurrentLevel();
  return {
    text: [
      "Phase 13 — Autonomy levels (0→5)",
      `current=L${current} (${levelName(current)})`,
      "",
      ...AUTONOMY_LEVELS.flatMap((l) => [
        `## L${l.level} — ${l.name}`,
        l.summary,
        `may: ${l.may.join("; ")}`,
        `forbidden: ${l.forbidden.join("; ")}`,
        `escalateImportant=${l.escalateImportant}`,
        "",
      ]),
      "Next: `autonomy_recommend` / `autonomy_set` / `autonomy_gate`",
    ].join("\n"),
    vaultNotes: [
      {
        relPath: "RICK/Autonomy/Levels/ladder.md",
        content: levelsVaultNote(),
      },
    ],
  };
}

export async function autonomyRecommend(opts: {
  task: string;
}): Promise<AutonomyPipelineResult> {
  await phaseGate();
  if (!opts.task.trim()) throw new Error("autonomy_recommend needs task.");
  const recommendation = recommendLevel({ task: opts.task });
  const decision = await appendDecision({
    id: `ad_${Date.now().toString(36)}`,
    kind: "recommend",
    level: recommendation.recommendedLevel,
    summary: `recommend L${recommendation.recommendedLevel} for ${recommendation.actionKind}`,
    createdAt: recommendation.createdAt,
  });
  return {
    text: [
      `Autonomy recommend → L${recommendation.recommendedLevel} (${recommendation.recommendedName})`,
      `actionKind=${recommendation.actionKind}`,
      `escalateImportant=${recommendation.escalateImportant}`,
      `decision_id=${decision.id}`,
      "",
      "Rationale:",
      ...recommendation.rationale.map((r) => `- ${r}`),
      "",
      "Next: `autonomy_set` / `autonomy_gate`",
    ].join("\n"),
    recommendation,
    vaultNotes: [
      {
        relPath: `RICK/Autonomy/Decisions/${decision.createdAt.slice(0, 10)}-${decision.id}.md`,
        content: decisionToVaultNote(decision),
      },
    ],
  };
}

export async function autonomySet(opts: {
  level: number;
  approved?: boolean;
}): Promise<AutonomyPipelineResult> {
  await phaseGate();
  const level = parseLevel(opts.level);
  if (level == null) throw new Error("autonomy_set needs level 0..5.");
  if (level >= 4 && opts.approved !== true) {
    return {
      text: [
        `Autonomy set blocked: L${level} (${levelName(level)}) needs Michael approved=true.`,
        "L4 Bounded and L5 Autonomous business operator are high-trust — fail closed until approved.",
        "Pass approved=true after Michael confirms.",
      ].join("\n"),
    };
  }
  await setCurrentLevel(level);
  const def = levelDef(level);
  const decision = await appendDecision({
    id: `ad_${Date.now().toString(36)}`,
    kind: "set_level",
    level,
    summary: `set operating level to L${level} (${def.name})`,
    createdAt: new Date().toISOString(),
  });
  return {
    text: [
      `Autonomy set → L${level} (${def.name})`,
      def.summary,
      `escalateImportant=${def.escalateImportant}`,
      `decision_id=${decision.id}`,
      "",
      "May:",
      ...def.may.map((m) => `- ${m}`),
      "",
      "Forbidden:",
      ...def.forbidden.map((f) => `- ${f}`),
    ].join("\n"),
    vaultNotes: [
      {
        relPath: `RICK/Autonomy/Decisions/${decision.createdAt.slice(0, 10)}-${decision.id}.md`,
        content: decisionToVaultNote(decision),
      },
    ],
  };
}

export async function autonomyGate(opts: {
  action: string;
}): Promise<AutonomyPipelineResult> {
  await phaseGate();
  if (!opts.action.trim()) throw new Error("autonomy_gate needs action.");
  const currentLevel = await getCurrentLevel();
  const result = gateAction({ action: opts.action, currentLevel });
  const decision = await appendDecision({
    id: `ad_${Date.now().toString(36)}`,
    kind: "gate",
    level: currentLevel,
    summary: `gate ${result.actionKind} allowed=${result.allowed} escalate=${result.requiresEscalation}`,
    createdAt: result.createdAt,
  });
  return {
    text: [
      `Autonomy gate → ${result.allowed ? "ALLOW" : "DENY"}`,
      `actionKind=${result.actionKind} current=L${currentLevel} (${levelName(currentLevel)})`,
      `requiresEscalation=${result.requiresEscalation}`,
      `reason=${result.reason}`,
      `decision_id=${decision.id}`,
      "",
      result.requiresEscalation
        ? "Next: `autonomy_escalate` (important decisions never silent)."
        : "Next: `autonomy_status` / proceed within charter.",
    ].join("\n"),
    gate: result,
    vaultNotes: [
      {
        relPath: `RICK/Autonomy/Decisions/${decision.createdAt.slice(0, 10)}-${decision.id}.md`,
        content: decisionToVaultNote(decision),
      },
    ],
  };
}

export async function autonomyEscalate(opts: {
  action: string;
  reason?: string;
}): Promise<AutonomyPipelineResult> {
  await phaseGate();
  if (!opts.action.trim()) throw new Error("autonomy_escalate needs action.");
  const currentLevel = await getCurrentLevel();
  const gated = gateAction({ action: opts.action, currentLevel });
  const esc = await appendEscalation({
    id: `ae_${Date.now().toString(36)}`,
    action: opts.action.trim(),
    actionKind: gated.actionKind,
    fromLevel: currentLevel,
    reason:
      opts.reason?.trim() ||
      gated.reason ||
      "Important decision — escalate to Michael.",
    status: "open",
    createdAt: new Date().toISOString(),
  });
  await appendDecision({
    id: `ad_${Date.now().toString(36)}`,
    kind: "escalate",
    level: currentLevel,
    summary: `escalate ${esc.actionKind}: ${esc.action.slice(0, 80)}`,
    createdAt: esc.createdAt,
  });
  return {
    text: [
      "Autonomy escalate → OPEN (await Michael)",
      `id=${esc.id}`,
      `actionKind=${esc.actionKind} from=L${currentLevel} (${levelName(currentLevel)})`,
      `reason=${esc.reason}`,
      "",
      "L5 Autonomous business operator still escalates important decisions.",
      "Do not proceed until Michael resolves.",
    ].join("\n"),
    gate: gated,
    vaultNotes: [
      {
        relPath: `RICK/Autonomy/Escalations/${esc.createdAt.slice(0, 10)}-${esc.id}.md`,
        content: escalationToVaultNote(esc),
      },
    ],
  };
}

export async function autonomyPolicy(): Promise<AutonomyPipelineResult> {
  await phaseGate();
  return {
    text: [
      "Phase 13 autonomy policies",
      "",
      ...AUTONOMY_POLICIES.flatMap((p) => [
        `## ${p.title} (\`${p.id}\`)`,
        ...p.rules.map((r) => `- ${r}`),
        "",
      ]),
      "STRAY: Phase 14–15 learn/command-center dumps / forever-lock / factory dumps.",
    ].join("\n"),
    vaultNotes: [
      {
        relPath: "RICK/Autonomy/Policies/operating-policies.md",
        content: policiesToVaultNote(),
      },
    ],
  };
}

export async function autonomySyncVault(): Promise<AutonomyPipelineResult> {
  await phaseGate();
  const decisions = await listDecisions();
  const escalations = await listEscalations();
  const vaultNotes: Array<{ relPath: string; content: string }> = [
    {
      relPath: "RICK/Autonomy/Levels/ladder.md",
      content: levelsVaultNote(),
    },
    {
      relPath: "RICK/Autonomy/Policies/operating-policies.md",
      content: policiesToVaultNote(),
    },
    {
      relPath: "RICK/Autonomy/Decisions/index.md",
      content: decisionsIndexVaultNote(decisions),
    },
  ];
  if (escalations[0]) {
    vaultNotes.push({
      relPath: `RICK/Autonomy/Escalations/${escalations[0].createdAt.slice(0, 10)}-${escalations[0].id}.md`,
      content: escalationToVaultNote(escalations[0]),
    });
  }
  return {
    text: [
      "Autonomy vault sync proposals ready (propose → approve → apply):",
      ...vaultNotes.map((v) => `- ${v.relPath}`),
      "",
      "Results land in shared vault — Cloud Rick ↔ Local Rick.",
    ].join("\n"),
    vaultNotes,
  };
}

export async function autonomyStatus(opts?: {
  detail?: boolean;
}): Promise<AutonomyPipelineResult> {
  await phaseGate();
  const store = await getAutonomyStore();
  const snapshot: AutonomySnapshot = {
    currentLevel: store.currentLevel,
    currentName: levelName(store.currentLevel),
    decisionCount: store.decisions.length,
    escalationOpenCount: store.escalations.filter((e) => e.status === "open")
      .length,
    escalateImportantAtL5: true,
    levels: AUTONOMY_LEVELS,
    lastDecisionAt: store.decisions[0]?.createdAt,
  };
  const lines = [
    "Phase 13 — Autonomy System status",
    `current=L${snapshot.currentLevel} (${snapshot.currentName})`,
    `decisions=${snapshot.decisionCount} openEscalations=${snapshot.escalationOpenCount}`,
    `escalateImportantAtL5=${snapshot.escalateImportantAtL5}`,
    `lastDecisionAt=${snapshot.lastDecisionAt ?? "(none)"}`,
    "",
    "Tools: autonomy_levels · autonomy_recommend · autonomy_set · autonomy_gate · autonomy_escalate · autonomy_policy · autonomy_sync_vault · autonomy_status",
  ];
  if (opts?.detail) {
    lines.push("", "Recent decisions:");
    for (const d of store.decisions.slice(0, 5)) {
      lines.push(`- ${d.createdAt} · ${d.kind} · L${d.level} · ${d.summary}`);
    }
    lines.push("", "Open escalations:");
    const open = store.escalations
      .filter((e) => e.status === "open")
      .slice(0, 5);
    if (open.length === 0) lines.push("- (none)");
    for (const e of open) {
      lines.push(`- ${e.createdAt} · ${e.actionKind} · ${e.action}`);
    }
  }
  return { text: lines.join("\n"), snapshot };
}
