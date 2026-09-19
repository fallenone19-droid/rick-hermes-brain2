/**
 * Night Shift performance helpers (Phase 9) — measure discovery-guard cost.
 * No spending authority. Behavior-equivalent optimizations only when measured.
 */
import { performance } from "node:perf_hooks";
import {
  COMPLETED_FINGERPRINT_REGISTRY,
  matchDiscoveryAgainstCompleted,
} from "./completed-fingerprints";

export type PerfSample = {
  label: string;
  iterations: number;
  totalMs: number;
  avgMs: number;
  opsPerSec: number;
};

export function benchDiscoveryGuard(iterations = 2000): PerfSample {
  const candidates = [
    {
      taskId: "TI-D6B",
      problemSignature: "stage605:ti-d6b-cc-schema",
    },
    {
      taskId: "TI-D6C",
    },
    {
      problemSignature: "ordinary_tsc:brand_new_widget_type_error_xyz",
      affectedFiles: ["scripts/rick-brand-new-widget-smoke.ts"],
    },
    {
      problemSignature: "ordinary_tsc:control_deck_live_read_metrics_json_unknown",
    },
  ];
  const t0 = performance.now();
  for (let i = 0; i < iterations; i++) {
    matchDiscoveryAgainstCompleted(candidates[i % candidates.length]);
  }
  const totalMs = performance.now() - t0;
  return {
    label: "matchDiscoveryAgainstCompleted",
    iterations,
    totalMs,
    avgMs: totalMs / iterations,
    opsPerSec: iterations / (totalMs / 1000),
  };
}

export function registrySize(): number {
  return COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length;
}

/**
 * Avoid duplicate full-registry scans when checking many candidates:
 * precompute taskId → fingerprintId map (behavior equivalent).
 */
export function buildTaskIdIndex(): Map<string, string> {
  const map = new Map<string, string>();
  for (const fp of COMPLETED_FINGERPRINT_REGISTRY.fingerprints) {
    for (const id of fp.taskIds || []) {
      if (!map.has(id)) map.set(id, fp.fingerprintId);
    }
  }
  for (const ref of COMPLETED_FINGERPRINT_REGISTRY.parkedHumanRefs || []) {
    if (!map.has(ref)) map.set(ref, `parked:${ref}`);
  }
  return map;
}

export function quickTaskLookup(
  index: Map<string, string>,
  taskId: string,
): string | null {
  return index.get(taskId) || null;
}

export function benchTaskIdIndex(iterations = 5000): {
  scan: PerfSample;
  indexed: PerfSample;
  speedup: number;
} {
  const index = buildTaskIdIndex();
  const ids = ["TI-D6B", "TI-D6C", "TI-D3", "NS-MISSING"];

  const t0 = performance.now();
  for (let i = 0; i < iterations; i++) {
    matchDiscoveryAgainstCompleted({ taskId: ids[i % ids.length] });
  }
  const scanMs = performance.now() - t0;

  const t1 = performance.now();
  for (let i = 0; i < iterations; i++) {
    quickTaskLookup(index, ids[i % ids.length]);
  }
  const idxMs = performance.now() - t1;

  const scan: PerfSample = {
    label: "full_match_by_taskId",
    iterations,
    totalMs: scanMs,
    avgMs: scanMs / iterations,
    opsPerSec: iterations / (scanMs / 1000),
  };
  const indexed: PerfSample = {
    label: "taskId_index_lookup",
    iterations,
    totalMs: idxMs,
    avgMs: idxMs / iterations,
    opsPerSec: iterations / (idxMs / 1000),
  };
  return {
    scan,
    indexed,
    speedup: scan.avgMs / Math.max(indexed.avgMs, 1e-9),
  };
}
