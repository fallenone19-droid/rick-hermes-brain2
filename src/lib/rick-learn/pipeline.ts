import type {
  LearnDomain,
  LearnSnapshot,
} from "@/lib/rick-learn/types";
import {
  appendLesson,
  appendMeasurement,
  appendRecord,
  getLearnStore,
  getStrategy,
  listLessons,
  listMeasurements,
  listRecords,
  listStrategies,
  upsertStrategy,
} from "@/lib/rick-learn/store";
import {
  LEARN_DOMAINS,
  LEARN_POLICIES,
  cyclesIndexVaultNote,
  extractLesson,
  inferOutcome,
  lessonVaultNote,
  measureRecord,
  parseDomain,
  policiesVaultNote,
  proposeNextAction,
  recordVaultNote,
  strategyVaultNote,
  updateStrategy,
} from "@/lib/rick-learn/workflow";
import { assertPhaseAllowed } from "@/lib/rick-core/foundation-gate";

export type LearnPipelineResult = {
  text: string;
  record?: Awaited<ReturnType<typeof appendRecord>>;
  measurement?: Awaited<ReturnType<typeof appendMeasurement>>;
  lesson?: Awaited<ReturnType<typeof appendLesson>>;
  strategy?: Awaited<ReturnType<typeof upsertStrategy>>;
  next?: ReturnType<typeof proposeNextAction>;
  snapshot?: LearnSnapshot;
  vaultNotes?: Array<{ relPath: string; content: string }>;
};

async function phaseGate(): Promise<void> {
  await assertPhaseAllowed(14);
}

export async function learnRecord(opts: {
  domain: string;
  action: string;
  result: string;
  outcome?: string;
  metricsJson?: string;
}): Promise<LearnPipelineResult> {
  await phaseGate();
  const domain = parseDomain(opts.domain);
  if (!domain) {
    throw new Error(
      `learn_record needs domain one of: ${LEARN_DOMAINS.join(", ")}`,
    );
  }
  if (!opts.action.trim()) throw new Error("learn_record needs action.");
  if (!opts.result.trim()) throw new Error("learn_record needs result.");

  let metrics: Record<string, string | number> | undefined;
  if (opts.metricsJson?.trim()) {
    try {
      metrics = JSON.parse(opts.metricsJson) as Record<string, string | number>;
    } catch {
      throw new Error("learn_record metrics_json must be valid JSON object.");
    }
  }

  const outcome = inferOutcome({
    result: opts.result,
    outcome: opts.outcome,
  });
  const record = await appendRecord({
    id: `lr_${Date.now().toString(36)}`,
    domain,
    action: opts.action.trim(),
    result: opts.result.trim(),
    outcome,
    metrics,
    confidence: metrics ? "medium" : "low",
    inventedMetrics: false,
    createdAt: new Date().toISOString(),
  });

  return {
    text: [
      `Learn record → ${domain}`,
      `id=${record.id}`,
      `action=${record.action}`,
      `result=${record.result}`,
      `outcome=${record.outcome}`,
      `inventedMetrics=false confidence=${record.confidence}`,
      "",
      "Next: `learn_measure`",
    ].join("\n"),
    record,
    vaultNotes: [
      {
        relPath: `RICK/Learn/Cycles/${record.createdAt.slice(0, 10)}-${record.id}.md`,
        content: recordVaultNote(record),
      },
    ],
  };
}

export async function learnMeasure(opts: {
  recordId?: string;
}): Promise<LearnPipelineResult> {
  await phaseGate();
  const records = await listRecords();
  const record = opts.recordId
    ? records.find((r) => r.id === opts.recordId)
    : records[0];
  if (!record) throw new Error("learn_measure needs an existing learn record.");

  const measurement = await appendMeasurement(measureRecord(record));
  return {
    text: [
      `Learn measure → ${measurement.domain}`,
      `record=${measurement.recordId}`,
      `outcome=${measurement.outcome} score=${measurement.score}`,
      `inventedMetrics=false`,
      `measurement_id=${measurement.id}`,
      "",
      "Notes:",
      ...measurement.notes.map((n) => `- ${n}`),
      "",
      "Next: `learn_lesson`",
    ].join("\n"),
    measurement,
    vaultNotes: [
      {
        relPath: `RICK/Learn/Cycles/${measurement.createdAt.slice(0, 10)}-${measurement.id}-measure.md`,
        content: [
          "---",
          "title: RICK/Learn/Cycles/measure",
          "authority: phase-14",
          `updated: ${measurement.createdAt.slice(0, 10)}`,
          "---",
          "",
          "# Measurement",
          "",
          `- id: \`${measurement.id}\``,
          `- record: \`${measurement.recordId}\``,
          `- domain: **${measurement.domain}**`,
          `- outcome: ${measurement.outcome}`,
          `- score: ${measurement.score}`,
          `- inventedMetrics: false`,
          "",
          ...measurement.notes.map((n) => `- ${n}`),
          "",
        ].join("\n"),
      },
    ],
  };
}

export async function learnLesson(opts: {
  measurementId?: string;
}): Promise<LearnPipelineResult> {
  await phaseGate();
  const measurements = await listMeasurements();
  const records = await listRecords();
  const measurement = opts.measurementId
    ? measurements.find((m) => m.id === opts.measurementId)
    : measurements[0];
  if (!measurement) {
    throw new Error("learn_lesson needs an existing measurement.");
  }
  const record = records.find((r) => r.id === measurement.recordId);
  if (!record) {
    throw new Error("learn_lesson cannot find source record.");
  }
  const lesson = await appendLesson(extractLesson({ measurement, record }));
  return {
    text: [
      `Learn lesson → ${lesson.domain}`,
      `id=${lesson.id}`,
      `measurement=${lesson.measurementId}`,
      `lesson=${lesson.lesson}`,
      "",
      "Next: `learn_strategy`",
    ].join("\n"),
    lesson,
    vaultNotes: [
      {
        relPath: `RICK/Learn/Lessons/${lesson.createdAt.slice(0, 10)}-${lesson.id}.md`,
        content: lessonVaultNote(lesson),
      },
    ],
  };
}

export async function learnStrategy(opts: {
  domain?: string;
  lessonId?: string;
}): Promise<LearnPipelineResult> {
  await phaseGate();
  const lessons = await listLessons();
  const lesson = opts.lessonId
    ? lessons.find((l) => l.id === opts.lessonId)
    : opts.domain
      ? lessons.find((l) => l.domain === parseDomain(opts.domain))
      : lessons[0];
  if (!lesson) throw new Error("learn_strategy needs an existing lesson.");
  const domain = (parseDomain(opts.domain) ?? lesson.domain) as LearnDomain;
  const previous = await getStrategy(domain);
  const strategy = await upsertStrategy(
    updateStrategy({ domain, previous, lesson }),
  );
  return {
    text: [
      `Learn strategy → ${strategy.domain} v${strategy.version}`,
      `nextFocus=${strategy.nextFocus}`,
      `sourceLessons=${strategy.sourceLessonIds.length}`,
      "",
      "Principles:",
      ...strategy.principles.map((p) => `- ${p}`),
      "",
      "Next: `learn_next`",
    ].join("\n"),
    strategy,
    vaultNotes: [
      {
        relPath: `RICK/Learn/Strategies/${strategy.domain}.md`,
        content: strategyVaultNote(strategy),
      },
    ],
  };
}

export async function learnNext(opts: {
  domain?: string;
}): Promise<LearnPipelineResult> {
  await phaseGate();
  const domain =
    parseDomain(opts.domain) ??
    (await listStrategies())[0]?.domain ??
    null;
  if (!domain) {
    throw new Error("learn_next needs a domain with an existing strategy.");
  }
  const strategy = await getStrategy(domain);
  if (!strategy) {
    throw new Error(`learn_next: no strategy for domain ${domain}.`);
  }
  const next = proposeNextAction({ strategy });
  return {
    text: [
      `Learn next → ${next.domain}`,
      `strategyVersion=${next.strategyVersion}`,
      `action=${next.action}`,
      "",
      "Rationale:",
      ...next.rationale.map((r) => `- ${r}`),
      "",
      "Loop: record → measure → lesson → strategy → next.",
    ].join("\n"),
    next,
    vaultNotes: [
      {
        relPath: `RICK/Learn/Cycles/${next.createdAt.slice(0, 10)}-next-${domain}.md`,
        content: [
          "---",
          "title: RICK/Learn/Cycles/next",
          "authority: phase-14",
          `updated: ${next.createdAt.slice(0, 10)}`,
          "---",
          "",
          "# Next action",
          "",
          `- domain: **${next.domain}**`,
          `- strategyVersion: ${next.strategyVersion}`,
          `- action: ${next.action}`,
          "",
          ...next.rationale.map((r) => `- ${r}`),
          "",
        ].join("\n"),
      },
    ],
  };
}

export async function learnPolicy(): Promise<LearnPipelineResult> {
  await phaseGate();
  return {
    text: [
      "Phase 14 learn policies",
      "",
      ...LEARN_POLICIES.flatMap((p) => [
        `## ${p.title} (\`${p.id}\`)`,
        ...p.rules.map((r) => `- ${r}`),
        "",
      ]),
      "STRAY: Phase 15 command-center dumps / invented metrics / forever-lock / factory dumps.",
    ].join("\n"),
    vaultNotes: [
      {
        relPath: "RICK/Learn/Policies/operating-policies.md",
        content: policiesVaultNote(),
      },
    ],
  };
}

export async function learnSyncVault(): Promise<LearnPipelineResult> {
  await phaseGate();
  const records = await listRecords();
  const lessons = await listLessons();
  const strategies = await listStrategies();
  const vaultNotes: Array<{ relPath: string; content: string }> = [
    {
      relPath: "RICK/Learn/Policies/operating-policies.md",
      content: policiesVaultNote(),
    },
    {
      relPath: "RICK/Learn/Cycles/index.md",
      content: cyclesIndexVaultNote(records),
    },
  ];
  if (lessons[0]) {
    vaultNotes.push({
      relPath: `RICK/Learn/Lessons/${lessons[0].createdAt.slice(0, 10)}-${lessons[0].id}.md`,
      content: lessonVaultNote(lessons[0]),
    });
  }
  if (strategies[0]) {
    vaultNotes.push({
      relPath: `RICK/Learn/Strategies/${strategies[0].domain}.md`,
      content: strategyVaultNote(strategies[0]),
    });
  }
  return {
    text: [
      "Learn vault sync proposals ready (propose → approve → apply):",
      ...vaultNotes.map((v) => `- ${v.relPath}`),
      "",
      "Results land in shared vault — Cloud Rick ↔ Local Rick.",
    ].join("\n"),
    vaultNotes,
  };
}

export async function learnStatus(opts?: {
  detail?: boolean;
}): Promise<LearnPipelineResult> {
  await phaseGate();
  const store = await getLearnStore();
  const snapshot: LearnSnapshot = {
    recordCount: store.records.length,
    measurementCount: store.measurements.length,
    lessonCount: store.lessons.length,
    strategyCount: store.strategies.length,
    domains: LEARN_DOMAINS,
    inventedMetricsForbidden: true,
    lastRecordAt: store.records[0]?.createdAt,
  };
  const lines = [
    "Phase 14 — Learn from results status",
    `records=${snapshot.recordCount} measurements=${snapshot.measurementCount} lessons=${snapshot.lessonCount} strategies=${snapshot.strategyCount}`,
    `domains=${snapshot.domains.join(",")}`,
    `inventedMetricsForbidden=${snapshot.inventedMetricsForbidden}`,
    `lastRecordAt=${snapshot.lastRecordAt ?? "(none)"}`,
    "",
    "Tools: learn_record · learn_measure · learn_lesson · learn_strategy · learn_next · learn_policy · learn_sync_vault · learn_status",
    "Loop: AI → action → result → measure → learn → update strategy → next action",
  ];
  if (opts?.detail) {
    lines.push("", "Recent records:");
    for (const r of store.records.slice(0, 5)) {
      lines.push(
        `- ${r.createdAt} · ${r.domain} · ${r.outcome ?? "?"} · ${r.action.slice(0, 60)}`,
      );
    }
    lines.push("", "Strategies:");
    for (const s of store.strategies.slice(0, 5)) {
      lines.push(`- ${s.domain} v${s.version} · ${s.nextFocus.slice(0, 60)}`);
    }
  }
  return { text: lines.join("\n"), snapshot };
}
