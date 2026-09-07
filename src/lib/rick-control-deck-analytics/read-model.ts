/**
 * Command Center read model for Control Deck analytics bridge.
 * Never includes credentials/tokens.
 */
import {
  getAnalyticsDashboard,
  listAnomalies,
  listGoals,
  listSnapshots,
  evaluateGoal,
} from "@/lib/rick-analytics";
import { resolveAdapter } from "./adapter";
import { WIFE_CREATOR_BRAND_GROUP } from "./brand-prep";
import { getLatestSyncRun, listSyncRuns } from "./persistence";
import { getControlDeckSchedulerState } from "./scheduler";

export async function getControlDeckStatus(opts?: {
  forceFixture?: boolean;
}) {
  const adapter = resolveAdapter({ forceFixture: opts?.forceFixture });
  const health = await adapter.getConnectionHealth();
  const latest = await getLatestSyncRun();
  const recent = await listSyncRuns(5);
  const scheduler = getControlDeckSchedulerState();

  return {
    connection: {
      overall: health.overall,
      mode: health.mode,
      detail: health.detail,
      platforms: health.platforms,
      liveDataVerified: health.mode === "LIVE" && health.overall === "CONNECTED",
    },
    sync: {
      latest: latest
        ? {
            id: latest.id,
            lastAttempt: latest.lastAttempt,
            lastSuccess: latest.lastSuccess ?? null,
            recordsReceived: latest.recordsReceived,
            recordsIngested: latest.recordsIngested,
            recordsRejected: latest.recordsRejected,
            recordsDuplicate: latest.recordsDuplicate,
            sourceErrors: latest.sourceErrors.map((e) =>
              e.replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]"),
            ),
            mode: latest.mode,
            ok: latest.ok,
            detail: latest.detail,
          }
        : null,
      recentCount: recent.length,
    },
    scheduler,
    brandPrep: {
      id: WIFE_CREATOR_BRAND_GROUP.brandId,
      label: WIFE_CREATOR_BRAND_GROUP.label,
      channels: WIFE_CREATOR_BRAND_GROUP.channels.map((c) => ({
        key: c.key,
        platform: c.platform,
        role: c.role,
      })),
      note: "Grouping prep only — Wife Creator Brand automation NOT built",
    },
    safety: {
      controlDeckAccess: "READ_ONLY",
      realMoneyActions: "DISABLED",
      autonomousPublishing: "DISABLED",
      secretsInResponse: false,
    },
  };
}

export async function getControlDeckBusinessSnapshot(entityId: string) {
  const snaps = await listSnapshots(entityId);
  const latest = snaps[0] ?? null;
  const anomalies = (await listAnomalies(entityId)).slice(0, 10);
  const goals = await listGoals(entityId);
  const goalStatuses = [];
  for (const g of goals.slice(0, 10)) {
    goalStatuses.push(await evaluateGoal(g.id));
  }
  return {
    entityId,
    snapshot: latest,
    anomalies,
    goals: goalStatuses,
    note: "Canonical Analytics data only — no Control Deck credentials",
  };
}

export async function getControlDeckCommandCenterRead() {
  const status = await getControlDeckStatus();
  const dashboard = await getAnalyticsDashboard();
  return {
    ...status,
    analyticsDashboard: dashboard,
  };
}
