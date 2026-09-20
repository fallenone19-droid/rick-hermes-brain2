/**
 * Shared-component inspection — READ_EXISTING_STATE only.
 * Never mkdir/write/migrate/init/create-on-read.
 * GAP-03: B items → SHARED_BUT_SCOPED; C/D → RESIDUAL_ACCEPTED only after
 * named ACCEPT_GAP_03_RESIDUAL_* (APPROVE alone leaves SHARED_UNSCOPED).
 * Remediation (APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS):
 * hermes_tree split into managed/legacy/host/flat buckets; audit_logs = hermes
 * development audits only (CC audits remain under control_center_app_db B).
 */
import fs from "node:fs";
import path from "node:path";
import { buildEvidence } from "./evidence";
import { residualClassificationFor } from "./gap03-residuals";
import type { SharedComponentInspection, SharedComponentClass } from "./types";

export const SHARED_COMPONENT_IDS = [
  "control_center_app_db",
  "hermes_tree",
  "hermes_managed_tenant_memory",
  "hermes_legacy_unbound",
  "hermes_host_runtime",
  "hermes_flat_historical_residue",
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
 * Prefer durable data paths over code-module false positives (GAP-03).
 */
export function resolveSharedComponentCandidates(
  cwd = process.cwd(),
): Record<SharedComponentId, string[]> {
  const hermes = path.join(cwd, ".hermes");
  return {
    control_center_app_db: [
      path.join(cwd, "control-center", "data", "app.db"),
      path.join(cwd, "control-center", "app.db"),
      path.join(cwd, ".hermes", "control-center", "app.db"),
    ],
    hermes_tree: [hermes],
    hermes_managed_tenant_memory: [path.join(hermes, "memory", "tenants")],
    hermes_legacy_unbound: [path.join(hermes, "memory", "legacy-unbound")],
    hermes_host_runtime: [
      path.join(hermes, "skills"),
      path.join(hermes, "development"),
      path.join(hermes, "sandbox-work"),
    ],
    hermes_flat_historical_residue: [
      // Prefer a known flat historical workers path when present
      path.join(hermes, "memory", "workers"),
      path.join(hermes, "memory", "rick-core.json"),
    ],
    jobs_task_queues: [
      path.join(cwd, ".hermes", "jobs"),
      path.join(cwd, ".hermes", "queue"),
    ],
    worker_registries: [
      path.join(cwd, ".hermes", "memory", "legacy-unbound", "workers"),
      path.join(cwd, ".hermes", "memory", "workers"),
      path.join(cwd, ".hermes", "workers"),
    ],
    monitoring_history: [
      path.join(cwd, ".hermes", "development", "monitoring"),
      path.join(cwd, ".hermes", "monitoring"),
    ],
    alert_history: [path.join(cwd, ".hermes", "alerts")],
    recovery_artifacts: [
      path.join(cwd, ".hermes", "development", "recovery"),
      path.join(cwd, ".hermes", "recovery"),
    ],
    audit_logs: [
      // Hermes development audits ONLY — CC DB audits are B via control_center_app_db
      path.join(cwd, ".hermes", "development", "audits"),
    ],
    caches: [path.join(cwd, ".hermes", "cache"), path.join(cwd, ".cache")],
    temp_workdirs: [path.join(cwd, ".hermes", "tmp"), path.join(cwd, "tmp")],
    memory_stores: [path.join(cwd, ".hermes", "memory")],
    vector_retrieval_stores: [path.join(cwd, ".hermes", "vectors")],
    session_state: [
      path.join(cwd, ".hermes", "sessions"),
      path.join(cwd, "control-center", "data", "sessions"),
    ],
    tool_registries: [path.join(cwd, ".hermes", "skills")],
    credentials_secrets: [
      path.join(cwd, ".hermes", "secrets"),
      path.join(cwd, "control-center", "data", ".env"),
    ],
    transport_metadata: [
      path.join(cwd, ".hermes", "memory", "rick-node-identity.json"),
      path.join(cwd, "src", "lib", "rick-cloud-local-secure-transport"),
    ],
  };
}

/**
 * Base classification by id when path exists.
 * B (stale): SHARED_BUT_SCOPED — logical tenant gates exist (C2B/C3/C4/C5).
 * C/D default: SHARED_UNSCOPED until human residual ACCEPT → RESIDUAL_ACCEPTED.
 * Remediation split: managed/legacy scoped; host/flat remain unscoped until ACCEPT.
 */
function classifyExisting(
  id: SharedComponentId,
  exists: boolean,
): SharedComponentClass {
  if (!exists) return "NOT_CONFIGURED";

  const residual = residualClassificationFor(id);
  if (residual) return residual;

  switch (id) {
    case "control_center_app_db":
    case "memory_stores":
    case "worker_registries":
    case "hermes_managed_tenant_memory":
    case "hermes_legacy_unbound":
      return "SHARED_BUT_SCOPED";
    case "hermes_tree":
      // Rollup only after remediation — not the sole inaccurate catch-all blocker.
      // Remaining risk lives in hermes_host_runtime + hermes_flat_historical_residue.
      return "SHARED_BUT_SCOPED";
    case "credentials_secrets":
      return "EXTERNAL_VERIFICATION_REQUIRED";
    case "hermes_host_runtime":
    case "hermes_flat_historical_residue":
    case "monitoring_history":
    case "recovery_artifacts":
    case "audit_logs":
    case "tool_registries":
    case "transport_metadata":
    case "jobs_task_queues":
    case "alert_history":
    case "caches":
    case "temp_workdirs":
    case "vector_retrieval_stores":
    case "session_state":
      return "SHARED_UNSCOPED";
    default:
      return "UNKNOWN";
  }
}

function notesFor(
  id: SharedComponentId,
  exists: boolean,
  classification: SharedComponentClass,
): string[] {
  const notes: string[] = [
    exists
      ? "READ_EXISTING_STATE only — no create-on-read"
      : "path absent — returned NOT_CONFIGURED / UNKNOWN without creating",
  ];
  if (classification === "SHARED_BUT_SCOPED") {
    if (id === "hermes_tree") {
      notes.push(
        "GAP-03 remediation: hermes_tree is rollup only; see hermes_* bucket components",
      );
    } else {
      notes.push(
        "GAP-03 B/remediation: logically tenant-scoped (C2B/C3/C4/C5); physical store may be shared",
      );
    }
  } else if (classification === "RESIDUAL_ACCEPTED") {
    notes.push(
      "GAP-03 residual accepted under ACCEPT_GAP_03_RESIDUAL_* (not APPROVE alone)",
    );
  } else if (id === "audit_logs") {
    notes.push(
      "Hermes development audits only — CC audit_events remain under control_center_app_db (B)",
    );
  } else if (id === "hermes_host_runtime") {
    notes.push(
      "GAP-03 host runtime: HOST_GLOBAL_BY_DESIGN class C; pending ACCEPT_GAP_03_RESIDUAL_hermes_host_runtime (not cleared by ACCEPT_hermes_tree)",
    );
  } else if (id === "hermes_flat_historical_residue") {
    notes.push(
      "GAP-03 flat historical workers quarantined under MULTI; pending ACCEPT_GAP_03_RESIDUAL_hermes_flat_historical_residue (not cleared by ACCEPT_hermes_tree)",
    );
  }
  return notes.filter(Boolean);
}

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
    notes: notesFor(id, exists, classification),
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

export function snapshotExistingPaths(
  paths: string[],
): Record<
  string,
  { exists: boolean; mtimeMs: number | null; size: number | null }
> {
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
