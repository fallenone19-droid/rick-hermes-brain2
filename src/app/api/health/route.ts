import { NextResponse } from "next/server";
import { probeConnection } from "@/lib/ollama";
import type { ProviderMode } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      mode?: ProviderMode;
      apiKey?: string;
      baseUrl?: string;
    };
    const mode = body.mode ?? "demo";
    const result = await probeConnection({
      mode,
      apiKey: body.apiKey ?? process.env.OLLAMA_API_KEY,
      baseUrl: body.baseUrl,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Probe failed",
        modelCount: 0,
      },
      { status: 500 },
    );
  }
}
