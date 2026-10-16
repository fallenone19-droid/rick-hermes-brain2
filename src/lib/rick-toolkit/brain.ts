import { isEngineInstalled, loadToolkitConfig } from "./registry";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type BrainReply = { capability: "rick-brain"; engine: string; model: string; mock: boolean; text: string };
export type BrainHealth = { capability: "rick-brain"; engine: string; available: boolean; models: string[]; reason?: string };

/** Hosts this module may talk to: this machine or a private network. Prompts never leave through rick-brain (cloud routing is #22's job). */
const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)|\.local$|\.lan$/i;

export function checkBrainUrl(raw: string): { ok: true } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "not_a_url" };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, reason: "scheme_not_allowed" };
  if (u.username || u.password) return { ok: false, reason: "credentials_in_url" };
  if (!LOCAL_HOST.test(u.hostname)) return { ok: false, reason: "not_a_local_host" };
  return { ok: true };
}

function resolve(opts: { repoRoot?: string; engine?: string; baseUrl?: string }) {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-brain"];
  if (!cap) throw new Error("rick_brain_not_configured");
  const engine = opts.engine ?? cap.engine;
  const s = cap.settings ?? {};
  const baseUrl = opts.baseUrl ?? process.env.RICK_BRAIN_BASE_URL ?? (engine === "ollama" ? s.ollamaBaseUrl : s.vllmBaseUrl);
  const model = engine === "ollama" ? s.ollamaModel : s.model;
  const cfg = cap.engines[engine];
  if (!cfg) throw new Error(`rick_brain_engine_not_configured:${engine}`);
  if (cfg.blocked) throw new Error(`rick_brain_license_blocked:${engine}`);
  return { repoRoot, cap, engine, cfg, baseUrl: (baseUrl ?? "").replace(/\/$/, ""), model: model ?? "" };
}

/**
 * Is a local model server answering? This is the signal #22 routing uses for `localAvailable`.
 * Never throws for an unreachable server: it answers available=false with the reason.
 */
export async function brainHealth(opts: { repoRoot?: string; engine?: string; baseUrl?: string; timeoutMs?: number; fetchImpl?: typeof fetch } = {}): Promise<BrainHealth> {
  const r = resolve(opts);
  const bad = checkBrainUrl(r.baseUrl);
  if (!bad.ok) return { capability: "rick-brain", engine: r.engine, available: false, models: [], reason: `url_refused:${bad.reason}` };
  try {
    const res = await (opts.fetchImpl ?? fetch)(`${r.baseUrl}/models`, { signal: AbortSignal.timeout(opts.timeoutMs ?? 1500) });
    if (!res.ok) return { capability: "rick-brain", engine: r.engine, available: false, models: [], reason: `http_${res.status}` };
    const body = (await res.json()) as { data?: { id: string }[] };
    return { capability: "rick-brain", engine: r.engine, available: true, models: (body.data ?? []).map((m) => m.id) };
  } catch (e) {
    return { capability: "rick-brain", engine: r.engine, available: false, models: [], reason: e instanceof Error ? e.name : "error" };
  }
}

/** rick-brain: one chat completion from the local model server (vLLM, Ollama or ExLlamaV2 all speak the OpenAI chat API). */
export async function brainChat(opts: {
  messages: ChatMessage[];
  repoRoot?: string;
  engine?: string;
  baseUrl?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  mock?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<BrainReply> {
  if (!opts.messages.length || opts.messages.some((m) => !m.content.trim())) throw new Error("rick_brain_bad_messages");
  const r = resolve(opts);
  const model = opts.model ?? r.model;
  if (opts.mock) return { capability: "rick-brain", engine: r.engine, model, mock: true, text: "[mock reply]" };
  const bad = checkBrainUrl(r.baseUrl);
  if (!bad.ok) throw new Error(`rick_brain_url_refused:${bad.reason}`);
  const res = await (opts.fetchImpl ?? fetch)(`${r.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, messages: opts.messages, max_tokens: opts.maxTokens ?? 512, temperature: opts.temperature ?? 0.2, stream: false }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
  });
  if (!res.ok) throw new Error(`rick_brain_http_${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = body.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new Error("rick_brain_bad_reply");
  return { capability: "rick-brain", engine: r.engine, model, mock: false, text };
}

/** True when the configured engine is installed here (a cheap local check; use brainHealth for "is it answering"). */
export function brainEngineInstalled(opts: { repoRoot?: string; engine?: string } = {}): boolean {
  const r = resolve(opts);
  return isEngineInstalled(r.cfg, r.repoRoot);
}
