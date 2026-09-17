/**
 * Shared-component inspection — READ_EXISTING_STATE only.
 * Never mkdir/write/migrate/init/create-on-read.
 */
import fs from "node:fs";
import path from "node:path";
import { buildEvidence } from "./evidence";
import type { SharedComponentInspection, SharedComponentClass } from "./types";

export const SHARED_COMPONENT_IDS = [
  "control_center_app_db",
  "hermes_tree",
  "jobs_task_queues",
  "worker_registries",
  "monitoring_history",
  "alert_history",
  "recovery_artifacts",
  "audit_logs",
  "caches",
  "temp_workdirs",
  "memory_stores",
  "vector_retrieval_stores",
  "session_state",
  "tool_registries",
  "credentials_secrets",
  "transport_metadata",
] as const;

export type SharedComponentId = (typeof SHARED_COMPONENT_IDS)[number];

function readExistingPath(
  target: string,
): { exists: boolean; isFile: boolean; isDir: boolean } {
  try {
    if (!fs.existsSync(target)) {
      return { exists: false, isFile: false, isDir: false };
    }
    const st = fs.statSync(target);
    return { exists: true, isFile: st.isFile(), isDir: st.isDirectory() };
  } catch {
    return { exists: false, isFile: false, isDir: false };
  }
}

/**
 * Resolve candidate paths for known shared components without creating them.
 */
export function resolveSharedComponentCandidates(
  cwd = process.cwd(),
): Record<SharedComponentId, string[]> {
  return {
    control_center_app_db: [
      path.join(cwd, "control-center", "data", "app.db"),
      path.join(cwd, "control-center", "app.db"),
      path.join(cwd, ".hermes", "control-center", "app.db"),
    ],
    hermes_tree: [path.join(cwd, ".hermes")],
    jobs_task_queues: [
      path.join(cwd, ".hermes", "jobs"),
      path.join(cwd, ".hermes", "queue"),
    ],
    worker_registries: [
      path.join(cwd, ".hermes", "workers"),
      path.join(cwd, "src", "lib", "rick-workers"),
    ],
    monitoring_history: [
      path.join(cwd, ".hermes", "monitoring"),
      path.join(cwd, "src", "lib", "rick-monitoring-alerting-foundation"),
    ],
    alert_history: [path.join(cwd, ".hermes", "alerts")],
    recovery_artifacts: [
      path.join(cwd, ".hermes", "recovery"),
      path.join(cwd, "src", "lib", "rick-recovery-validation"),
    ],
    audit_logs: [
      path.join(cwd, ".hermes", "development", "audits"),
      path.join(cwd, "control-center", "data", "audit.jsonl"),
    ],
    caches: [path.join(cwd, ".hermes", "cache"), path.join(cwd, ".cache")],
    temp_workdirs: [path.join(cwd, ".hermes", "tmp"), path.join(cwd, "tmp")],
    memory_stores: [
      path.join(cwd, ".hermes", "memory"),
      path.join(cwd, "src", "lib", "rick-memory-curator"),
    ],
    vector_retrieval_stores: [path.join(cwd, ".hermes", "vectors")],
    session_state: [
      path.join(cwd, ".hermes", "sessions"),
      path.join(cwd, "control-center", "data", "sessions"),
    ],
    tool_registries: [
      path.join(cwd, ".hermes", "skills"),
      path.join(cwd, "src", "lib", "skills.ts"),
    ],
    credentials_secrets: [
      // Metadata path markers only — never read secret file contents for values.
      path.join(cwd, ".hermes", "secrets"),
      path.join(cwd, "control-center", "data", ".env"),
    ],
    transport_metadata: [
      path.join(cwd, "src", "lib", "rick-cloud-local-secure-transport"),
    ],
  };
}

function classifyExisting(
  id: SharedComponentId,
  exists: boolean,
): SharedComponentClass {
  if (!exists) return "NOT_CONFIGURED";
  // Honest current-state: production shared planes are predominantly unscoped.
  switch (id) {
    case "transport_metadata":
    case "monitoring_history":
    case "recovery_artifacts":
      return "SHARED_UNSCOPED";
    case "credentials_secrets":
      return "EXTERNAL_VERIFICATION_REQUIRED";
    case "control_center_app_db":
    case "hermes_tree":
    case "jobs_task_queues":
    case "worker_registries":
    case "alert_history":
    case "audit_logs":
    case "caches":
    case "temp_workdirs":
    case "memory_stores":
    case "vector_retrieval_stores":
    case "session_state":
    case "tool_registries":
      return "SHARED_UNSCOPED";
    default:
      return "UNKNOWN";
  }
}

/**
 * Inspect one shared component — zero side effects.
 * Does not create missing paths, init DBs, or warm caches.
 */
export function inspectSharedComponent(
  id: SharedComponentId,
  cwd = process.cwd(),
): SharedComponentInspection {
  const candidates = resolveSharedComponentCandidates(cwd)[id];
  let foundPath = "";
  let exists = false;
  for (const c of candidates) {
    const info = readExistingPath(c);
    if (info.exists) {
      exists = true;
      foundPath = c;
      break;
    }
  }
  const classification = classifyExisting(id, exists);
  return {
    componentId: id,
    pathOrName: foundPath || candidates[0]!,
    classification,
    sideEffectFree: true,
    notes: [
      exists
        ? "READ_EXISTING_STATE only — no create-on-read"
        : "path absent — returned NOT_CONFIGURED / UNKNOWN without creating",
    ],
    evidence: [
      buildEvidence({
        dimension: "DATA_STORAGE",
        source: "READ_ONLY_INSPECTION",
        summary: `inspect ${id}: exists=${exists} class=${classification}`,
        details: {
          exists,
          classification,
          path: foundPath || null,
          createdNothing: true,
        },
      }),
    ],
  };
}

export function inspectAllSharedComponents(
  cwd = process.cwd(),
): SharedComponentInspection[] {
  return SHARED_COMPONENT_IDS.map((id) => inspectSharedComponent(id, cwd));
}

/**
 * Snapshot filesystem mtimes/sizes for side-effect proofs.
 * Read-only — never creates paths.
 */
export function snapshotExistingPaths(
  paths: string[],
): Record<string, { exists: boolean; mtimeMs: number | null; size: number | null }> {
  const out: Record<
    string,
    { exists: boolean; mtimeMs: number | null; size: number | null }
  > = {};
  for (const p of paths) {
    try {
      if (!fs.existsSync(p)) {
        out[p] = { exists: false, mtimeMs: null, size: null };
        continue;
      }
      const st = fs.statSync(p);
      out[p] = {
        exists: true,
        mtimeMs: st.mtimeMs,
        size: st.isFile() ? st.size : null,
      };
    } catch {
      out[p] = { exists: false, mtimeMs: null, size: null };
    }
  }
  return out;
}

export function snapshotsEqual(
  a: ReturnType<typeof snapshotExistingPaths>,
  b: ReturnType<typeof snapshotExistingPaths>,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (!x || !y) return false;
    if (x.exists !== y.exists) return false;
    if (x.mtimeMs !== y.mtimeMs) return false;
    if (x.size !== y.size) return false;
  }
  return true;
}
