/**
 * Fixture-only migration version markers.
 * Writing markers to live durable stores is BLOCKED_BY_TI_D6.
 */
import fs from "node:fs";
import path from "node:path";
import type { DesignPhase, VersionMarker } from "./types";

const LIVE_DENY_SUBSTRINGS = [
  "control-center/data/",
  ".hermes/memory/",
  ".hermes/memory/workers/store.json",
  ".hermes/memory/workers/events.jsonl",
  ".hermes/memory/execution/store.json",
  ".hermes/memory/software-factory/store.json",
  ".hermes/memory/rick-ordered-execution-claims.json",
  ".hermes/development/recovery/",
  "AUDIT_ASK_QUEUE.json",
  "app.db",
] as const;

export function createFixtureVersionMarker(input: {
  component: string;
  migrationVersion: string;
  designPhase?: DesignPhase;
  locationClass:
    | "FIXTURE"
    | "TEMP"
    | "ISOLATED_TEST_DB"
    | "IN_MEMORY"
    | "DRY_RUN_REPORT";
}): VersionMarker {
  return Object.freeze({
    schema: "rick.tenant-data-migration.version.v1" as const,
    component: input.component,
    migrationVersion: input.migrationVersion,
    designPhase: input.designPhase ?? "TI-D1",
    fixtureOnly: true as const,
    writtenAt: new Date().toISOString(),
    locationClass: input.locationClass,
  });
}

export function isLiveDurablePath(targetPath: string): boolean {
  const norm = path.normalize(targetPath).replace(/\\/g, "/");
  return LIVE_DENY_SUBSTRINGS.some((s) => norm.includes(s));
}

/**
 * Attempt to write a version marker. Live durable paths → BLOCKED_BY_TI_D6.
 * Only fixture/temp/isolated/in-memory/report locations allowed.
 */
export function writeVersionMarker(
  targetPath: string | null,
  marker: VersionMarker,
):
  | { ok: true; path: string | null; blockedBy: null }
  | { ok: false; blockedBy: "BLOCKED_BY_TI_D6"; reason: string } {
  if (!marker.fixtureOnly) {
    return {
      ok: false,
      blockedBy: "BLOCKED_BY_TI_D6",
      reason: "marker.fixtureOnly must be true under D1",
    };
  }
  if (marker.locationClass === "IN_MEMORY" || targetPath == null) {
    return { ok: true, path: null, blockedBy: null };
  }
  if (isLiveDurablePath(targetPath)) {
    return {
      ok: false,
      blockedBy: "BLOCKED_BY_TI_D6",
      reason: `refusing live durable path: ${targetPath}`,
    };
  }
  if (
    marker.locationClass !== "FIXTURE" &&
    marker.locationClass !== "TEMP" &&
    marker.locationClass !== "ISOLATED_TEST_DB" &&
    marker.locationClass !== "DRY_RUN_REPORT"
  ) {
    return {
      ok: false,
      blockedBy: "BLOCKED_BY_TI_D6",
      reason: `locationClass not allowed: ${marker.locationClass}`,
    };
  }
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(targetPath, JSON.stringify(marker, null, 2), "utf8");
  return { ok: true, path: targetPath, blockedBy: null };
}

export function detectVersionMismatch(
  current: string | null,
  expected: string | null,
): boolean {
  if (current == null || expected == null) return false;
  return current !== expected;
}
