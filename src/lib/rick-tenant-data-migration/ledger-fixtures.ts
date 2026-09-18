/**
 * TI-D4 synthetic ledger / claim / processedKeys / recovery fixtures.
 * Temp directories only — no live .hermes mutation.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFixtureVersionMarker, writeVersionMarker } from "./version-model";
import { D4_MIGRATION_VERSION, D4_SCHEMA_VERSION } from "./ledger-design";

export type D4FixtureBundle = {
  root: string;
  agoClaimsPath: string;
  processedKeysPath: string;
  recoveryDir: string;
  mixedTrustClaimsPath: string;
  crossTenantClaimsPath: string;
  ambiguousClaimsPath: string;
  versionMarkerPath: string;
  partialMarkerPath: string;
  backupDir: string;
  sourceAgoHash: string;
  sourceProcessedHash: string;
};

function writeJson(p: string, data: unknown) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
}

export function createD4SyntheticFixtures(baseDir?: string): D4FixtureBundle {
  const root =
    baseDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "rick-ti-d4-fixtures-"));
  fs.mkdirSync(root, { recursive: true });

  const agoClaimsPath = path.join(root, "shared", "ago", "claims.json");
  writeJson(agoClaimsPath, {
    claims: [
      { key: "op:shared-1", status: "completed" },
      { key: "op:shared-2", status: "claimed" },
      {
        key: "op:bound-a",
        status: "completed",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
      {
        key: "op:bound-b",
        status: "claimed",
        tenant_id: "tenant-b",
        provenBinding: true,
      },
      {
        key: "op:same-raw",
        status: "completed",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
      {
        key: "op:same-raw",
        status: "completed",
        tenant_id: "tenant-b",
        provenBinding: true,
      },
      {
        key: "op:rick-unproven",
        status: "open",
        tenant_id: "rick",
        provenBinding: false,
      },
    ],
  });

  const processedKeysPath = path.join(
    root,
    "shared",
    "workers",
    "processedKeys.json",
  );
  writeJson(processedKeysPath, {
    processedKeys: [
      { key: "pk:legacy-1" },
      { key: "pk:legacy-2" },
      {
        key: "pk:same-raw",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
      {
        key: "pk:same-raw",
        tenant_id: "tenant-b",
        provenBinding: true,
      },
      {
        key: "pk:xref:tenant-b:foreign",
        tenant_id: "tenant-a",
        provenBinding: true,
        rawKey: "xref:tenant-b:foreign",
      },
    ],
  });

  const recoveryDir = path.join(root, "shared", "recovery");
  fs.mkdirSync(recoveryDir, { recursive: true });
  writeJson(path.join(recoveryDir, "history.json"), {
    records: [
      { id: "rec-legacy-1", kind: "retry" },
      {
        id: "rec-a-1",
        kind: "reconcile",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
      {
        id: "rec-b-1",
        kind: "crash-after-claim",
        tenant_id: "tenant-b",
        provenBinding: true,
        lastEffectUnknown: true,
      },
      {
        id: "rec-xref",
        kind: "retry",
        tenant_id: "tenant-a",
        provenBinding: true,
        rawKey: "xref:tenant-b:recovery-ref",
      },
    ],
  });

  const mixedTrustClaimsPath = path.join(root, "mixed", "claims.json");
  writeJson(mixedTrustClaimsPath, {
    claims: [
      { key: "mix-legacy" },
      {
        key: "mix-bound",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
    ],
  });

  const crossTenantClaimsPath = path.join(root, "xref", "claims.json");
  writeJson(crossTenantClaimsPath, {
    claims: [
      {
        key: "xref:tenant-b:claim-ref",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
      {
        key: "owner-b",
        tenant_id: "tenant-b",
        provenBinding: true,
      },
    ],
  });

  const ambiguousClaimsPath = path.join(root, "ambiguous", "claims.json");
  writeJson(ambiguousClaimsPath, {
    claims: [{ key: "amb1", tenant_id: " Tenant-A " }],
  });

  const versionMarkerPath = path.join(root, "_migration", "ledger-version.json");
  const marker = createFixtureVersionMarker({
    component: "ago_durable_ledger",
    migrationVersion: D4_MIGRATION_VERSION,
    designPhase: "TI-D4",
    locationClass: "FIXTURE",
  });
  writeVersionMarker(versionMarkerPath, marker);
  writeJson(path.join(root, "_migration", "schema-stamp.json"), {
    schema: D4_SCHEMA_VERSION,
    migrationVersion: D4_MIGRATION_VERSION,
    fixtureOnly: true,
  });

  const partialMarkerPath = path.join(root, "_migration", "partial-state.json");
  writeJson(partialMarkerPath, {
    state: "PARTIALLY_MIGRATED",
    fixtureOnly: true,
    note: "synthetic partial ledger partition for reconcile tests",
  });

  const backupDir = path.join(root, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  fs.copyFileSync(agoClaimsPath, path.join(backupDir, "ago-claims.json.bak"));
  fs.copyFileSync(
    processedKeysPath,
    path.join(backupDir, "processedKeys.json.bak"),
  );

  const sourceAgoHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(agoClaimsPath))
    .digest("hex");
  const sourceProcessedHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(processedKeysPath))
    .digest("hex");

  return {
    root,
    agoClaimsPath,
    processedKeysPath,
    recoveryDir,
    mixedTrustClaimsPath,
    crossTenantClaimsPath,
    ambiguousClaimsPath,
    versionMarkerPath,
    partialMarkerPath,
    backupDir,
    sourceAgoHash,
    sourceProcessedHash,
  };
}

export function d4FixtureContainsSecrets(root: string): boolean {
  const walk = (dir: string): boolean => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (walk(p)) return true;
      } else {
        const text = fs.readFileSync(p, "utf8").toLowerCase();
        if (
          /api[_-]?key|secret|password|token_live|sk-[a-z0-9]{20,}/i.test(text)
        ) {
          return true;
        }
      }
    }
    return false;
  };
  return walk(root);
}

export function destroyD4Fixtures(bundle: D4FixtureBundle) {
  fs.rmSync(bundle.root, { recursive: true, force: true });
}

export function hashD4File(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

export function isForbiddenLiveLedgerPath(p: string): boolean {
  const norm = path.normalize(p).replace(/\\/g, "/");
  return (
    norm.includes(".hermes/memory/rick-ordered-execution-claims.json") ||
    norm.includes(".hermes/memory/workers/store.json") ||
    (norm.includes(".hermes/development/recovery/") &&
      !norm.includes("supervisor/reviews"))
  );
}

export function assertHarnessForbidsLiveLedger(
  candidate: string,
): { ok: true } | { ok: false; reason: string } {
  if (isForbiddenLiveLedgerPath(candidate)) {
    return { ok: false, reason: "live_ledger_forbidden" };
  }
  return { ok: true };
}

/** Raw key fixtures for dry-run harness (maps fixture claim rows → classify input). */
export function fixtureRawKeysFromClaims(claimsPath: string): Array<{
  rawKey: string;
  claimedTenantId?: string | null;
  provenBinding?: boolean;
  ambiguous?: boolean;
}> {
  const data = JSON.parse(fs.readFileSync(claimsPath, "utf8")) as {
    claims: Array<{
      key: string;
      tenant_id?: string;
      provenBinding?: boolean;
      rawKey?: string;
    }>;
  };
  return data.claims.map((c) => {
    const claimed = c.tenant_id;
    const ambiguous =
      typeof claimed === "string" &&
      (/\s/.test(claimed) || claimed !== claimed.trim());
    return {
      rawKey: c.rawKey ?? c.key,
      claimedTenantId: claimed ?? null,
      provenBinding: c.provenBinding === true,
      ambiguous,
    };
  });
}

export function fixtureRawKeysFromProcessed(processedPath: string): Array<{
  rawKey: string;
  claimedTenantId?: string | null;
  provenBinding?: boolean;
}> {
  const data = JSON.parse(fs.readFileSync(processedPath, "utf8")) as {
    processedKeys: Array<{
      key: string;
      tenant_id?: string;
      provenBinding?: boolean;
      rawKey?: string;
    }>;
  };
  return data.processedKeys.map((p) => ({
    rawKey: p.rawKey ?? p.key,
    claimedTenantId: p.tenant_id ?? null,
    provenBinding: p.provenBinding === true,
  }));
}

export function fixtureRawKeysFromRecovery(recoveryHistoryPath: string): Array<{
  rawKey: string;
  claimedTenantId?: string | null;
  provenBinding?: boolean;
  lastEffectUnknown?: boolean;
}> {
  const data = JSON.parse(fs.readFileSync(recoveryHistoryPath, "utf8")) as {
    records: Array<{
      id: string;
      tenant_id?: string;
      provenBinding?: boolean;
      rawKey?: string;
      lastEffectUnknown?: boolean;
    }>;
  };
  return data.records.map((r) => ({
    rawKey: r.rawKey ?? r.id,
    claimedTenantId: r.tenant_id ?? null,
    provenBinding: r.provenBinding === true,
    lastEffectUnknown: r.lastEffectUnknown === true,
  }));
}
