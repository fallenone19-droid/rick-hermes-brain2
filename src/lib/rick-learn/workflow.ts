import type {
  LearnDomain,
  LearnLesson,
  LearnMeasurement,
  LearnNextAction,
  LearnOutcome,
  LearnPolicy,
  LearnRecord,
  LearnStrategy,
} from "@/lib/rick-learn/types";

export const LEARN_DOMAINS: LearnDomain[] = [
  "etsy",
  "youtube",
  "books",
  "apps",
  "businesses",
];

export const LEARN_POLICIES: LearnPolicy[] = [
  {
    id: "pol_closed_loop",
    title: "Closed learn loop",
    rules: [
      "AI → action → result → measure → learn → update strategy → next action.",
      "Every measured cycle should produce a lesson and a strategy touch.",
      "Next actions must cite the current strategy version.",
    ],
  },
  {
    id: "pol_no_invented_metrics",
    title: "Never invent metrics",
    rules: [
      "Only score from stated metrics Michael or the record provides.",
      "Unknown outcome stays unknown — never fabricate RPM, revenue, or accuracy.",
      "Mark confidence low when evidence is thin.",
    ],
  },
  {
    id: "pol_domain_coverage",
    title: "Apply across domains",
    rules: [
      "Supported domains: etsy, youtube, books, apps, businesses.",
      "Same loop shape for every domain; domain-specific principles live in strategy notes.",
    ],
  },
  {
    id: "pol_shared_vault",
    title: "Shared vault landing",
    rules: [
      "Cycles, lessons, and strategies propose notes under RICK/Learn/.",
      "Vault writes stay propose → approve → apply.",
      "Cloud Rick ↔ Local Rick share the same vault.",
    ],
  },
];

export function parseDomain(raw: string | undefined): LearnDomain | null {
  const d = (raw ?? "").trim().toLowerCase();
  return (LEARN_DOMAINS as string[]).includes(d) ? (d as LearnDomain) : null;
}

export function inferOutcome(opts: {
  result: string;
  outcome?: string;
}): LearnOutcome {
  if (opts.outcome) {
    const o = opts.outcome.trim().toLowerCase();
    if (o === "success" || o === "partial" || o === "fail" || o === "unknown") {
      return o;
    }
  }
  const t = opts.result.toLowerCase();
  if (/\b(success|worked|improved|up|hit|won)\b/.test(t)) return "success";
  if (/\b(partial|mixed|some|flat)\b/.test(t)) return "partial";
  if (/\b(fail|failed|down|miss|worse|error)\b/.test(t)) return "fail";
  return "unknown";
}

export function scoreOutcome(outcome: LearnOutcome): number {
  switch (outcome) {
    case "success":
      return 1;
    case "partial":
      return 0.5;
    case "fail":
      return 0;
    default:
      return 0.25;
  }
}

export function measureRecord(record: LearnRecord): LearnMeasurement {
  const outcome = record.outcome ?? inferOutcome({ result: record.result });
  const score = scoreOutcome(outcome);
  return {
    id: `lm_${Date.now().toString(36)}`,
    recordId: record.id,
    domain: record.domain,
    outcome,
    score,
    notes: [
      `Measured from stated outcome/result only — inventedMetrics=false.`,
      `outcome=${outcome} score=${score}`,
      record.metrics
        ? `stated metrics: ${JSON.stringify(record.metrics)}`
        : "no numeric metrics stated — confidence stays cautious",
    ],
    inventedMetrics: false,
    createdAt: new Date().toISOString(),
  };
}

export function extractLesson(opts: {
  measurement: LearnMeasurement;
  record: LearnRecord;
}): LearnLesson {
  const { measurement, record } = opts;
  let lesson = "";
  if (measurement.outcome === "success") {
    lesson = `Keep doing: ${record.action} — it moved ${record.domain} positively.`;
  } else if (measurement.outcome === "partial") {
    lesson = `Tighten: ${record.action} showed mixed ${record.domain} results — keep what worked, cut the rest.`;
  } else if (measurement.outcome === "fail") {
    lesson = `Stop or redesign: ${record.action} failed for ${record.domain} — do not repeat unchanged.`;
  } else {
    lesson = `Gather evidence: ${record.action} on ${record.domain} lacks a clear measured outcome.`;
  }
  return {
    id: `ll_${Date.now().toString(36)}`,
    domain: record.domain,
    measurementId: measurement.id,
    lesson,
    appliesTo: [record.domain, "next_action", "strategy"],
    createdAt: new Date().toISOString(),
  };
}

export function updateStrategy(opts: {
  domain: LearnDomain;
  previous?: LearnStrategy;
  lesson: LearnLesson;
}): LearnStrategy {
  const principles = [
    ...(opts.previous?.principles ?? []).slice(0, 6),
    opts.lesson.lesson,
  ].slice(-8);
  return {
    domain: opts.domain,
    version: (opts.previous?.version ?? 0) + 1,
    principles,
    nextFocus: opts.lesson.lesson,
    updatedAt: new Date().toISOString(),
    sourceLessonIds: [
      opts.lesson.id,
      ...(opts.previous?.sourceLessonIds ?? []),
    ].slice(0, 20),
  };
}

export function proposeNextAction(opts: {
  strategy: LearnStrategy;
}): LearnNextAction {
  const focus = opts.strategy.nextFocus;
  return {
    domain: opts.strategy.domain,
    action: `Apply strategy v${opts.strategy.version} on ${opts.strategy.domain}: ${focus}`,
    rationale: [
      `Strategy v${opts.strategy.version} nextFocus drives the next move.`,
      "Closed loop: measure the next result before another strategy bump.",
      "Never invent metrics — only state what will be measured.",
    ],
    strategyVersion: opts.strategy.version,
    createdAt: new Date().toISOString(),
  };
}

export function recordVaultNote(record: LearnRecord): string {
  return [
    "---",
    "title: RICK/Learn/Cycles/latest",
    "authority: phase-14",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Learn cycle record",
    "",
    `- id: \`${record.id}\``,
    `- domain: **${record.domain}**`,
    `- action: ${record.action}`,
    `- result: ${record.result}`,
    `- outcome: ${record.outcome ?? "unknown"}`,
    `- confidence: ${record.confidence}`,
    `- inventedMetrics: false`,
    `- at: ${record.createdAt}`,
    "",
  ].join("\n");
}

export function lessonVaultNote(lesson: LearnLesson): string {
  return [
    "---",
    "title: RICK/Learn/Lessons/latest",
    "authority: phase-14",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Learn lesson",
    "",
    `- id: \`${lesson.id}\``,
    `- domain: **${lesson.domain}**`,
    `- measurement: \`${lesson.measurementId}\``,
    `- lesson: ${lesson.lesson}`,
    `- appliesTo: ${lesson.appliesTo.join(", ")}`,
    `- at: ${lesson.createdAt}`,
    "",
  ].join("\n");
}

export function strategyVaultNote(strategy: LearnStrategy): string {
  return [
    "---",
    "title: RICK/Learn/Strategies/" + strategy.domain,
    "authority: phase-14",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    `# Strategy — ${strategy.domain} v${strategy.version}`,
    "",
    `- nextFocus: ${strategy.nextFocus}`,
    `- updatedAt: ${strategy.updatedAt}`,
    "",
    "## Principles",
    ...strategy.principles.map((p) => `- ${p}`),
    "",
    "## Source lessons",
    ...strategy.sourceLessonIds.map((id) => `- \`${id}\``),
    "",
  ].join("\n");
}

export function policiesVaultNote(): string {
  return [
    "---",
    "title: RICK/Learn/Policies",
    "authority: phase-14",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Learn policies",
    "",
    ...LEARN_POLICIES.flatMap((p) => [
      `## ${p.title}`,
      `id: \`${p.id}\``,
      ...p.rules.map((r) => `- ${r}`),
      "",
    ]),
  ].join("\n");
}

export function cyclesIndexVaultNote(records: LearnRecord[]): string {
  return [
    "---",
    "title: RICK/Learn/Cycles",
    "authority: phase-14",
    `updated: ${new Date().toISOString().slice(0, 10)}`,
    "---",
    "",
    "# Recent learn cycles",
    "",
    ...records.slice(0, 10).map(
      (r) =>
        `- ${r.createdAt} · **${r.domain}** · ${r.outcome ?? "unknown"} · ${r.action.slice(0, 80)} · \`${r.id}\``,
    ),
    records.length === 0 ? "- (none yet)" : "",
    "",
  ].join("\n");
}
