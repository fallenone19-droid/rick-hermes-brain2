/**
 * The models Cursor really lets THIS account use for cloud agents, read from Cursor's own list (GET /v1/models, read-only, no spend).
 * Rick used to hard-code `claude-4-sonnet-thinking`; Cursor answered HTTP 400 "Model '...' is not available or invalid" on every launch,
 * and Rick silently fell back to the cheap model for every loop task and retry. Every model name Rick uses is now checked against this
 * list, and one alert says so when a name is invalid.
 */
import type { CursorApiTransport } from "./adapters/cursor-cloud-worker-adapter";

export type AccountModel = { id: string; name: string | null };

/** Pure: accept the shapes Cursor's list may come in (array, {models}, {items}, {data}), of strings or objects with an id. */
export function parseModelList(json: unknown): AccountModel[] {
  const root = json as Record<string, unknown> | unknown[] | null;
  const arr: unknown[] = Array.isArray(root) ? root : Array.isArray((root as Record<string, unknown>)?.models) ? ((root as Record<string, unknown>).models as unknown[]) : Array.isArray((root as Record<string, unknown>)?.items) ? ((root as Record<string, unknown>).items as unknown[]) : Array.isArray((root as Record<string, unknown>)?.data) ? ((root as Record<string, unknown>).data as unknown[]) : [];
  const out: AccountModel[] = [];
  for (const m of arr) {
    if (typeof m === "string") out.push({ id: m, name: null });
    else if (m && typeof m === "object") {
      const o = m as Record<string, unknown>;
      const id = typeof o.id === "string" ? o.id : typeof o.name === "string" ? o.name : null;
      if (id) out.push({ id, name: typeof o.displayName === "string" ? o.displayName : typeof o.name === "string" && o.name !== id ? o.name : null });
    }
  }
  return out;
}

export type ModelListResult = { ok: true; models: AccountModel[] } | { ok: false; status: number; detail: string };

/** One read-only call. Never throws; never includes the key in what it returns. */
export async function fetchAccountModels(transport: CursorApiTransport): Promise<ModelListResult> {
  try {
    const res = await transport.request({ method: "GET", path: "/models" });
    if (res.status !== 200) return { ok: false, status: res.status, detail: JSON.stringify(res.json ?? "").slice(0, 200) };
    const models = parseModelList(res.json);
    return models.length ? { ok: true, models } : { ok: false, status: 200, detail: "the list came back empty or in a shape I cannot read" };
  } catch (e) {
    return { ok: false, status: 0, detail: e instanceof Error ? e.message.slice(0, 160) : String(e).slice(0, 160) };
  }
}

/** Pure: which of the names Rick uses are NOT in the account's list. */
export function invalidModels(used: readonly string[], available: readonly AccountModel[]): string[] {
  const ids = new Set(available.map((m) => m.id));
  return [...new Set(used)].filter((u) => !ids.has(u));
}

export const MODEL_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

export type ModelCheckPlan = { lines: string[]; alert: string | null; invalid: string[]; recovered: string[] };

/**
 * Pure. One plain line per check; ONE alert per invalid name (`alerted` remembers which names Michael was already told about, and a name
 * that becomes valid again is forgotten so a later break alerts again). A failed list call is logged, never alerted as "invalid".
 */
export function planModelCheck(opts: { used: readonly string[]; result: ModelListResult; alerted: Readonly<Record<string, boolean>> }): ModelCheckPlan {
  if (!opts.result.ok) return { lines: [`Cursor model check could not read the account's model list (status ${opts.result.status}); not treated as invalid.`], alert: null, invalid: [], recovered: [] };
  const invalid = invalidModels(opts.used, opts.result.models);
  const fresh = invalid.filter((m) => !opts.alerted[m]);
  const recovered = Object.keys(opts.alerted).filter((m) => opts.alerted[m] && !invalid.includes(m));
  const alert = fresh.length ? `Rick alert: Cursor says ${fresh.map((m) => `'${m}'`).join(" and ")} ${fresh.length > 1 ? "are" : "is"} not a model your account can use, so launches asking for ${fresh.length > 1 ? "them are" : "it is"} refused. Rick falls back to the cheap model until this is fixed (Claude Code fixes the name).` : null;
  const lines = invalid.length ? [`Cursor model check: ${invalid.map((m) => `'${m}'`).join(", ")} NOT valid for this account (${opts.result.models.length} models listed).`] : [`Cursor model check: ${[...new Set(opts.used)].join(", ")} valid for this account (${opts.result.models.length} models listed).`];
  return { lines, alert, invalid, recovered };
}
