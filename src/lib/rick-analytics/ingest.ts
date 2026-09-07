/**
 * Metric ingest + validation + corrections + conflicts.
 */
import { getMetricDefinition } from "./catalog";
import { emitAnalyticsEvent } from "./events";
import { newAnalyticsId } from "./ids";
import {
  listObservations,
  markProcessed,
  saveObservation,
  wasProcessed,
} from "./persistence";
import {
  SOURCE_PRIORITY,
  type MetricEntityType,
  type MetricObservation,
  type MetricQuality,
  type MetricSource,
  type QualityFlag,
} from "./types";

export type IngestInput = {
  metricName: string;
  entityType: MetricEntityType;
  entityId: string;
  /** omit or undefined → UNKNOWN; explicit null also UNKNOWN; 0 is real zero */
  value?: number | null;
  unknown?: boolean;
  unit?: string;
  periodStart?: string;
  periodEnd?: string;
  source: MetricSource;
  sourceRef?: string;
  quality?: MetricQuality;
  limitations?: string[];
  dimensions?: MetricObservation["dimensions"];
  idempotencyKey?: string;
  correctsId?: string;
};

export type IngestResult =
  | { ok: true; observation: MetricObservation; duplicate?: boolean }
  | { ok: false; error: string; code: string };

function qualityForSource(source: MetricSource): MetricQuality {
  if (source === "LIVE_PLATFORM_DATA") return "VERIFIED";
  if (source === "DERIVED") return "DERIVED";
  if (source === "ESTIMATE") return "ESTIMATED";
  if (source === "UNKNOWN") return "UNKNOWN";
  return "REPORTED";
}

export async function ingestMetric(input: IngestInput): Promise<IngestResult> {
  const def = getMetricDefinition(input.metricName);
  if (!def) {
    return { ok: false, error: `Unknown metric: ${input.metricName}`, code: "INVALID_METRIC" };
  }
  if (!def.allowedSourceTypes.includes(input.source)) {
    return {
      ok: false,
      error: `Source ${input.source} not allowed for ${input.metricName}`,
      code: "INVALID_SOURCE",
    };
  }

  // Value resolution: unknown flag or omitted → null (UNKNOWN)
  let value: number | null;
  if (input.unknown === true || input.value === null) {
    value = null;
  } else if (input.value === undefined) {
    value = null;
  } else {
    value = input.value;
  }

  if (value != null) {
    if (!Number.isFinite(value)) {
      return { ok: false, error: "Non-finite value", code: "INVALID_VALUE" };
    }
    if (!def.allowNegative && value < 0) {
      return {
        ok: false,
        error: `Negative not allowed for ${input.metricName}`,
        code: "INVALID_VALUE",
      };
    }
  }

  // Currency mismatch check deferred to aggregation
  if (
    input.dimensions?.currency &&
    def.unit === "currency" &&
    !/^[A-Z]{3}$/.test(input.dimensions.currency)
  ) {
    return { ok: false, error: "Invalid currency code", code: "INVALID_CURRENCY" };
  }

  const key =
    input.idempotencyKey ??
    [
      input.source,
      input.sourceRef ?? "",
      input.metricName,
      input.entityId,
      input.periodStart ?? "",
      input.periodEnd ?? "",
      value === null ? "UNKNOWN" : String(value),
    ].join("|");

  if (await wasProcessed(key)) {
    const existing = (await listObservations({ entityId: input.entityId })).find(
      (o) => o.idempotencyKey === key,
    );
    if (existing) {
      return { ok: true, observation: existing, duplicate: true };
    }
  }

  const flags: QualityFlag[] = [];
  if (input.source === "MANUAL_INPUT") flags.push("MANUAL_INPUT");
  if (input.source === "ESTIMATE" || input.quality === "ESTIMATED") {
    flags.push("ESTIMATED_INPUT");
  }
  if (value === null) flags.push("UNKNOWN");

  const quality = input.quality ?? qualityForSource(input.source);

  // Correction path
  if (input.correctsId) {
    const prior = (await listObservations({})).find((o) => o.id === input.correctsId);
    if (prior) {
      prior.status = "SUPERSEDED";
      await saveObservation(prior);
    }
  }

  // Conflict detection vs other ACTIVE sources for same metric/period/entity
  const peers = (await listObservations({
    entityId: input.entityId,
    metricName: input.metricName,
    activeOnly: true,
  })).filter(
    (o) =>
      (o.periodStart ?? "") === (input.periodStart ?? "") &&
      (o.periodEnd ?? "") === (input.periodEnd ?? "") &&
      o.source !== input.source &&
      o.value != null &&
      value != null,
  );

  let conflict = false;
  for (const p of peers) {
    const a = Math.abs(p.value!);
    const b = Math.abs(value!);
    const base = Math.max(a, b, 1);
    if (Math.abs(p.value! - value!) / base > 0.15) {
      conflict = true;
      flags.push("SOURCE_CONFLICT");
      p.qualityFlags = [...new Set([...p.qualityFlags, "SOURCE_CONFLICT" as QualityFlag])];
      await saveObservation(p);
      await emitAnalyticsEvent({
        kind: "SOURCE_CONFLICT",
        message: `SOURCE_CONFLICT ${input.metricName} on ${input.entityId}: ${p.source}=${p.value} vs ${input.source}=${value}`,
        entityId: input.entityId,
        significance: "important",
      });
    }
  }

  // Prefer stronger provenance as ACTIVE; keep both
  let status: MetricObservation["status"] = "ACTIVE";
  if (!conflict && peers.length) {
    const strongest = [...peers].sort(
      (a, b) => SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source],
    )[0]!;
    if (SOURCE_PRIORITY[input.source] > SOURCE_PRIORITY[strongest.source]) {
      strongest.status = "SUPERSEDED";
      await saveObservation(strongest);
    } else if (SOURCE_PRIORITY[input.source] < SOURCE_PRIORITY[strongest.source]) {
      status = input.correctsId ? "ACTIVE" : "ACTIVE"; // both active unless conflict
    }
  }

  if (input.correctsId) {
    status = "ACTIVE";
    flags.push("PARTIAL");
  }

  const obs: MetricObservation = {
    id: newAnalyticsId("mobs"),
    metricName: input.metricName,
    entityType: input.entityType,
    entityId: input.entityId,
    value,
    unit: input.unit ?? def.unit,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    observedAt: new Date().toISOString(),
    source: input.source,
    sourceRef: input.sourceRef,
    quality,
    limitations: [
      ...(input.limitations ?? []),
      ...(input.source === "MANUAL_INPUT"
        ? ["MANUAL_INPUT — not LIVE_PLATFORM_DATA"]
        : []),
      ...(input.source === "ESTIMATE" ? ["ESTIMATE — not verified actual"] : []),
    ],
    dimensions: input.dimensions,
    status: input.correctsId ? "CORRECTED" : status,
    supersedesId: input.correctsId,
    idempotencyKey: key,
    qualityFlags: flags,
  };

  // CORRECTED records are the active corrected value
  if (obs.status === "CORRECTED") {
    obs.status = "ACTIVE";
  }

  await saveObservation(obs);
  await markProcessed(key);
  await emitAnalyticsEvent({
    kind: input.correctsId ? "METRIC_CORRECTED" : "METRIC_RECORDED",
    message: `${obs.metricName}=${obs.value === null ? "UNKNOWN" : obs.value} source=${obs.source} entity=${obs.entityId}`,
    entityId: obs.entityId,
    significance: "notable",
  });

  return { ok: true, observation: obs };
}

export async function importCsvRows(
  rows: Array<Record<string, string>>,
): Promise<{ accepted: number; rejected: Array<{ row: number; error: string }> }> {
  let accepted = 0;
  const rejected: Array<{ row: number; error: string }> = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    const metricName = r.metric ?? r.metricName;
    const entityId = r.entity ?? r.entityId;
    const source = (r.source ?? "CSV_IMPORT") as MetricSource;
    const valueRaw = r.value;
    if (!metricName || !entityId || valueRaw === undefined) {
      rejected.push({ row: i, error: "missing metric/entity/value" });
      continue;
    }
    const unknown = /^UNKNOWN$/i.test(valueRaw);
    const value = unknown ? null : Number(valueRaw);
    if (!unknown && !Number.isFinite(value)) {
      rejected.push({ row: i, error: "invalid value" });
      continue;
    }
    const res = await ingestMetric({
      metricName,
      entityType: (r.entityType as MetricEntityType) ?? "BUSINESS",
      entityId,
      value,
      unknown,
      source: source === "CSV_IMPORT" || source ? source : "CSV_IMPORT",
      periodStart: r.periodStart ?? r.date,
      periodEnd: r.periodEnd ?? r.date,
      dimensions: r.currency ? { currency: r.currency } : undefined,
      idempotencyKey: `csv:${i}:${metricName}:${entityId}:${valueRaw}`,
    });
    if (res.ok) accepted += 1;
    else rejected.push({ row: i, error: res.error });
  }
  return { accepted, rejected };
}
