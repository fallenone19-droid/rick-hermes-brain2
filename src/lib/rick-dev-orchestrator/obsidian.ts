/**
 * Optional Obsidian projection — canonical JSON remains authoritative.
 */
import type { BuildRoadmap, Checkpoint, StopPacket } from "./contracts";
import { formatStopPacket } from "./audit-packet";

export function projectCheckpointNote(cp: Checkpoint): {
  relPath: string;
  content: string;
} {
  return {
    relPath: "RICK/Development/Current Checkpoint.md",
    content: [
      "# Development Checkpoint",
      "",
      `> Canonical: \`.hermes/development/CURRENT_CHECKPOINT.json\``,
      "",
      `- Last stage: ${cp.lastStage}`,
      `- Status: ${cp.lastStatus}`,
      `- Next approved: ${cp.nextApprovedStage}`,
      `- Review required: ${cp.reviewRequired}`,
      "",
      "## Safety",
      `- Platform writes: ${cp.safety.platformWrites}`,
      `- Spend: ${cp.safety.autonomousSpending}`,
      `- Publish: ${cp.safety.autonomousPublishing}`,
      `- Deploy: ${cp.safety.productionDeployment}`,
    ].join("\n"),
  };
}

export function projectRoadmapNote(roadmap: BuildRoadmap): {
  relPath: string;
  content: string;
} {
  return {
    relPath: "RICK/Development/Roadmap.md",
    content: [
      "# Development Roadmap",
      "",
      `> Canonical: \`.hermes/development/RICK_BUILD_ROADMAP.json\``,
      "",
      ...roadmap.stages.map(
        (s) =>
          `- [${s.status}] ${s.id} — ${s.name} (seq ${s.sequence})`,
      ),
    ].join("\n"),
  };
}

export function projectStopPacketNote(
  runId: string,
  packet: StopPacket,
): { relPath: string; content: string } {
  return {
    relPath: `RICK/Development/Stage Reports/${runId}.md`,
    content: formatStopPacket(packet),
  };
}
