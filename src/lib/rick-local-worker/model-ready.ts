/** Is the model server that a local job thinks on (Ollama on rick-3090) answering, with the model on it? A busy or unreachable 3090 means "wait", never "failed". */
import type { LocalWorkerConfig } from "./config";

export type Ready = { ok: true } | { ok: false; reason: string };

export async function modelServerReady(cfg: Pick<LocalWorkerConfig, "model" | "apiBase">, fetchImpl: typeof fetch = fetch, timeoutMs = 4000): Promise<Ready> {
  const wanted = cfg.model.replace(/^ollama_chat\//, "");
  try {
    const res = await fetchImpl(`${cfg.apiBase.replace(/\/$/, "")}/api/tags`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { ok: false, reason: `the model server answered HTTP ${res.status}` };
    const body = (await res.json()) as { models?: { name?: string }[] };
    // a configured name with a tag ("qwen3-coder:30b") must match exactly; one without a tag matches any tag ("gpt-oss-20b-q" matches "gpt-oss-20b-q:latest")
    const same = (name: string) => (wanted.includes(":") ? name === wanted : name.split(":")[0] === wanted);
    if (!(body.models ?? []).some((m) => same(String(m.name ?? "")))) return { ok: false, reason: `the model ${wanted} is not on the model server` };
    return { ok: true };
  } catch {
    return { ok: false, reason: "the model server on rick-3090 does not answer (in use by training or a server test, or down)" };
  }
}
