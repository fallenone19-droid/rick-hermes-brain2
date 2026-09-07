import { NextResponse } from "next/server";
import { probeConnection } from "@/lib/ollama";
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
  const limited = enforceRateLimit("health", req);
  if (limited) return limited;

  if (!isLoopbackRequest(req)) {
    return NextResponse.json(
      { ok: false, message: "Loopback-only", modelCount: 0 },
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
        { ok: false, message: baseCheck.reason, modelCount: 0 },
        { status: 400, headers: privateCorsHeaders(req) },
      );
    }
    const result = await probeConnection({
      mode,
      apiKey: body.apiKey ?? process.env.OLLAMA_API_KEY,
      baseUrl: baseCheck.base,
    });
    return NextResponse.json(result, { headers: privateCorsHeaders(req) });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: safeErrorMessage(err) || "Probe failed",
        modelCount: 0,
      },
      { status: 500, headers: privateCorsHeaders(req) },
    );
  }
}
