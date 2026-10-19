/**
 * The real lookups for the supply-chain checks: OSV (known vulnerabilities and malicious-package records) and the npm and PyPI registries.
 * Every call has a time limit; a lookup that cannot be made THROWS (the callers fail closed). The hosts can be pointed at a stand-in server with
 * RICK_OSV_URL, RICK_NPM_REGISTRY_URL and RICK_PYPI_URL (tests do).
 */
import { severityWord, type OsvBatch, type OsvVuln, type Registry } from "./supply-chain";

export type IoOptions = { timeoutMs?: number; env?: NodeJS.ProcessEnv; sleep?: (ms: number) => Promise<void> };

export function makeIo(opts: IoOptions = {}): { osv: OsvBatch; registry: Registry } {
  const env = opts.env ?? process.env;
  const OSV = (env.RICK_OSV_URL || "https://api.osv.dev").replace(/\/$/, "");
  const NPM = (env.RICK_NPM_REGISTRY_URL || "https://registry.npmjs.org").replace(/\/$/, "");
  const PYPI = (env.RICK_PYPI_URL || "https://pypi.org").replace(/\/$/, "");
  const limit = opts.timeoutMs ?? 20_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function getJson(url: string, init?: RequestInit): Promise<{ status: number; json: unknown }> {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(limit) });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }

  const details = new Map<string, OsvVuln>();
  async function detail(id: string, pkg: string): Promise<OsvVuln> {
    const key = `${id}|${pkg}`;
    const cached = details.get(key);
    if (cached) return cached;
    let last: unknown = null;
    // a few tries: a dropped or rate-limited request must never look like "no vulnerabilities"
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await getJson(`${OSV}/v1/vulns/${encodeURIComponent(id)}`);
        if (r.status !== 200 || !r.json || typeof r.json !== "object") throw new Error(`OSV detail for ${id}: HTTP ${r.status}`);
        const j = r.json as { summary?: string; database_specific?: { severity?: string }; severity?: Array<{ type?: string; score?: string }>; affected?: Array<{ package?: { name?: string }; ranges?: Array<{ events?: Array<{ fixed?: string }> }> }> };
        const fixed = (j.affected ?? [])
          .filter((a) => !a.package?.name || a.package.name.toLowerCase() === pkg.toLowerCase())
          .flatMap((a) => (a.ranges ?? []).flatMap((rg) => (rg.events ?? []).map((e) => e.fixed).filter((x): x is string => Boolean(x))));
        const v: OsvVuln = { id, summary: j.summary, severity: severityWord(j.database_specific?.severity, j.severity), fixed: [...new Set(fixed)] };
        details.set(key, v);
        return v;
      } catch (error) {
        last = error;
        await sleep(300 * (attempt + 1));
      }
    }
    throw last instanceof Error ? last : new Error(`OSV detail for ${id} failed`);
  }

  const osv: OsvBatch = async (queries) => {
    const hits: string[][] = [];
    for (let i = 0; i < queries.length; i += 200) {
      const chunk = queries.slice(i, i + 200);
      const r = await getJson(`${OSV}/v1/querybatch`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ queries: chunk.map((q) => ({ package: { name: q.name, ecosystem: q.ecosystem }, version: q.version })) }) });
      const results = (r.json as { results?: Array<{ vulns?: Array<{ id: string }> }> } | null)?.results;
      if (r.status !== 200 || !Array.isArray(results) || results.length !== chunk.length) throw new Error(`OSV batch: HTTP ${r.status}`);
      for (const res of results) hits.push((res.vulns ?? []).map((v) => v.id));
    }
    const out: OsvVuln[][] = [];
    for (let k = 0; k < queries.length; k++) {
      const row: OsvVuln[] = [];
      for (const id of hits[k]!) row.push(await detail(id, queries[k]!.name)); // one after another: many parallel requests get dropped
      out.push(row);
    }
    return out;
  };

  const registry: Registry = async (eco, name, version) => {
    if (eco === "npm") {
      const r = await getJson(`${NPM}/${name.replace("/", "%2F")}/${encodeURIComponent(version)}`);
      if (r.status === 404) return { license: null, exists: false };
      if (r.status !== 200 || !r.json || typeof r.json !== "object") throw new Error(`registry: HTTP ${r.status}`);
      const lic = (r.json as { license?: string | { type?: string } }).license;
      return { license: typeof lic === "string" ? lic : lic?.type ?? null, exists: true };
    }
    const r = await getJson(`${PYPI}/pypi/${encodeURIComponent(name)}/${encodeURIComponent(version)}/json`);
    if (r.status === 404) return { license: null, exists: false };
    if (r.status !== 200 || !r.json || typeof r.json !== "object") throw new Error(`registry: HTTP ${r.status}`);
    const info = (r.json as { info?: { license?: string; license_expression?: string; classifiers?: string[] } }).info ?? {};
    const fromClassifier = (info.classifiers ?? []).find((c) => c.startsWith("License :: OSI Approved ::"))?.split("::").pop()?.trim() ?? null;
    return { license: info.license_expression || (info.license && info.license.length < 80 ? info.license : null) || fromClassifier, exists: true };
  };
  return { osv, registry };
}
