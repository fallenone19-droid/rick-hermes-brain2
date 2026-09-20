/**
 * GAP-03 flat historical workers remediation — READ_ONLY inventory + quarantine receipts.
 * Authorized under APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS.
 * No residual ACCEPT. No deletion. No D6 historical rewrite.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { gap03FlatHistoricalRemediationAuthorized } from "./gap03-flat-historical-auth";

const TENANT_HINT =
  /tenantId|TENANT_|tenants\/|fixture.?tenant|cross.?tenant/i;

export type FlatWorkersInventoryEntry = {
  relativePath: string;
  absPath: string;
  bytes: number;
  sha256: string;
  tag: "TENANT_BEARING" | "UNKNOWN" | "EMPTY";
  sampleKinds: string[];
};

export type FlatWorkersInventoryReceipt = {
  generatedAt: string;
  root: string;
  entries: FlatWorkersInventoryEntry[];
  TENANT_BEARING_FILE_COUNT: number;
  TENANT_OWNERSHIP_DETERMINABLE: false;
  DELETION_REQUIRED: false;
  sideEffectFree: true;
  authorized: boolean;
};

export type FlatWorkersQuarantineReceipt = {
  generatedAt: string;
  authorized: boolean;
  quarantineMode: "MULTI_FAIL_CLOSE_HISTORICAL_FLAT_WORKERS_READ";
  multiHistoricalFlatWorkersDenied: true;
  newFlatWritesForbidden: true;
  deletionExecuted: false;
  migrationExecuted: false;
  residualAcceptanceExecuted: false;
  notes: string[];
};

function exists(p: string): boolean {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

/** Exact flat workers historical inventory (READ_ONLY). */
export function inventoryFlatHistoricalWorkers(
  cwd = process.cwd(),
): FlatWorkersInventoryReceipt {
  const root = path.join(cwd, ".hermes", "memory", "workers");
  const entries: FlatWorkersInventoryEntry[] = [];
  if (exists(root)) {
    let names: string[] = [];
    try {
      names = fs.readdirSync(root);
    } catch {
      names = [];
    }
    for (const name of names) {
      const abs = path.join(root, name);
      let st: fs.Stats;
      try {
        st = fs.lstatSync(abs);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      let sample = "";
      let sha256 = "";
      try {
        const buf = fs.readFileSync(abs);
        sha256 = createHash("sha256").update(buf).digest("hex");
        if (st.size > 0 && st.size < 512_000 && /\.(json|jsonl|md|txt|log)$/i.test(name)) {
          sample = buf.toString("utf8").slice(0, 4000);
        }
      } catch {
        sample = "";
        sha256 = "UNREADABLE";
      }
      const kinds = new Set<string>();
      for (const line of sample.split("\n")) {
        const m = /"kind"\s*:\s*"([^"]+)"/.exec(line);
        if (m) kinds.add(m[1]!);
      }
      let tag: FlatWorkersInventoryEntry["tag"] = "UNKNOWN";
      if (!sample.trim()) tag = "EMPTY";
      else if (TENANT_HINT.test(sample)) tag = "TENANT_BEARING";
      entries.push({
        relativePath: path.posix.join("memory/workers", name),
        absPath: abs,
        bytes: st.size,
        sha256,
        tag,
        sampleKinds: [...kinds],
      });
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    root,
    entries,
    TENANT_BEARING_FILE_COUNT: entries.filter((e) => e.tag === "TENANT_BEARING")
      .length,
    TENANT_OWNERSHIP_DETERMINABLE: false,
    DELETION_REQUIRED: false,
    sideEffectFree: true,
    authorized: gap03FlatHistoricalRemediationAuthorized(),
  };
}

/** Quarantine receipt — documents MULTI fail-close; does not mutate disk. */
export function buildFlatWorkersQuarantineReceipt(): FlatWorkersQuarantineReceipt {
  return {
    generatedAt: new Date().toISOString(),
    authorized: gap03FlatHistoricalRemediationAuthorized(),
    quarantineMode: "MULTI_FAIL_CLOSE_HISTORICAL_FLAT_WORKERS_READ",
    multiHistoricalFlatWorkersDenied: true,
    newFlatWritesForbidden: true,
    deletionExecuted: false,
    migrationExecuted: false,
    residualAcceptanceExecuted: false,
    notes: [
      "Historical flat .hermes/memory/workers/* denied under MULTI reads",
      "C2B NEW writes remain fail-closed to flat path",
      "Files left on disk (no delete)",
      "ACCEPT_GAP_03_RESIDUAL_hermes_tree does not clear flat residue",
      "hermes_host_runtime separated as class C HOST_GLOBAL_BY_DESIGN",
    ],
  };
}
