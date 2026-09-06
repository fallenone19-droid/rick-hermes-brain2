import type {
  HybridClassification,
  HybridDecision,
  HybridDestination,
  HybridPolicy,
  HybridSignal,
} from "@/lib/rick-hybrid/types";

export const HYBRID_POLICIES: HybridPolicy[] = [
  {
    id: "pol_private_local",
    title: "Private → local",
    rules: [
      "PII / secrets / personal / confidential tasks prefer local.",
      "Never invent that cloud was used for private work.",
    ],
  },
  {
    id: "pol_cheap_offline_local",
    title: "Cheap / offline → local",
    rules: [
      "Status, checklists, and low-cost turns prefer local.",
      "Explicit offline / air-gap asks stay local.",
    ],
  },
  {
    id: "pol_powerful_specialized_cloud",
    title: "Powerful / specialized → cloud",
    rules: [
      "Deep research, heavy coding, specialized vision/craft prefer cloud.",
      "Still hand off to Phase 11 Model Manager — never permanently tied.",
    ],
  },
  {
    id: "pol_shared_vault",
    title: "Results land in shared vault",
    rules: [
      "Hybrid decisions propose notes under RICK/Hybrid/.",
      "Vault writes stay propose → approve → apply.",
      "Cloud Rick and Local Rick share the same vault.",
    ],
  },
];

const PRIVATE_RE =
  /\b(private|pii|secret|password|credential|confidential|personal data|ssn|api[_ ]?key)\b/i;
const CHEAP_RE =
  /\b(cheap|low[- ]?cost|status|checklist|quick|fast status|progress update)\b/i;
const OFFLINE_RE =
  /\b(offline|air[- ]?gap|no[- ]?network|disconnected|local only)\b/i;
const POWERFUL_RE =
  /\b(powerful|deep research|complex|long analysis|heavy|thorough|multi[- ]?hop)\b/i;
const SPECIALIZED_RE =
  /\b(specialized|vision|finetune|code review|architecture|deploy plan|craft writing)\b/i;

export function classifyTask(opts: {
  task: string;
  intentKind?: string;
}): HybridClassification {
  const task = opts.task.trim() || "(empty task)";
  const signals: HybridSignal[] = [];
  if (PRIVATE_RE.test(task)) signals.push("private");
  if (CHEAP_RE.test(task) || opts.intentKind === "status") signals.push("cheap");
  if (OFFLINE_RE.test(task)) signals.push("offline");
  if (POWERFUL_RE.test(task)) signals.push("powerful");
  if (SPECIALIZED_RE.test(task) || opts.intentKind === "command") {
    signals.push("specialized");
  }
  if (opts.intentKind === "brainstorm" || opts.intentKind === "plan") {
    if (!signals.includes("powerful")) signals.push("powerful");
  }
  if (signals.length === 0) signals.push("cheap");

  const primarySignal = pickPrimary(signals);
  const destination = destinationFor(primarySignal);
  const confidence =
    signals.length >= 2 ? "high" : signals.length === 1 ? "medium" : "low";

  return {
    task,
    signals,
    primarySignal,
    destination,
    confidence,
    rationale: [
      `primary=${primarySignal} → destination=${destination}`,
      `signals=${signals.join("|")}`,
      "Results land in shared vault (Cloud Rick ↔ Local Rick).",
      "Model pick deferred to Phase 11 Model Manager after destination.",
    ],
    resultsLandInSharedVault: true,
    createdAt: new Date().toISOString(),
  };
}

function pickPrimary(signals: HybridSignal[]): HybridSignal {
  const priority: HybridSignal[] = [
    "private",
    "offline",
    "specialized",
    "powerful",
    "cheap",
  ];
  for (const p of priority) {
    if (signals.includes(p)) return p;
  }
  return "cheap";
}

function destinationFor(signal: HybridSignal): HybridDestination {
  if (signal === "private" || signal === "cheap" || signal === "offline") {
    return "local";
  }
  return "cloud";
}

export function decisionToVaultNote(decision: HybridDecision): string {
  const c = decision.classification;
  return [
    "---",
    "title: RICK/Hybrid/Decisions/latest",
    "authority: phase-12",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Hybrid routing decision",
    "",
    `- id: \`${decision.id}\``,
    `- task: ${c.task}`,
    `- primarySignal: ${c.primarySignal}`,
    `- destination: **${c.destination}**`,
    `- signals: ${c.signals.join(", ")}`,
    `- confidence: ${c.confidence}`,
    `- model: ${decision.model ?? "(pending)"} (\`${decision.modelId ?? ""}\`)`,
    `- lane: ${decision.lane ?? "(pending)"}`,
    `- neverPermanentlyTied: true`,
    `- resultsLandInSharedVault: true`,
    "",
    "## Rationale",
    ...c.rationale.map((r) => `- ${r}`),
    "",
  ].join("\n");
}

export function policiesToVaultNote(): string {
  return [
    "---",
    "title: RICK/Hybrid/Policies",
    "authority: phase-12",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Hybrid routing policies",
    "",
    ...HYBRID_POLICIES.flatMap((p) => [
      `## ${p.title}`,
      `id: \`${p.id}\``,
      ...p.rules.map((r) => `- ${r}`),
      "",
    ]),
  ].join("\n");
}

export function routesIndexVaultNote(decisions: HybridDecision[]): string {
  return [
    "---",
    "title: RICK/Hybrid/Routes",
    "authority: phase-12",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Recent hybrid routes",
    "",
    ...decisions.slice(0, 10).map(
      (d) =>
        `- ${d.createdAt} → **${d.classification.destination}** (${d.classification.primarySignal}) · ${d.model ?? "?"} · \`${d.id}\``,
    ),
    decisions.length === 0 ? "- (none yet)" : "",
    "",
  ].join("\n");
}
