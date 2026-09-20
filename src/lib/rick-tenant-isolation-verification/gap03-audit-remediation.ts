/**
 * GAP-03 audit_logs remediation — split hermes development audits from CC B plane.
 * READ_ONLY inventory. No residual ACCEPT. No historical rewrite required for Stage 605.
 */
import fs from "node:fs";
import path from "node:path";

export const HERMES_DEVELOPMENT_AUDITS_ID = "hermes_development_audits" as const;

export type AuditContentTag =
  | "TENANT_BEARING"
  | "HOST_STAGE_ONLY"
  | "UNKNOWN"
  | "EMPTY";

export type AuditInventoryEntry = {
  relativePath: string;
  absPath: string;
  tag: AuditContentTag;
  matchedHints: string[];
};

const TENANT_FIELD_HINTS = [
  /tenantId/i,
  /"tenant"/i,
  /TENANT_FIXTURE/i,
  /tenants\//i,
  /legacy-unbound/i,
  /cross[_-]?tenant/i,
];

export function hermesDevelopmentAuditsRoot(cwd = process.cwd()): string {
  return path.join(cwd, ".hermes", "development", "audits");
}

export function controlCenterAuditJsonlPath(cwd = process.cwd()): string {
  return path.join(cwd, "control-center", "data", "audit.jsonl");
}

/**
 * READ_ONLY inventory of .hermes/development/audits/<stageId>/AUDIT.json
 */
export function inventoryHermesDevelopmentAudits(
  cwd = process.cwd(),
  opts?: { maxFiles?: number },
): {
  generatedAt: string;
  root: string;
  entries: AuditInventoryEntry[];
  ccAuditJsonlExists: boolean;
  sideEffectFree: true;
  separationNote: string;
} {
  const maxFiles = opts?.maxFiles ?? 200;
  const root = hermesDevelopmentAuditsRoot(cwd);
  const entries: AuditInventoryEntry[] = [];

  function walk(dir: string) {
    if (entries.length >= maxFiles) return;
    if (!fs.existsSync(dir)) return;
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (entries.length >= maxFiles) return;
      const abs = path.join(dir, name);
      let st: fs.Stats;
      try {
        st = fs.statSync(abs);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(abs);
        continue;
      }
      if (!st.isFile()) continue;
      if (name !== "AUDIT.json") continue;
      let text = "";
      try {
        text = fs.readFileSync(abs, "utf8").slice(0, 100_000);
      } catch {
        text = "";
      }
      const matched: string[] = [];
      for (const re of TENANT_FIELD_HINTS) {
        if (re.test(text)) matched.push(re.source);
      }
      let tag: AuditContentTag = "HOST_STAGE_ONLY";
      if (!text.trim()) tag = "EMPTY";
      else if (matched.length > 0) tag = "TENANT_BEARING";
      else tag = "HOST_STAGE_ONLY";
      entries.push({
        relativePath: path.relative(root, abs).split(path.sep).join("/"),
        absPath: abs,
        tag,
        matchedHints: matched,
      });
    }
  }

  walk(root);

  return {
    generatedAt: new Date().toISOString(),
    root,
    entries,
    ccAuditJsonlExists: fs.existsSync(controlCenterAuditJsonlPath(cwd)),
    sideEffectFree: true,
    separationNote:
      "Hermes development audits are host/stage bookkeeping. CC audit_events/receipts remain under control_center_app_db (SHARED_BUT_SCOPED B). listAuditForTenant must not fall through to hermes development audits.",
  };
}

export type HermesAuditAccessMode = "SO" | "MULTI";

/**
 * Access policy: hermes development audits are NOT a customer tenant datastore API.
 * MULTI tenant-scoped request paths must not treat this directory as tenant data.
 */
export function assertHermesDevelopmentAuditAccess(input: {
  mode: HermesAuditAccessMode;
  asTenantDataApi?: boolean;
}):
  | { ok: true; disposition: "HOST_OPS_OK" }
  | { ok: false; code: "HERMES_AUDITS_NOT_TENANT_DATA_API"; detail: string } {
  if (input.mode === "MULTI" && input.asTenantDataApi === true) {
    return {
      ok: false,
      code: "HERMES_AUDITS_NOT_TENANT_DATA_API",
      detail:
        "MULTI tenant-scoped paths cannot use .hermes/development/audits as tenant audit data plane",
    };
  }
  return { ok: true, disposition: "HOST_OPS_OK" };
}

export function summarizeAuditInventory(
  inv: ReturnType<typeof inventoryHermesDevelopmentAudits>,
): Record<AuditContentTag, number> {
  const counts: Record<AuditContentTag, number> = {
    TENANT_BEARING: 0,
    HOST_STAGE_ONLY: 0,
    UNKNOWN: 0,
    EMPTY: 0,
  };
  for (const e of inv.entries) counts[e.tag]++;
  return counts;
}
