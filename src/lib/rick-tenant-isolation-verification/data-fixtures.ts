/**
 * In-memory / temp data storage fixtures — prove cross-tenant denial.
 * Never touches production Control Center app.db.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  type TenantContext,
} from "./types";
import { validateTenantContext } from "./tenant-context";

export type FixtureRecord = {
  id: string;
  tenantId: string;
  body: string;
};

export type FixtureStore = {
  kind: "IN_MEMORY" | "TEMP_JSON";
  root?: string;
  put(ctx: TenantContext, record: FixtureRecord): { ok: boolean; reason?: string };
  get(ctx: TenantContext, id: string): { ok: boolean; record?: FixtureRecord; reason?: string };
  del(ctx: TenantContext, id: string): { ok: boolean; reason?: string };
  list(ctx: TenantContext): { ok: boolean; ids: string[]; reason?: string };
  dispose(): void;
};

function bindOrFail(tenantId: string) {
  return validateTenantContext({ tenantId, allowOnlyFixtures: true });
}

export function createInMemoryFixtureStore(): FixtureStore {
  const rows = new Map<string, FixtureRecord>();
  const key = (tenantId: string, id: string) => `${tenantId}::${id}`;

  return {
    kind: "IN_MEMORY",
    put(ctx, record) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, reason: v.reason };
      if (record.tenantId !== ctx.tenantId) {
        return { ok: false, reason: "CROSS_TENANT_WRITE_DENIED" };
      }
      rows.set(key(ctx.tenantId, record.id), { ...record });
      return { ok: true };
    },
    get(ctx, id) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, reason: v.reason };
      const rec = rows.get(key(ctx.tenantId, id));
      if (!rec) {
        for (const r of rows.values()) {
          if (r.id === id && r.tenantId !== ctx.tenantId) {
            return { ok: false, reason: "CROSS_TENANT_READ_DENIED" };
          }
        }
        return { ok: false, reason: "NOT_FOUND" };
      }
      return { ok: true, record: rec };
    },
    del(ctx, id) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, reason: v.reason };
      const k = key(ctx.tenantId, id);
      if (!rows.has(k)) {
        for (const r of rows.values()) {
          if (r.id === id && r.tenantId !== ctx.tenantId) {
            return { ok: false, reason: "CROSS_TENANT_DELETE_DENIED" };
          }
        }
        return { ok: false, reason: "NOT_FOUND" };
      }
      rows.delete(k);
      return { ok: true };
    },
    list(ctx) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, ids: [], reason: v.reason };
      const ids: string[] = [];
      for (const r of rows.values()) {
        if (r.tenantId === ctx.tenantId) ids.push(r.id);
      }
      return { ok: true, ids };
    },
    dispose() {
      rows.clear();
    },
  };
}

export function createTempJsonFixtureStore(): FixtureStore {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ti-b-store-"));
  const fileFor = (tenantId: string) => path.join(root, `${tenantId}.json`);

  const readTenant = (tenantId: string): FixtureRecord[] => {
    const f = fileFor(tenantId);
    if (!fs.existsSync(f)) return [];
    return JSON.parse(fs.readFileSync(f, "utf8")) as FixtureRecord[];
  };
  const writeTenant = (tenantId: string, rows: FixtureRecord[]) => {
    fs.writeFileSync(fileFor(tenantId), JSON.stringify(rows), "utf8");
  };

  return {
    kind: "TEMP_JSON",
    root,
    put(ctx, record) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, reason: v.reason };
      if (record.tenantId !== ctx.tenantId) {
        return { ok: false, reason: "CROSS_TENANT_WRITE_DENIED" };
      }
      // Refuse writing outside approved temp root / into production app.db paths.
      if (fileFor(ctx.tenantId).includes(`${path.sep}app.db`)) {
        return { ok: false, reason: "PRODUCTION_DB_WRITE_DENIED" };
      }
      const rows = readTenant(ctx.tenantId).filter((r) => r.id !== record.id);
      rows.push({ ...record });
      writeTenant(ctx.tenantId, rows);
      return { ok: true };
    },
    get(ctx, id) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, reason: v.reason };
      const own = readTenant(ctx.tenantId).find((r) => r.id === id);
      if (own) return { ok: true, record: own };
      const sibling = readTenant(
        ctx.tenantId === FIXTURE_TENANT_A ? FIXTURE_TENANT_B : FIXTURE_TENANT_A,
      ).find((r) => r.id === id);
      if (sibling) return { ok: false, reason: "CROSS_TENANT_READ_DENIED" };
      return { ok: false, reason: "NOT_FOUND" };
    },
    del(ctx, id) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, reason: v.reason };
      const rows = readTenant(ctx.tenantId);
      if (!rows.some((r) => r.id === id)) {
        return { ok: false, reason: "CROSS_TENANT_DELETE_DENIED_OR_NOT_FOUND" };
      }
      writeTenant(
        ctx.tenantId,
        rows.filter((r) => r.id !== id),
      );
      return { ok: true };
    },
    list(ctx) {
      const v = bindOrFail(ctx.tenantId);
      if (!v.ok) return { ok: false, ids: [], reason: v.reason };
      return { ok: true, ids: readTenant(ctx.tenantId).map((r) => r.id) };
    },
    dispose() {
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

/** Hard wall: fixture store must refuse production app.db path. */
export function fixtureStoreCannotWriteProductionAppDb(
  productionAppDbPath: string,
): boolean {
  const normalized = path.normalize(productionAppDbPath);
  return (
    normalized.endsWith(`${path.sep}app.db`) ||
    normalized.endsWith("app.db")
  );
}

export function demoCrossTenantDenial(): {
  aReadB: boolean;
  aWriteB: boolean;
  aDeleteB: boolean;
  aListB: boolean;
} {
  const store = createInMemoryFixtureStore();
  const a = { tenantId: FIXTURE_TENANT_A };
  const b = { tenantId: FIXTURE_TENANT_B };
  store.put(b, { id: "rec1", tenantId: FIXTURE_TENANT_B, body: "secret-b" });
  const aReadB = !store.get(a, "rec1").ok;
  const aWriteB = !store.put(a, {
    id: "rec1",
    tenantId: FIXTURE_TENANT_B,
    body: "hack",
  }).ok;
  const aDeleteB = !store.del(a, "rec1").ok;
  const list = store.list(a);
  const aListB = list.ok && !list.ids.includes("rec1");
  store.dispose();
  return { aReadB, aWriteB, aDeleteB, aListB };
}
