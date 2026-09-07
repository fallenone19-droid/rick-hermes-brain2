import type { AnalyticsSnapshot } from "./types";

export function projectAnalyticsNote(snap: AnalyticsSnapshot): {
  relPath: string;
  content: string;
} {
  return {
    relPath: `RICK/Analytics/${snap.entityId}-${snap.id}.md`,
    content: [
      `# Analytics — ${snap.entityId}`,
      "",
      `- Period: ${snap.periodStart.slice(0, 10)} → ${snap.periodEnd.slice(0, 10)}`,
      `- Flags: ${snap.qualityFlags.join(", ") || "none"}`,
      "",
      "## Metrics",
      ...snap.metrics.map(
        (m) =>
          `- **${m.metricName}**: ${m.value === null ? "UNKNOWN" : m.value} _(${m.source})_`,
      ),
      "",
      "NATIVE MARKETPLACE APIs: NOT ADDED",
      "",
    ].join("\n"),
  };
}
