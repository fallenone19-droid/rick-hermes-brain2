/**
 * Control Deck read model for Analytics Engine Stage 1.
 */
import { listMetricCatalog } from "./catalog";
import { listAnalyticsEvents } from "./events";
import {
  getPortfolioSnapshot,
  createBusinessSnapshot,
} from "./engine";
import {
  listAnomalies,
  listGoals,
  listObservations,
  listSnapshots,
} from "./persistence";

export async function getBusinessSnapshotRead(
  entityId: string,
  window?: "LAST_7_DAYS" | "LAST_30_DAYS" | "THIS_MONTH",
) {
  return createBusinessSnapshot({ entityId, window: window ?? "LAST_30_DAYS" });
}

export async function getPortfolioSnapshotRead(
  entities: Array<{ entityId: string; label: string }>,
) {
  return getPortfolioSnapshot({ entities });
}

export async function getMetricHistoryRead(entityId: string, metricName: string) {
  return listObservations({ entityId, metricName, activeOnly: false });
}

export async function getGoalStatusRead(entityId?: string) {
  return listGoals(entityId);
}

export async function getAnomaliesRead(entityId?: string) {
  return listAnomalies(entityId);
}

export async function getAnalyticsQualityRead(entityId: string) {
  const obs = await listObservations({ entityId, activeOnly: true });
  const flags = new Set(obs.flatMap((o) => o.qualityFlags));
  return {
    entityId,
    observationCount: obs.length,
    unknownCount: obs.filter((o) => o.value === null).length,
    manualCount: obs.filter((o) => o.source === "MANUAL_INPUT").length,
    conflictCount: obs.filter((o) => o.qualityFlags.includes("SOURCE_CONFLICT")).length,
    flags: [...flags],
    note: "UNKNOWN tiles preferred over fabricated values",
  };
}

export async function getAnalyticsDashboard() {
  const snaps = await listSnapshots();
  const events = await listAnalyticsEvents(30);
  const catalog = listMetricCatalog();
  return {
    at: new Date().toISOString(),
    catalogSize: catalog.length,
    snapshots: snaps.length,
    recentSnapshots: snaps.slice(-5).map((s) => ({
      id: s.id,
      entityId: s.entityId,
      flags: s.qualityFlags,
    })),
    recentEvents: events.slice(-15),
    NATIVE_MARKETPLACE_APIS: "NOT_ADDED",
    REAL_MONEY_ACTIONS: "DISABLED",
    AUTONOMOUS_PUBLISHING: "DISABLED",
    PRODUCTION_DEPLOYMENT: "DISABLED",
    note: "Analytics Engine Stage 1 — provenance-first foundation",
  };
}
