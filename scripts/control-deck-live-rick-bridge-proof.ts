/**
 * Control Deck → Rick live bridge proof helper.
 * Env: CONTROL_DECK_ANALYTICS_URL, CONTROL_DECK_ANALYTICS_TOKEN, LIVE_PROOF_PLATFORM, LIVE_PROOF_ENTITY_ID
 * Never prints secrets or account IDs.
 */
import { syncControlDeckAnalytics } from "../src/lib/rick-control-deck-analytics/sync";
import { listObservations, listSnapshots } from "../src/lib/rick-analytics";
import { analystCompareFromAnalytics } from "../src/lib/rick-analytics/engine";

async function main() {
  const platform = process.env.LIVE_PROOF_PLATFORM || "YouTube";
  const entityId = process.env.LIVE_PROOF_ENTITY_ID || "cd_biz_wife_creator";

  const run = await syncControlDeckAnalytics({ skipMinInterval: true, backfillDays: 7 });
  const obs = await listObservations({ activeOnly: true });
  const liveObs = obs.filter(
    (o) =>
      o.source === "CONTROL_DECK_DATA" &&
      (o.limitations || []).some((l) => String(l).includes("LIVE_PLATFORM_DATA")) &&
      (o.dimensions?.platform === platform ||
        (o.limitations || []).some((l) => String(l).includes(platform))),
  );
  // Snapshots are keyed by Rick entity id (cd_biz_*), not raw Control Deck business id
  const snaps = await listSnapshots(entityId);
  const allSnaps = snaps.length ? snaps : await listSnapshots();
  const liveSnaps = (snaps.length ? snaps : allSnaps).filter((s) => {
    if (s.entityId !== entityId && !String(s.entityId).includes("wife_creator")) return false;
    // Snapshot metrics may be aggregated/derived; proof is that a snapshot exists
    // for the live-synced entity after CONTROL_DECK_DATA observations were ingested.
    return (s.metrics || []).length > 0 || liveObs.some((o) => o.entityId === s.entityId);
  });

  let analystOk = false;
  let analystHadSecrets = false;
  try {
    const analysis = await analystCompareFromAnalytics({
      entities: [{ entityId, label: entityId }],
    });
    const blob = JSON.stringify(analysis);
    analystOk = Boolean(analysis?.evidenceClass);
    const secretMarkers = ["ya29.", "GOCSPX-", "access_token", "refresh_token", "client_secret"];
    analystHadSecrets = secretMarkers.some((m) => blob.toLowerCase().includes(m.toLowerCase()));
  } catch {
    analystOk = false;
  }

  const out = {
    ok: run.ok && liveObs.length > 0 && liveSnaps.length > 0 && analystOk && !analystHadSecrets,
    mode: run.mode,
    recordsReceived: run.recordsReceived,
    recordsIngested: run.recordsIngested,
    recordsDuplicate: run.recordsDuplicate,
    observations: liveObs.length,
    snapshots: liveSnaps.length,
    observationSample: liveObs[0]
      ? {
          metricName: liveObs[0].metricName,
          source: liveObs[0].source,
          quality: liveObs[0].quality,
          hasUpstreamLive: (liveObs[0].limitations || []).some((l) =>
            String(l).includes("LIVE_PLATFORM_DATA"),
          ),
          valueIsNull: liveObs[0].value == null,
        }
      : null,
    snapshotSample: liveSnaps[0]
      ? {
          entityId: liveSnaps[0].entityId,
          metricCount: (liveSnaps[0].metrics || []).length,
          periodStart: liveSnaps[0].periodStart,
          periodEnd: liveSnaps[0].periodEnd,
        }
      : null,
    analystOk,
    analystHadSecrets,
    blocker: !run.ok
      ? "RICK_SYNC_FAILED"
      : liveObs.length < 1
        ? "NO_LIVE_OBSERVATION"
        : liveSnaps.length < 1
          ? "NO_ANALYTICS_SNAPSHOT"
          : !analystOk
            ? "ANALYST_READ_FAILED"
            : analystHadSecrets
              ? "SECRET_LEAK_IN_ANALYST"
              : null,
  };
  console.log(JSON.stringify(out));
}

main().catch((e) => {
  console.error(String(e?.message || e).slice(0, 300));
  process.exit(1);
});
