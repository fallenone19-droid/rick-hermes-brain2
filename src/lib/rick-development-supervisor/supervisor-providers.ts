/**
 * Which model the Supervisor asks, in what order (Michael 2026-10-19: Ollama first, OpenAI as the fallback; until he flips it, OpenAI alone as before).
 * The order lives in RICK_SUPERVISOR_PROVIDER.json in the Hermes home: {"order": ["ollama", "openai"], "ollama_model": "glm-5.3"}.
 * A provider that is not set up, is out of quota, times out, errors or returns text that is not a JSON object is skipped and the next one is asked;
 * every rule after that (the decision validator, fail closed, the diff hash) is the same for every provider. The answer says which provider gave it.
 */
import fs from "node:fs";
import path from "node:path";
import { openaiChatCompletion, openaiSecretStatus, resolveOpenAIReviewModel, type OpenAIChatMessage, type OpenAIChatResult } from "@/lib/rick-dev-review/openai-client";

export type SupervisorProviderId = "openai" | "ollama";
export type SupervisorProviderConfig = { order: SupervisorProviderId[]; ollamaModel: string };

export const DEFAULT_OLLAMA_MODEL = "glm-5.3";
export const OLLAMA_CHAT_URL = "https://ollama.com/v1/chat/completions";

const KNOWN: ReadonlySet<string> = new Set(["openai", "ollama"]);

/** The switch file, or OpenAI alone (the behaviour before this change) when it is missing, unreadable or lists nothing usable. Pure apart from the read. */
export function readSupervisorProviderConfig(hermesHome: string | undefined): SupervisorProviderConfig {
  const fallback: SupervisorProviderConfig = { order: ["openai"], ollamaModel: DEFAULT_OLLAMA_MODEL };
  try {
    if (!hermesHome) return fallback;
    const raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_SUPERVISOR_PROVIDER.json"), "utf8").replace(/^﻿/, "")) as { order?: unknown; ollama_model?: unknown };
    const order = Array.isArray(raw.order) ? raw.order.map(String).filter((p): p is SupervisorProviderId => KNOWN.has(p)) : [];
    const unique = order.filter((p, i) => order.indexOf(p) === i);
    const model = typeof raw.ollama_model === "string" && raw.ollama_model.trim() ? raw.ollama_model.trim().slice(0, 80) : DEFAULT_OLLAMA_MODEL;
    return unique.length ? { order: unique, ollamaModel: model } : fallback;
  } catch {
    return fallback;
  }
}

export type ProviderAnswer = OpenAIChatResult & { provider: SupervisorProviderId };
export type ProviderDeps = {
  openai: (o: { messages: OpenAIChatMessage[]; model: string; temperature: number; timeoutMs: number }) => Promise<OpenAIChatResult>;
  ollama: (o: { messages: OpenAIChatMessage[]; model: string; temperature: number; timeoutMs: number }) => Promise<OpenAIChatResult>;
};

/** The address of the Ollama chat endpoint: Ollama Cloud, unless RICK_SUPERVISOR_OLLAMA_URL names another http(s) address (tests point it at a local stand-in). */
export function ollamaChatUrl(env: Record<string, string | undefined> = process.env): string {
  const override = (env.RICK_SUPERVISOR_OLLAMA_URL ?? "").trim();
  return /^https?:\/\//.test(override) ? override : OLLAMA_CHAT_URL;
}

/** Ollama Cloud chat (OpenAI-compatible). The key is read from the environment at call time and never logged or returned. */
export async function ollamaChatCompletion(o: { messages: OpenAIChatMessage[]; model: string; temperature: number; timeoutMs: number }): Promise<OpenAIChatResult> {
  const key = (process.env.OLLAMA_API_KEY ?? "").trim();
  if (!key) return { ok: false, status: "NOT_CONFIGURED", error: "OLLAMA_API_KEY absent" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), o.timeoutMs);
  try {
    const res = await fetch(ollamaChatUrl(), {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: o.model, temperature: o.temperature, response_format: { type: "json_object" }, messages: o.messages }),
      signal: controller.signal,
    });
    const text = await res.text();
    if (res.status === 429) return { ok: false, status: /quota|usage|limit/i.test(text) ? "QUOTA" : "RATE_LIMITED", model: o.model, error: "OLLAMA_RATE_OR_QUOTA", httpStatus: 429 };
    if (!res.ok) return { ok: false, status: "HTTP_ERROR", model: o.model, error: `Ollama HTTP ${res.status}`, httpStatus: res.status };
    let content = "";
    try {
      content = String((JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content ?? "");
    } catch {
      return { ok: false, status: "MALFORMED", model: o.model, error: "Ollama answer was not JSON", httpStatus: res.status };
    }
    return content.trim() ? { ok: true, status: "OK", model: o.model, content, httpStatus: res.status } : { ok: false, status: "MALFORMED", model: o.model, error: "Ollama answered with no text", httpStatus: res.status };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, status: /timeout|aborted/i.test(msg) ? "TIMEOUT" : "NETWORK_BLOCKED", model: o.model, error: `Ollama unreachable or timed out: ${msg.slice(0, 80)}` };
  } finally {
    clearTimeout(timer);
  }
}

export const REAL_DEPS: ProviderDeps = { openai: (o) => openaiChatCompletion(o), ollama: ollamaChatCompletion };

/** True when the text parses to a JSON object (a Supervisor answer must be one). */
export function isJsonObject(text: string | undefined): boolean {
  try {
    const v = JSON.parse(String(text ?? ""));
    return Boolean(v) && typeof v === "object" && !Array.isArray(v);
  } catch {
    return false;
  }
}

/** Whether a provider can even be asked (a key is present); an unset one is skipped without a call. */
export function providerConfigured(p: SupervisorProviderId, env: NodeJS.ProcessEnv = process.env): boolean {
  return p === "openai" ? openaiSecretStatus() === "PRESENT" : Boolean((env.OLLAMA_API_KEY ?? "").trim());
}

/**
 * Asks the providers in order and returns the first usable answer (ok, with a JSON-object body), or the LAST failure when none answered.
 * `tried` lists every provider asked and why it was skipped, for the log. Never throws.
 */
export async function askSupervisorProviders(opts: {
  messages: OpenAIChatMessage[];
  config: SupervisorProviderConfig;
  deps?: ProviderDeps;
  configured?: (p: SupervisorProviderId) => boolean;
  timeoutMs?: number;
  openaiModel?: string;
}): Promise<{ answer: ProviderAnswer; tried: Array<{ provider: SupervisorProviderId; outcome: string }> }> {
  const deps = opts.deps ?? REAL_DEPS;
  const isConfigured = opts.configured ?? ((p) => providerConfigured(p));
  const tried: Array<{ provider: SupervisorProviderId; outcome: string }> = [];
  let last: ProviderAnswer = { ok: false, status: "NOT_CONFIGURED", error: "no Supervisor provider is set up", provider: opts.config.order[0] ?? "openai" };
  for (const provider of opts.config.order) {
    if (!isConfigured(provider)) {
      tried.push({ provider, outcome: "not set up" });
      last = { ok: false, status: "NOT_CONFIGURED", error: provider === "openai" ? "OPENAI_API_KEY absent" : "OLLAMA_API_KEY absent", provider };
      continue;
    }
    const model = provider === "ollama" ? opts.config.ollamaModel : opts.openaiModel ?? resolveOpenAIReviewModel();
    let r: OpenAIChatResult;
    try {
      r = await deps[provider]({ messages: opts.messages, model, temperature: 0, timeoutMs: opts.timeoutMs ?? 60_000 });
    } catch (e) {
      r = { ok: false, status: "HTTP_ERROR", error: e instanceof Error ? e.message.slice(0, 80) : "error", model };
    }
    if (r.ok && r.status === "OK" && r.content && isJsonObject(r.content)) {
      tried.push({ provider, outcome: "answered" });
      return { answer: { ...r, provider }, tried };
    }
    tried.push({ provider, outcome: r.ok && r.content ? "answer was not a JSON object" : `${r.status}${r.error ? ` (${r.error})` : ""}` });
    last = { ...(r.ok ? { ok: false, status: "MALFORMED" as const, error: "answer was not a JSON object", model: r.model } : r), provider };
  }
  return { answer: last, tried };
}
