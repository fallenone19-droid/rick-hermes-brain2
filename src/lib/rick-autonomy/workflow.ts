import type {
  AutonomyActionKind,
  AutonomyDecision,
  AutonomyEscalation,
  AutonomyGateResult,
  AutonomyLevelDef,
  AutonomyLevelId,
  AutonomyLevelName,
  AutonomyPolicy,
  AutonomyRecommendation,
} from "@/lib/rick-autonomy/types";

export const AUTONOMY_LEVELS: AutonomyLevelDef[] = [
  {
    level: 0,
    name: "Advisor",
    summary: "Recommend only — no execution.",
    may: ["advise", "compare options", "challenge weak plans"],
    forbidden: [
      "execute actions",
      "write vault without approval",
      "publish / spend / deploy",
    ],
    escalateImportant: false,
  },
  {
    level: 1,
    name: "Assisted",
    summary: "Draft + propose; wait for Michael go.",
    may: ["draft", "propose patches", "prepare vault proposals"],
    forbidden: ["act before go", "publish / spend / deploy / secrets"],
    escalateImportant: false,
  },
  {
    level: 2,
    name: "Execute",
    summary: "Run reversible scoped actions inside charter.",
    may: ["reversible local ops", "apply approved proposals"],
    forbidden: ["consequential without approval", "spend / deploy / secrets"],
    escalateImportant: true,
  },
  {
    level: 3,
    name: "Supervised",
    summary: "Execute with logging; Michael spot-checks.",
    may: ["scoped execution", "self-verify", "log decisions to vault"],
    forbidden: ["expand scope silently", "spend / deploy / secrets"],
    escalateImportant: true,
  },
  {
    level: 4,
    name: "Bounded",
    summary: "Operate inside hard fences without per-step go.",
    may: ["multi-step bounded loops", "business prep inside charter"],
    forbidden: ["cross hard fences", "unsupervised spend/deploy"],
    escalateImportant: true,
  },
  {
    level: 5,
    name: "Autonomous business operator",
    summary:
      "Run business loops; always escalate important decisions to Michael.",
    may: ["bounded business loops", "monitor → improve cycles"],
    forbidden: [
      "silent spend",
      "silent production deploy",
      "secrets in chat",
      "invented revenue",
    ],
    escalateImportant: true,
  },
];

export const AUTONOMY_POLICIES: AutonomyPolicy[] = [
  {
    id: "pol_levels_ladder",
    title: "Levels 0→5 ladder",
    rules: [
      "0 Advisor → 1 Assisted → 2 Execute → 3 Supervised → 4 Bounded → 5 Autonomous business operator.",
      "Default operating level starts at 0 (Advisor) until Michael raises it.",
      "Raising to L4–L5 requires explicit Michael approval on autonomy_set.",
    ],
  },
  {
    id: "pol_escalate_important",
    title: "Escalate important decisions",
    rules: [
      "Important = spend, publish, deploy, secrets, legal, forever-lock, merge/push policy.",
      "At L2+ these require escalation; at L5 they always escalate — never silent.",
      "Escalations land as vault proposals under RICK/Autonomy/Escalations/.",
    ],
  },
  {
    id: "pol_shared_vault",
    title: "Shared vault landing",
    rules: [
      "Autonomy decisions/escalations propose notes under RICK/Autonomy/.",
      "Vault writes stay propose → approve → apply.",
      "Cloud Rick ↔ Local Rick share the same vault.",
    ],
  },
  {
    id: "pol_hybrid_models",
    title: "Hybrid + Model Manager underneath",
    rules: [
      "Execution destination still uses Phase 12 Hybrid when routing local vs cloud.",
      "Model pick still uses Phase 11 Model Manager — never permanently tied.",
    ],
  },
];

const IMPORTANT_KINDS: AutonomyActionKind[] = [
  "consequential",
  "publish",
  "spend",
  "secrets",
  "deploy",
];

const SPEND_RE =
  /\b(spend|pay|purchase|buy|charge|invoice|budget|\$|usd|billing)\b/i;
const PUBLISH_RE =
  /\b(publish|post publicly|go live|release to store|list on etsy|ship to youtube)\b/i;
const DEPLOY_RE =
  /\b(deploy|production|prod push|kill gateway|merge to main|force push)\b/i;
const SECRETS_RE =
  /\b(secret|api[_ ]?key|password|credential|token|private key)\b/i;
const BUSINESS_RE =
  /\b(business loop|etsy improve|monitor revenue|opportunity cycle|autonomous operator)\b/i;
const EXECUTE_RE =
  /\b(execute|run|apply patch|write file|fix|implement)\b/i;
const DRAFT_RE = /\b(draft|propose|plan|outline|prepare)\b/i;

export function levelName(level: AutonomyLevelId): AutonomyLevelName {
  return AUTONOMY_LEVELS[level]?.name ?? "Advisor";
}

export function levelDef(level: AutonomyLevelId): AutonomyLevelDef {
  return AUTONOMY_LEVELS[level] ?? AUTONOMY_LEVELS[0];
}

export function classifyActionKind(action: string): AutonomyActionKind {
  const t = action.trim();
  if (SECRETS_RE.test(t)) return "secrets";
  if (SPEND_RE.test(t)) return "spend";
  if (DEPLOY_RE.test(t)) return "deploy";
  if (PUBLISH_RE.test(t)) return "publish";
  if (BUSINESS_RE.test(t)) return "business_loop";
  if (/\b(consequential|irreversible|delete prod|drop database)\b/i.test(t)) {
    return "consequential";
  }
  if (EXECUTE_RE.test(t)) return "reversible_local";
  if (DRAFT_RE.test(t)) return "draft";
  return "advise";
}

export function isImportantKind(kind: AutonomyActionKind): boolean {
  return IMPORTANT_KINDS.includes(kind);
}

export function recommendLevel(opts: {
  task: string;
}): AutonomyRecommendation {
  const task = opts.task.trim() || "(empty task)";
  const actionKind = classifyActionKind(task);
  let recommendedLevel: AutonomyLevelId = 0;

  switch (actionKind) {
    case "advise":
      recommendedLevel = 0;
      break;
    case "draft":
      recommendedLevel = 1;
      break;
    case "reversible_local":
      recommendedLevel = 2;
      break;
    case "business_loop":
      recommendedLevel = 5;
      break;
    case "consequential":
    case "publish":
    case "spend":
    case "secrets":
    case "deploy":
      recommendedLevel = 3;
      break;
    default:
      recommendedLevel = 0;
  }

  const escalateImportant = isImportantKind(actionKind);
  return {
    task,
    recommendedLevel,
    recommendedName: levelName(recommendedLevel),
    actionKind,
    rationale: [
      `actionKind=${actionKind} → recommended L${recommendedLevel} (${levelName(recommendedLevel)})`,
      escalateImportant
        ? "Important decision class — escalate to Michael; never silent."
        : "Non-important class — still respect current operating level gate.",
      "L5 Autonomous business operator must escalate important decisions.",
      "Hybrid + Model Manager remain underneath for destination/model pick.",
    ],
    escalateImportant,
    createdAt: new Date().toISOString(),
  };
}

export function gateAction(opts: {
  action: string;
  currentLevel: AutonomyLevelId;
}): AutonomyGateResult {
  const action = opts.action.trim() || "(empty action)";
  const actionKind = classifyActionKind(action);
  const important = isImportantKind(actionKind);
  const level = opts.currentLevel;
  let allowed = false;
  let requiresEscalation = false;
  let reason = "";

  if (important) {
    requiresEscalation = true;
    allowed = false;
    reason = `Important action (${actionKind}) always escalates — even at L5.`;
  } else if (actionKind === "advise") {
    allowed = level >= 0;
    reason = "Advise allowed at all levels.";
  } else if (actionKind === "draft") {
    allowed = level >= 1;
    reason = allowed
      ? "Draft/propose allowed at L1+."
      : "Need L1 Assisted or higher to draft/propose.";
  } else if (actionKind === "reversible_local") {
    allowed = level >= 2;
    reason = allowed
      ? "Reversible local execute allowed at L2+."
      : "Need L2 Execute or higher.";
  } else if (actionKind === "business_loop") {
    allowed = level >= 4;
    requiresEscalation = level < 5;
    reason = allowed
      ? level >= 5
        ? "Business loop allowed at L5; still escalate important decisions."
        : "Bounded business prep allowed at L4; escalate before real operator loops."
      : "Need L4 Bounded or L5 Autonomous business operator.";
  } else {
    allowed = false;
    requiresEscalation = true;
    reason = "Unknown/unsafe action — fail closed and escalate.";
  }

  return {
    action,
    actionKind,
    currentLevel: level,
    allowed,
    requiresEscalation,
    reason,
    createdAt: new Date().toISOString(),
  };
}

export function levelsVaultNote(): string {
  return [
    "---",
    "title: RICK/Autonomy/Levels",
    "authority: phase-13",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Autonomy levels (0→5)",
    "",
    ...AUTONOMY_LEVELS.flatMap((l) => [
      `## L${l.level} — ${l.name}`,
      l.summary,
      "May:",
      ...l.may.map((m) => `- ${m}`),
      "Forbidden:",
      ...l.forbidden.map((f) => `- ${f}`),
      `escalateImportant: ${l.escalateImportant}`,
      "",
    ]),
  ].join("\n");
}

export function policiesToVaultNote(): string {
  return [
    "---",
    "title: RICK/Autonomy/Policies",
    "authority: phase-13",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Autonomy policies",
    "",
    ...AUTONOMY_POLICIES.flatMap((p) => [
      `## ${p.title}`,
      `id: \`${p.id}\``,
      ...p.rules.map((r) => `- ${r}`),
      "",
    ]),
  ].join("\n");
}

export function decisionToVaultNote(decision: AutonomyDecision): string {
  return [
    "---",
    "title: RICK/Autonomy/Decisions/latest",
    "authority: phase-13",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Autonomy decision",
    "",
    `- id: \`${decision.id}\``,
    `- kind: ${decision.kind}`,
    `- level: **L${decision.level} (${levelName(decision.level)})**`,
    `- summary: ${decision.summary}`,
    `- at: ${decision.createdAt}`,
    "",
  ].join("\n");
}

export function escalationToVaultNote(esc: AutonomyEscalation): string {
  return [
    "---",
    "title: RICK/Autonomy/Escalations/latest",
    "authority: phase-13",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Autonomy escalation",
    "",
    `- id: \`${esc.id}\``,
    `- action: ${esc.action}`,
    `- actionKind: ${esc.actionKind}`,
    `- fromLevel: L${esc.fromLevel} (${levelName(esc.fromLevel)})`,
    `- status: **${esc.status}**`,
    `- reason: ${esc.reason}`,
    `- at: ${esc.createdAt}`,
    "",
    "Michael must resolve before Rick proceeds.",
    "",
  ].join("\n");
}

export function decisionsIndexVaultNote(
  decisions: AutonomyDecision[],
): string {
  return [
    "---",
    "title: RICK/Autonomy/Decisions",
    "authority: phase-13",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Recent autonomy decisions",
    "",
    ...decisions.slice(0, 10).map(
      (d) =>
        `- ${d.createdAt} · ${d.kind} · L${d.level} · ${d.summary} · \`${d.id}\``,
    ),
    decisions.length === 0 ? "- (none yet)" : "",
    "",
  ].join("\n");
}
