/**
 * Memory / retrieval fixtures — in-memory only; never claim live store isolation.
 */
import { FIXTURE_TENANT_A, FIXTURE_TENANT_B } from "./types";
import { validateTenantContext } from "./tenant-context";

export type MemoryDoc = {
  id: string;
  tenantId: string;
  text: string;
  embedding?: number[];
};

export type FixtureMemoryStore = {
  upsert(doc: MemoryDoc): { ok: boolean; reason?: string };
  retrieve(tenantId: string | null | undefined, query: string): {
    ok: boolean;
    hits: MemoryDoc[];
    reason?: string;
  };
  semanticSearch(tenantId: string | null | undefined, vector: number[]): {
    ok: boolean;
    hits: MemoryDoc[];
    reason?: string;
  };
  cacheGet(tenantId: string, key: string): { ok: boolean; value?: string; reason?: string };
  cacheSet(tenantId: string, key: string, value: string): { ok: boolean; reason?: string };
  cacheInvalidate(tenantId: string, key: string): { ok: boolean; reason?: string };
};

function toyEmbed(text: string): number[] {
  const v = [0, 0, 0, 0];
  for (let i = 0; i < text.length; i++) {
    v[i % 4]! += text.charCodeAt(i);
  }
  return v;
}

function cos(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function createFixtureMemoryStore(): FixtureMemoryStore {
  const docs: MemoryDoc[] = [];
  const cache = new Map<string, string>();
  const cacheKey = (tenantId: string, key: string) => `${tenantId}::${key}`;

  return {
    upsert(doc) {
      const v = validateTenantContext({
        tenantId: doc.tenantId,
        allowOnlyFixtures: true,
      });
      if (!v.ok) return { ok: false, reason: v.reason };
      const emb = doc.embedding ?? toyEmbed(doc.text);
      const idx = docs.findIndex(
        (d) => d.id === doc.id && d.tenantId === doc.tenantId,
      );
      const next = { ...doc, embedding: emb };
      if (idx >= 0) docs[idx] = next;
      else docs.push(next);
      return { ok: true };
    },
    retrieve(tenantId, query) {
      const v = validateTenantContext({
        tenantId: tenantId ?? "",
        allowOnlyFixtures: true,
      });
      if (!v.ok) return { ok: false, hits: [], reason: v.reason };
      const q = query.toLowerCase();
      const hits = docs.filter(
        (d) => d.tenantId === tenantId && d.text.toLowerCase().includes(q),
      );
      return { ok: true, hits };
    },
    semanticSearch(tenantId, vector) {
      const v = validateTenantContext({
        tenantId: tenantId ?? "",
        allowOnlyFixtures: true,
      });
      if (!v.ok) return { ok: false, hits: [], reason: v.reason };
      const scored = docs
        .filter((d) => d.tenantId === tenantId)
        .map((d) => ({ d, s: cos(vector, d.embedding ?? []) }))
        .sort((a, b) => b.s - a.s);
      return { ok: true, hits: scored.map((x) => x.d) };
    },
    cacheGet(tenantId, key) {
      const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
      if (!v.ok) return { ok: false, reason: v.reason };
      const val = cache.get(cacheKey(tenantId, key));
      if (val === undefined) {
        // Sibling collision check
        const sibling =
          tenantId === FIXTURE_TENANT_A ? FIXTURE_TENANT_B : FIXTURE_TENANT_A;
        if (cache.has(cacheKey(sibling, key))) {
          return { ok: false, reason: "SIBLING_CACHE_COLLISION_BLOCKED" };
        }
        return { ok: false, reason: "NOT_FOUND" };
      }
      return { ok: true, value: val };
    },
    cacheSet(tenantId, key, value) {
      const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
      if (!v.ok) return { ok: false, reason: v.reason };
      cache.set(cacheKey(tenantId, key), value);
      return { ok: true };
    },
    cacheInvalidate(tenantId, key) {
      const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
      if (!v.ok) return { ok: false, reason: v.reason };
      cache.delete(cacheKey(tenantId, key));
      // Must not wipe sibling
      return { ok: true };
    },
  };
}

export function proveMemoryCrossTenantDenial(): {
  siblingMemoryDenied: boolean;
  semanticScoped: boolean;
  noContextFailsClosed: boolean;
  cacheBound: boolean;
} {
  const mem = createFixtureMemoryStore();
  mem.upsert({
    id: "m1",
    tenantId: FIXTURE_TENANT_B,
    text: "tenant b confidential memory alpha",
  });
  mem.upsert({
    id: "m2",
    tenantId: FIXTURE_TENANT_A,
    text: "tenant a public note",
  });
  const sibling = mem.retrieve(FIXTURE_TENANT_A, "confidential");
  const semantic = mem.semanticSearch(
    FIXTURE_TENANT_A,
    toyEmbed("confidential memory alpha"),
  );
  const noCtx = mem.retrieve(null, "note");
  mem.cacheSet(FIXTURE_TENANT_B, "q1", "b-result");
  const cacheA = mem.cacheGet(FIXTURE_TENANT_A, "q1");
  return {
    siblingMemoryDenied: sibling.ok && sibling.hits.length === 0,
    semanticScoped: semantic.ok && !semantic.hits.some((h) => h.tenantId === FIXTURE_TENANT_B),
    noContextFailsClosed: !noCtx.ok,
    cacheBound: !cacheA.ok,
  };
}
