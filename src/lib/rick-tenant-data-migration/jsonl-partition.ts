/**
 * TI-D3 — JSONL partition / rotation strategy (design + fixture simulation).
 * Preserves event ordering. Never rewrites live .hermes JSONL in place under D3.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_LEGACY_BINDING_STATUS,
  FORBIDDEN_DEFAULT_TENANT_ID,
  JSONL_PARTITION_STRATEGY,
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

export type JsonlLinePlan = {
  lineIndex: number;
  lineHash: string;
  tenant_id: string | null;
  tenant_binding_status: string;
  raw: string;
  parsed: unknown;
};

export type JsonlPartitionPlan = {
  schema: "rick.tenant-data-migration.d3-jsonl-plan.v1";
  migrationVersion: typeof D3_MIGRATION_VERSION;
  component: string;
  sourceHash: string;
  wouldMutate: false;
  simulated: true;
  orderingPreserved: true;
  rotationSuffix: typeof JSONL_PARTITION_STRATEGY.rotationSuffix;
  tenantStreams: Record<string, JsonlLinePlan[]>;
  legacyStream: JsonlLinePlan[];
  reconcileStream: JsonlLinePlan[];
  mixedTrustDetected: boolean;
  duplicateLineHashes: string[];
  sourcePreserved: true;
  deterministic: true;
};

function hashLine(line: string): string {
  return crypto.createHash("sha256").update(line).digest("hex");
}

function hashFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function classifyLine(
  lineIndex: number,
  raw: string,
  explicitTenant?: string | null,
): JsonlLinePlan & { bucket: "tenant" | "legacy" | "reconcile"; tenantId?: string } {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      bucket: "reconcile",
      lineIndex,
      lineHash: hashLine(raw),
      tenant_id: null,
      tenant_binding_status: "RECONCILE_REQUIRED",
      raw,
      parsed: null,
    };
  }

  let claimed: unknown = explicitTenant;
  if (
    claimed == null &&
    parsed &&
    typeof parsed === "object" &&
    "tenant_id" in (parsed as object)
  ) {
    claimed = (parsed as { tenant_id: unknown }).tenant_id;
  }
  if (
    claimed == null &&
    parsed &&
    typeof parsed === "object" &&
    "tenantId" in (parsed as object)
  ) {
    claimed = (parsed as { tenantId: unknown }).tenantId;
  }

  const base = {
    lineIndex,
    lineHash: hashLine(raw),
    raw,
    parsed,
  };

  if (claimed == null || claimed === "") {
    return {
      ...base,
      bucket: "legacy",
      tenant_id: null,
      tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
    };
  }

  const norm = normalizeTenantId(claimed);
  if (!norm.ok) {
    return {
      ...base,
      bucket: "reconcile",
      tenant_id: null,
      tenant_binding_status: "RECONCILE_REQUIRED",
    };
  }

  const silent = rejectSilentRickBind({
    tenantId: norm.tenantId,
    inferredFromDefaultNamespace:
      norm.tenantId === FORBIDDEN_DEFAULT_TENANT_ID &&
      !(
        parsed &&
        typeof parsed === "object" &&
        (parsed as { provenBinding?: boolean }).provenBinding === true
      ),
    provenBinding:
      parsed &&
      typeof parsed === "object" &&
      (parsed as { provenBinding?: boolean }).provenBinding === true,
  });
  if (!silent.ok) {
    return {
      ...base,
      bucket: "legacy",
      tenant_id: null,
      tenant_binding_status: DEFAULT_LEGACY_BINDING_STATUS,
    };
  }

  return {
    ...base,
    bucket: "tenant",
    tenantId: norm.tenantId,
    tenant_id: norm.tenantId,
    tenant_binding_status: "BOUND",
  };
}

/**
 * Plan JSONL partition from fixture file contents. Ordering within each
 * destination stream matches source line order (stable subsequence).
 */
export function planJsonlPartition(input: {
  component: string;
  sourceText: string;
  explicitTenantsByLine?: Record<number, string | null>;
}): JsonlPartitionPlan {
  const lines = input.sourceText.split(/\r?\n/).filter((l) => l.length > 0);
  const tenantStreams: Record<string, JsonlLinePlan[]> = {};
  const legacyStream: JsonlLinePlan[] = [];
  const reconcileStream: JsonlLinePlan[] = [];
  const seenHashes = new Set<string>();
  const duplicateLineHashes: string[] = [];
  let sawBound = false;
  let sawLegacy = false;

  lines.forEach((raw, lineIndex) => {
    const classified = classifyLine(
      lineIndex,
      raw,
      input.explicitTenantsByLine?.[lineIndex],
    );
    const { bucket, tenantId, ...linePlan } = classified;
    if (seenHashes.has(linePlan.lineHash)) {
      duplicateLineHashes.push(linePlan.lineHash);
    }
    seenHashes.add(linePlan.lineHash);

    if (bucket === "tenant" && tenantId) {
      sawBound = true;
      if (!tenantStreams[tenantId]) tenantStreams[tenantId] = [];
      tenantStreams[tenantId].push(linePlan);
    } else if (bucket === "reconcile") {
      reconcileStream.push(linePlan);
    } else {
      sawLegacy = true;
      legacyStream.push(linePlan);
    }
  });

  const mixedTrustDetected =
    (sawBound && sawLegacy) ||
    reconcileStream.length > 0 ||
    Object.keys(tenantStreams).length > 1 && sawLegacy;

  return Object.freeze({
    schema: "rick.tenant-data-migration.d3-jsonl-plan.v1" as const,
    migrationVersion: D3_MIGRATION_VERSION,
    component: input.component,
    sourceHash: crypto.createHash("sha256").update(input.sourceText).digest("hex"),
    wouldMutate: false as const,
    simulated: true as const,
    orderingPreserved: true as const,
    rotationSuffix: JSONL_PARTITION_STRATEGY.rotationSuffix,
    tenantStreams,
    legacyStream,
    reconcileStream,
    mixedTrustDetected,
    duplicateLineHashes: [...new Set(duplicateLineHashes)].sort(),
    sourcePreserved: true as const,
    deterministic: true as const,
  });
}

export function planJsonlPartitionFromFile(input: {
  component: string;
  filePath: string;
  fixtureRoot: string;
  explicitTenantsByLine?: Record<number, string | null>;
}):
  | { ok: true; plan: JsonlPartitionPlan }
  | { ok: false; reason: string } {
  if (isLiveDurablePath(input.filePath)) {
    return { ok: false, reason: "live_hermes_path_forbidden" };
  }
  const within = assertWithinRoot(input.fixtureRoot, path.relative(input.fixtureRoot, input.filePath) || ".");
  if (!within.ok) return { ok: false, reason: within.reason };
  const text = fs.readFileSync(input.filePath, "utf8");
  return {
    ok: true,
    plan: planJsonlPartition({
      component: input.component,
      sourceText: text,
      explicitTenantsByLine: input.explicitTenantsByLine,
    }),
  };
}

/**
 * Simulate rotation + split write under fixture root.
 * Source file is copied to rotation suffix; original content is NOT destroyed.
 */
export function writeSimulatedJsonlPartition(input: {
  fixtureRoot: string;
  sourceRelative: string;
  plan: JsonlPartitionPlan;
  destRelativeFile: string;
}):
  | {
      ok: true;
      written: string[];
      rotatedCopy: string | null;
      sourceDestroyed: false;
      orderingOk: true;
    }
  | { ok: false; reason: string } {
  if (isLiveDurablePath(input.fixtureRoot)) {
    return { ok: false, reason: "live_hermes_path_forbidden" };
  }

  const sourceFull = path.join(input.fixtureRoot, input.sourceRelative);
  const withinSrc = assertWithinRoot(input.fixtureRoot, input.sourceRelative);
  if (!withinSrc.ok) return { ok: false, reason: withinSrc.reason };

  let rotatedCopy: string | null = null;
  if (fs.existsSync(sourceFull)) {
    rotatedCopy = sourceFull + input.plan.rotationSuffix;
    fs.copyFileSync(sourceFull, rotatedCopy);
  }

  const written: string[] = [];

  const writeStream = (rel: string, lines: JsonlLinePlan[]) => {
    const full = path.join(input.fixtureRoot, rel);
    const within = assertWithinRoot(input.fixtureRoot, rel);
    if (!within.ok) throw new Error(within.reason);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    // Preserve source order (already subsequence of lineIndex ascending)
    const ordered = [...lines].sort((a, b) => a.lineIndex - b.lineIndex);
    fs.writeFileSync(
      full,
      ordered.map((l) => l.raw).join("\n") + (ordered.length ? "\n" : ""),
      "utf8",
    );
    written.push(full);
    // Verify ordering
    for (let i = 1; i < ordered.length; i++) {
      if (ordered[i].lineIndex < ordered[i - 1].lineIndex) {
        throw new Error("ordering_violation");
      }
    }
  };

  try {
    for (const [tenantId, lines] of Object.entries(input.plan.tenantStreams)) {
      const rel = designedTenantStorePath(
        tenantId,
        "worker_events",
        input.destRelativeFile,
      );
      writeStream(rel, lines);
    }
    if (input.plan.legacyStream.length > 0) {
      writeStream(
        designedLegacyStorePath(input.destRelativeFile),
        input.plan.legacyStream,
      );
    }
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : String(e),
    };
  }

  return {
    ok: true,
    written,
    rotatedCopy,
    sourceDestroyed: false,
    orderingOk: true,
  };
}

export function verifyJsonlOrdering(lines: JsonlLinePlan[]): boolean {
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].lineIndex < lines[i - 1].lineIndex) return false;
  }
  return true;
}

export function jsonlPartitionStrategyId(): string {
  return JSONL_PARTITION_STRATEGY.strategy;
}

export { hashFile as hashJsonlSourceFile };
