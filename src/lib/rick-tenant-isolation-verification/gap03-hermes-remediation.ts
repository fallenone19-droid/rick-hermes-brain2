/**
 * GAP-03 hermes_tree remediation — READ_ONLY inventory + fail-closed managed reads.
 * Authorized under APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS.
 * No residual ACCEPT. No historical rewrite. No full Hermes redesign.
 */
import fs from "node:fs";
import path from "node:path";

export const HERMES_BUCKET_IDS = [
  "hermes_managed_tenant_memory",
  "hermes_legacy_unbound",
  "hermes_host_runtime",
  "hermes_flat_historical_residue",
] as const;

export type HermesBucketId = (typeof HERMES_BUCKET_IDS)[number];

export type HermesContentTag =
  | "TENANT_BEARING"
  | "HOST_OPS"
  | "UNKNOWN"
  | "EMPTY"
  | "PARTITIONED_MANAGED";

export type HermesInventoryEntry = {
  relativePath: string;
  absPath: string;
  tag: HermesContentTag;
  reason: string;
};

export type HermesReadPathDisposition =
  | "HOST_OPS_OK"
  | "MUST_TENANT_SCOPE"
  | "MUST_FAIL_CLOSED"
  | "FIXTURE_ONLY"
  | "DEAD";

export type HermesReadPathSurveyRow = {
  module: string;
  symbol: string;
  disposition: HermesReadPathDisposition;
  notes: string;
};

const TENANT_HINT =
  /tenant|TENANT_|tenants\/|legacy-unbound|fixture.?tenant|cross.?tenant/i;

/** Bucket path candidates (durable only; no create-on-read). */
export function resolveHermesBucketCandidates(
  cwd = process.cwd(),
): Record<HermesBucketId, string[]> {
  const hermes = path.join(cwd, ".hermes");
  return {
    hermes_managed_tenant_memory: [path.join(hermes, "memory", "tenants")],
    hermes_legacy_unbound: [path.join(hermes, "memory", "legacy-unbound")],
    hermes_host_runtime: [
      path.join(hermes, "skills"),
      path.join(hermes, "development"),
      path.join(hermes, "sandbox-work"),
      path.join(hermes, "foundation-gate.json"),
    ],
    hermes_flat_historical_residue: [
      path.join(hermes, "memory"), // inspected with exclude of tenants/ + legacy-unbound/
    ],
  };
}

function exists(p: string): boolean {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

function tagFile(rel: string, sample: string): HermesContentTag {
  if (!sample || sample.trim().length === 0) return "EMPTY";
  if (rel.startsWith("memory/tenants/") || rel.includes("/tenants/")) {
    return "PARTITIONED_MANAGED";
  }
  if (rel.startsWith("memory/legacy-unbound/")) return "PARTITIONED_MANAGED";
  if (TENANT_HINT.test(rel) || TENANT_HINT.test(sample.slice(0, 4000))) {
    return "TENANT_BEARING";
  }
  if (
    rel.startsWith("skills/") ||
    rel.startsWith("development/") ||
    rel.startsWith("sandbox-work/") ||
    /rick-node-identity|foundation-gate|rick-firewall|rick-autonomy/.test(rel)
  ) {
    return "HOST_OPS";
  }
  return "UNKNOWN";
}

/**
 * READ_ONLY depth-bounded inventory of .hermes (no mkdir/write).
 * Skips huge binary-looking files; samples text only.
 */
export function inventoryHermesFlatHistorical(
  cwd = process.cwd(),
  opts?: { maxFiles?: number; maxDepth?: number },
): {
  generatedAt: string;
  root: string;
  entries: HermesInventoryEntry[];
  truncated: boolean;
  sideEffectFree: true;
} {
  const maxFiles = opts?.maxFiles ?? 400;
  const maxDepth = opts?.maxDepth ?? 5;
  const root = path.join(cwd, ".hermes");
  const entries: HermesInventoryEntry[] = [];
  let truncated = false;

  function walk(dir: string, depth: number) {
    if (entries.length >= maxFiles) {
      truncated = true;
      return;
    }
    if (!exists(dir) || depth > maxDepth) return;
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (entries.length >= maxFiles) {
        truncated = true;
        return;
      }
      const abs = path.join(dir, name);
      let st: fs.Stats;
      try {
        st = fs.lstatSync(abs);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        walk(abs, depth + 1);
        continue;
      }
      if (!st.isFile()) continue;
      const rel = path.relative(root, abs).split(path.sep).join("/");
      // Skip partitioned managed trees from "flat historical" focus list tagging,
      // but still record them as PARTITIONED_MANAGED for completeness.
      let sample = "";
      try {
        if (st.size > 0 && st.size < 512_000 && /\.(json|jsonl|md|txt|log)$/i.test(name)) {
          sample = fs.readFileSync(abs, "utf8").slice(0, 4000);
        }
      } catch {
        sample = "";
      }
      entries.push({
        relativePath: rel,
        absPath: abs,
        tag: tagFile(rel, sample),
        reason: rel.startsWith("memory/tenants/")
          ? "managed tenant partition"
          : rel.startsWith("memory/legacy-unbound/")
            ? "legacy-unbound partition"
            : "read-only sample tag",
      });
    }
  }

  if (exists(root)) walk(root, 0);

  return {
    generatedAt: new Date().toISOString(),
    root,
    entries,
    truncated,
    sideEffectFree: true,
  };
}

/** Static survey of known whole-tree / coarse hermes read surfaces. */
export function surveyHermesWholeTreeReadPaths(): HermesReadPathSurveyRow[] {
  return [
    {
      module: "src/lib/rick-tenant-isolation-verification/component-classifier.ts",
      symbol: "inspectSharedComponent(hermes_tree)",
      disposition: "HOST_OPS_OK",
      notes: "Remediated: rollup only; buckets classified separately",
    },
    {
      module: "src/lib/rick-tenant-isolation-propagation/c2b-hermes-io.ts",
      symbol: "readC2bHermesText",
      disposition: "MUST_TENANT_SCOPE",
      notes: "Partitioned read; MULTI workers historical flat fail-closed; LEGACY_UNBOUND/SO may fall back unless MULTI",
    },
    {
      module: "src/lib/rick-tenant-isolation-propagation/c2b-hermes-io.ts",
      symbol: "writeC2bHermesText",
      disposition: "MUST_FAIL_CLOSED",
      notes: "Never writes flat historical path",
    },
    {
      module: "src/lib/skills.ts",
      symbol: "walk skills root",
      disposition: "HOST_OPS_OK",
      notes: "Host capability catalog (.hermes/skills)",
    },
    {
      module: "src/lib/rick-development-supervisor/stage-audit.ts",
      symbol: "AUDITS_ROOT read/write",
      disposition: "HOST_OPS_OK",
      notes: "Host stage audits; see audit-logs remediation",
    },
    {
      module: "src/lib/rick-tenant-isolation-verification/gap03-hermes-read-guard.ts",
      symbol: "assertHermesManagedPathReadable",
      disposition: "MUST_FAIL_CLOSED",
      notes: "MULTI: deny cross-tenant managed partition reads",
    },
  ];
}

export function summarizeHermesInventory(
  inv: ReturnType<typeof inventoryHermesFlatHistorical>,
): Record<HermesContentTag, number> {
  const counts: Record<HermesContentTag, number> = {
    TENANT_BEARING: 0,
    HOST_OPS: 0,
    UNKNOWN: 0,
    EMPTY: 0,
    PARTITIONED_MANAGED: 0,
  };
  for (const e of inv.entries) counts[e.tag]++;
  return counts;
}
