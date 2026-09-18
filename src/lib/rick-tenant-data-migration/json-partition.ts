/**
 * TI-D3 — JSON store partition strategy (design + fixture simulation).
 * Never mutates live .hermes paths. Source records are copied, not destroyed.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_LEGACY_BINDING_STATUS,
  FORBIDDEN_DEFAULT_TENANT_ID,
  JSON_PARTITION_STRATEGY,
  D3_MIGRATION_VERSION,
} from "./partition-design";
import {
  normalizeTenantId,
  rejectSilentRickBind,
  designedLegacyStorePath,
  designedTenantStorePath,
} from "./partition-paths";
import { assertWithinRoot } from "./path-guard";
import { isLiveDurablePath } from "./version-model";

export type JsonRecordEnvelope = {
  tenant_id: string | null;
  tenant_binding_status: string;
  payload: unknown;
  recordKey: string;
  provenance?: string | null;
};

export type JsonPartitionPlan = {
  schema: "rick.tenant-data-migration.d3-json-plan.v1";
  migrationVersion: typeof D3_MIGRATION_VERSION;
  component: string;
  sourceHash: string;
  wouldMutate: false;
  simulated: true;
  tenantFiles: Record<string, JsonRecordEnvelope[]>;
  legacyUnbound: JsonRecordEnvelope[];
  reconcileRequired: JsonRecordEnvelope[];
  mixedTrustDetected: boolean;
  crossTenantRefs: string[];
  duplicateKeys: string[];
  sourcePreserved: true;
  deterministic: true;
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

export function hashJsonContent(data: unknown): string {
  return crypto.createHash("sha256").update(stableStringify(data)).digest("hex");
}

function extractRecords(raw: unknown): Array<{ key: string; value: unknown }> {
  if (Array.isArray(raw)) {
    return raw.map((v, i) => ({ key: `idx:${i}`, value: v }));
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    // Prefer known collection keys used by hermes stores
    for (const coll of ["tasks", "jobs", "results", "items", "records"]) {
      if (Array.isArray(obj[coll])) {
        return (obj[coll] as unknown[]).map((v, i) => {
          const id =
            v && typeof v === "object" && "id" in (v as object)
              ? String((v as { id: unknown }).id)
              : `${coll}:${i}`;
          return { key: id, value: v };
        });
      }
    }
    return Object.keys(obj)
      .sort()
      .map((k) => ({ key: k, value: obj[k] }));
  }
  return [{ key: "root", value: raw }];
}

function classifyRecord(
  record: { key: string; value: unknown },
  explicitTenant?: string | null,
): {
  envelope: JsonRecordEnvelope;
  bucket: "tenant" | "legacy" | "reconcile";
  tenantId?: string;
} {
  const value = record.value;
  let claimed: unknown = explicitTenant;
  if (
    claimed == null &&
    value &&
    typeof value === "object" &&
    "tenant_id" in (value as object)
  ) {
    claimed = (value as { tenant_id: unknown }).tenant_id;
  }
  if (
    claimed == null &&
    value &&
    typeof value === "object" &&
    "tenantId" in (value as object)
  ) {
    claimed = (value as { tenantId: unknown }).tenantId;
  }

  if (claimed == null || claimed === "") {
    return {
      bucket: "legacy",
      envelope: {
        tenant_id: null,
        tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
        payload: value,
        recordKey: record.key,
        provenance: null,
      },
    };
  }

  const norm = normalizeTenantId(claimed);
  if (!norm.ok) {
    return {
      bucket: "reconcile",
      envelope: {
        tenant_id: null,
        tenant_binding_status: "RECONCILE_REQUIRED",
        payload: value,
        recordKey: record.key,
        provenance: `identity_fail:${norm.reason}`,
      },
    };
  }

  const silent = rejectSilentRickBind({
    tenantId: norm.tenantId,
    inferredFromDefaultNamespace:
      norm.tenantId === FORBIDDEN_DEFAULT_TENANT_ID &&
      !(
        value &&
        typeof value === "object" &&
        (value as { provenBinding?: boolean }).provenBinding === true
      ),
    provenBinding:
      value &&
      typeof value === "object" &&
      (value as { provenBinding?: boolean }).provenBinding === true,
  });
  if (!silent.ok) {
    return {
      bucket: "legacy",
      envelope: {
        tenant_id: null,
        tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
        payload: value,
        recordKey: record.key,
        provenance: `rejected_silent_rick:${silent.reason}`,
      },
    };
  }

  return {
    bucket: "tenant",
    tenantId: norm.tenantId,
    envelope: {
      tenant_id: norm.tenantId,
      tenant_binding_status: "BOUND",
      payload: value,
      recordKey: record.key,
      provenance: null,
    },
  };
}

function detectCrossTenantRefs(
  records: Array<{ key: string; value: unknown }>,
  tenantOf: Map<string, string>,
): string[] {
  const refs: string[] = [];
  for (const r of records) {
    const owner = tenantOf.get(r.key);
    if (!owner) continue;
    const text = stableStringify(r.value);
    for (const [otherKey, otherTenant] of tenantOf) {
      if (otherKey === r.key) continue;
      if (otherTenant === owner) continue;
      if (text.includes(otherKey) && otherKey.length > 2) {
        refs.push(`${r.key}->${otherKey}`);
      }
    }
  }
  return refs.sort();
}

/**
 * Build a deterministic partition plan from a fixture JSON document.
 * Does NOT write files unless writeSimulatedPartition is called on a fixture root.
 */
export function planJsonPartition(input: {
  component: string;
  source: unknown;
  /** Optional map of recordKey → explicit tenant (fixture harness). */
  explicitTenants?: Record<string, string | null>;
}): JsonPartitionPlan {
  const records = extractRecords(input.source);
  const tenantFiles: Record<string, JsonRecordEnvelope[]> = {};
  const legacyUnbound: JsonRecordEnvelope[] = [];
  const reconcileRequired: JsonRecordEnvelope[] = [];
  const seenKeys = new Set<string>();
  const duplicateKeys: string[] = [];
  const tenantOf = new Map<string, string>();
  let mixedTrustDetected = false;
  let sawBound = false;
  let sawLegacy = false;

  for (const rec of records) {
    if (seenKeys.has(rec.key)) duplicateKeys.push(rec.key);
    seenKeys.add(rec.key);
    const explicit = input.explicitTenants?.[rec.key];
    const classified = classifyRecord(rec, explicit);
    if (classified.bucket === "tenant" && classified.tenantId) {
      sawBound = true;
      tenantOf.set(rec.key, classified.tenantId);
      if (!tenantFiles[classified.tenantId]) tenantFiles[classified.tenantId] = [];
      tenantFiles[classified.tenantId].push(classified.envelope);
    } else if (classified.bucket === "reconcile") {
      reconcileRequired.push(classified.envelope);
    } else {
      sawLegacy = true;
      legacyUnbound.push(classified.envelope);
    }
  }

  if (sawBound && sawLegacy) mixedTrustDetected = true;
  if (Object.keys(tenantFiles).length > 1 && sawLegacy) mixedTrustDetected = true;

  // Sort envelopes deterministically
  for (const tid of Object.keys(tenantFiles)) {
    tenantFiles[tid].sort((a, b) => a.recordKey.localeCompare(b.recordKey));
  }
  legacyUnbound.sort((a, b) => a.recordKey.localeCompare(b.recordKey));
  reconcileRequired.sort((a, b) => a.recordKey.localeCompare(b.recordKey));

  const crossTenantRefs = detectCrossTenantRefs(records, tenantOf);

  return Object.freeze({
    schema: "rick.tenant-data-migration.d3-json-plan.v1" as const,
    migrationVersion: D3_MIGRATION_VERSION,
    component: input.component,
    sourceHash: hashJsonContent(input.source),
    wouldMutate: false as const,
    simulated: true as const,
    tenantFiles,
    legacyUnbound,
    reconcileRequired,
    mixedTrustDetected:
      mixedTrustDetected ||
      crossTenantRefs.length > 0 ||
      reconcileRequired.length > 0,
    crossTenantRefs,
    duplicateKeys: duplicateKeys.sort(),
    sourcePreserved: true as const,
    deterministic: true as const,
  });
}

/**
 * Write simulated partition outputs under a fixture root only.
 * Refuses live .hermes paths and path escape.
 */
export function writeSimulatedJsonPartition(input: {
  fixtureRoot: string;
  plan: JsonPartitionPlan;
  relativeFile: string;
}):
  | { ok: true; written: string[]; sourceDestroyed: false }
  | { ok: false; reason: string } {
  if (isLiveDurablePath(input.fixtureRoot)) {
    return { ok: false, reason: "live_hermes_path_forbidden" };
  }
  const guard = assertWithinRoot(input.fixtureRoot, ".");
  if (!guard.ok) return { ok: false, reason: guard.reason };

  const written: string[] = [];
  for (const [tenantId, envelopes] of Object.entries(input.plan.tenantFiles)) {
    const rel = designedTenantStorePath(tenantId, "worker_store", input.relativeFile);
    const full = path.join(input.fixtureRoot, rel);
    const within = assertWithinRoot(input.fixtureRoot, rel);
    if (!within.ok) return { ok: false, reason: within.reason };
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(
      full,
      JSON.stringify(
        {
          schema: "rick.hermes.tenant-partition.json.v1",
          tenant_id: tenantId,
          tenant_binding_status: "BOUND",
          migrationVersion: D3_MIGRATION_VERSION,
          records: envelopes,
        },
        null,
        2,
      ),
      "utf8",
    );
    written.push(full);
  }

  if (input.plan.legacyUnbound.length > 0) {
    const rel = designedLegacyStorePath(input.relativeFile);
    const full = path.join(input.fixtureRoot, rel);
    const within = assertWithinRoot(input.fixtureRoot, rel);
    if (!within.ok) return { ok: false, reason: within.reason };
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(
      full,
      JSON.stringify(
        {
          schema: "rick.hermes.legacy-unbound.json.v1",
          tenant_id: null,
          tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
          migrationVersion: D3_MIGRATION_VERSION,
          records: input.plan.legacyUnbound,
        },
        null,
        2,
      ),
      "utf8",
    );
    written.push(full);
  }

  return {
    ok: true,
    written,
    sourceDestroyed: false,
  };
}

export function jsonPartitionStrategyId(): string {
  return JSON_PARTITION_STRATEGY.strategy;
}
