import type { ConnectionConfig, ModelInfo, ProviderMode } from "@/lib/types";

export const CLOUD_BASE = "https://ollama.com/v1";
export const LOCAL_BASE = "http://127.0.0.1:11434/v1";

export const RECOMMENDED_CLOUD_MODELS = [
  {
    id: "qwen3.5:cloud",
    label: "Qwen 3.5 Cloud",
    note: "Reasoning, coding, agentic tools",
  },
  {
    id: "glm-5.1:cloud",
    label: "GLM 5.1 Cloud",
    note: "Reasoning and code generation",
  },
  {
    id: "kimi-k2.5:cloud",
    label: "Kimi K2.5 Cloud",
    note: "Multimodal reasoning with subagents",
  },
  {
    id: "minimax-m2.7:cloud",
    label: "MiniMax M2.7 Cloud",
    note: "Fast coding and productivity",
  },
  {
    id: "gpt-oss:120b",
    label: "GPT-OSS 120B",
    note: "Large open-weight cloud model",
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

export function resolveBaseUrl(mode: ProviderMode, override?: string): string {
  if (override?.trim()) return override.replace(/\/$/, "");
  if (mode === "local") return LOCAL_BASE;
  return CLOUD_BASE;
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
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Model list failed (${res.status}): ${body.slice(0, 240)}`);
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
      message: err instanceof Error ? err.message : "Connection failed",
      modelCount: 0,
    };
  }
}
