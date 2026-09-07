import { NextResponse } from "next/server";
import {
  listModels,
  RECOMMENDED_CLOUD_MODELS,
  RECOMMENDED_LOCAL_MODELS,
} from "@/lib/ollama";
import type { ProviderMode } from "@/lib/types";
import {
  enforceRateLimit,
  readJsonBodyLimited,
  privateCorsHeaders,
  isLoopbackRequest,
} from "@/lib/rick-cyber/api-guard";
import { validateOllamaBaseUrl } from "@/lib/rick-cyber/ollama-policy";
import { safeErrorMessage } from "@/lib/rick-cyber/redact";

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: privateCorsHeaders(req) });
}

export async function POST(req: Request) {
  const limited = enforceRateLimit("models", req);
  if (limited) return limited;

  if (!isLoopbackRequest(req)) {
    return NextResponse.json(
      { error: "Loopback-only", models: [] },
      { status: 403 },
    );
  }

  try {
    const parsed = await readJsonBodyLimited<{
      mode?: ProviderMode;
      apiKey?: string;
      baseUrl?: string;
    }>(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const mode = body.mode ?? "demo";
    const baseCheck = validateOllamaBaseUrl(mode, body.baseUrl);
    if (!baseCheck.ok) {
      return NextResponse.json(
        {
          error: baseCheck.reason,
          models: [],
          recommended: RECOMMENDED_CLOUD_MODELS,
        },
        { status: 400, headers: privateCorsHeaders(req) },
      );
    }
    const models = await listModels({
      mode,
      apiKey: body.apiKey ?? process.env.OLLAMA_API_KEY,
      baseUrl: baseCheck.base,
    });

    return NextResponse.json(
      {
        models,
        recommended:
          mode === "local"
            ? RECOMMENDED_LOCAL_MODELS
            : RECOMMENDED_CLOUD_MODELS,
      },
      { headers: privateCorsHeaders(req) },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: safeErrorMessage(err) || "Failed to list models",
        models: [],
        recommended: RECOMMENDED_CLOUD_MODELS,
      },
      { status: 502, headers: privateCorsHeaders(req) },
    );
  }
}
