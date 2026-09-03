import { NextResponse } from "next/server";
import { listModels, RECOMMENDED_CLOUD_MODELS, RECOMMENDED_LOCAL_MODELS } from "@/lib/ollama";
import type { ProviderMode } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      mode?: ProviderMode;
      apiKey?: string;
      baseUrl?: string;
    };
    const mode = body.mode ?? "demo";
    const models = await listModels({
      mode,
      apiKey: body.apiKey ?? process.env.OLLAMA_API_KEY,
      baseUrl: body.baseUrl,
    });

    return NextResponse.json({
      models,
      recommended:
        mode === "local" ? RECOMMENDED_LOCAL_MODELS : RECOMMENDED_CLOUD_MODELS,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to list models",
        models: [],
        recommended: RECOMMENDED_CLOUD_MODELS,
      },
      { status: 502 },
    );
  }
}
