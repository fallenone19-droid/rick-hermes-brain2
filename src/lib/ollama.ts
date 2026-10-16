import type { ConnectionConfig, ModelInfo, ProviderMode } from "@/lib/types";
import {
  validateOllamaBaseUrl,
  OLLAMA_TIMEOUT_MS,
} from "@/lib/rick-cyber/ollama-policy";
import { safeErrorMessage } from "@/lib/rick-cyber/redact";

export const CLOUD_BASE = "https://ollama.com/v1";
export const LOCAL_BASE = "http://127.0.0.1:11434/v1";

export const RECOMMENDED_CLOUD_MODELS = [
  {
    id: "deepseek-v4-pro:0813",
    label: "DeepSeek V4 Pro (0813)",
    note: "Managers' model (MIT). Model test 2026-10-16: average 95.7, never failed a call, about 3x faster than GLM 5.3",
  },
  {
    id: "gpt-oss:120b",
    label: "GPT-OSS 120B",
    note: "Managers' fallback (Apache-2.0). Fastest in the model test, average 95.0",
  },
  {
    id: "glm-5.3",
    label: "GLM 5.3",
    note: "Previous default — books, scripts, coding (slowest in the model test)",
  },
  {
    id: "kimi-k2.7-code",
    label: "Kimi K2.7 Code",
    note: "Heavy coding sessions",
  },
  {
    id: "deepseek-v4-flash",
    label: "DeepSeek V4 Flash",
    note: "Fast efficient agent work",
  },
  {
    id: "qwen3.5:397b",
    label: "Qwen 3.5 397B",
    note: "Qwen fallback from picker",
  },
] as const;

export const RECOMMENDED_LOCAL_MODELS = [
  {
    id: "gemma4:31b",
    label: "Gemma 4 31B",
    note: "Best local tool calling (~24GB RAM)",
  },
  {
    id: "qwen3.6",
    label: "Qwen 3.6",
    note: "Local reasoning and vision (~24GB VRAM)",
  },
] as const;

/**
 * Resolve Ollama base URL under network allowlist.
 * Arbitrary client overrides are rejected (open-proxy defense).
 */
export function resolveBaseUrl(mode: ProviderMode, override?: string): string {
  const v = validateOllamaBaseUrl(mode, override);
  if (!v.ok) {
    throw new Error(v.reason);
  }
  return v.base;
}

export function authHeaders(apiKey?: string): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey?.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  return headers;
}

export async function listModels(
  config: Pick<ConnectionConfig, "mode" | "apiKey" | "baseUrl">,
): Promise<ModelInfo[]> {
  if (config.mode === "demo") {
    return RECOMMENDED_CLOUD_MODELS.map((m) => ({
      id: m.id,
      name: m.label,
      source: "demo" as const,
    }));
  }

  const base = resolveBaseUrl(config.mode, config.baseUrl);
  const res = await fetch(`${base}/models`, {
    headers: authHeaders(config.apiKey),
    cache: "no-store",
    signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `Model list failed (${res.status}): ${safeErrorMessage(body.slice(0, 240))}`,
    );
  }

  const data = (await res.json()) as {
    data?: Array<{ id?: string; name?: string }>;
    models?: Array<{ name?: string; model?: string }>;
  };

  const fromOpenAI = (data.data ?? []).map((m) => ({
    id: m.id ?? m.name ?? "unknown",
    name: m.id ?? m.name ?? "unknown",
    source: config.mode,
  }));

  if (fromOpenAI.length > 0) return fromOpenAI;

  return (data.models ?? []).map((m) => {
    const id = m.name ?? m.model ?? "unknown";
    return { id, name: id, source: config.mode };
  });
}

export async function probeConnection(
  config: Pick<ConnectionConfig, "mode" | "apiKey" | "baseUrl">,
): Promise<{ ok: boolean; message: string; modelCount: number }> {
  if (config.mode === "demo") {
    return {
      ok: true,
      message: "Demo mode — no Ollama calls. Add an API key to go live.",
      modelCount: RECOMMENDED_CLOUD_MODELS.length,
    };
  }

  try {
    const models = await listModels(config);
    const host = resolveBaseUrl(config.mode, config.baseUrl);
    return {
      ok: true,
      message: `Connected to ${host} · ${models.length} model(s)`,
      modelCount: models.length,
    };
  } catch (err) {
    return {
      ok: false,
      message: safeErrorMessage(err) || "Connection failed",
      modelCount: 0,
    };
  }
}
