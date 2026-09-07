import { runAgent } from "@/lib/agent";
import type { ChatMessage, ConnectionConfig } from "@/lib/types";
import {
  enforceRateLimit,
  readJsonBodyLimited,
  privateCorsHeaders,
  isLoopbackRequest,
} from "@/lib/rick-cyber/api-guard";
import { safeErrorMessage } from "@/lib/rick-cyber/redact";
import { validateOllamaBaseUrl } from "@/lib/rick-cyber/ollama-policy";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: privateCorsHeaders(req) });
}

export async function POST(req: Request) {
  const limited = enforceRateLimit("chat", req);
  if (limited) return limited;

  if (!isLoopbackRequest(req)) {
    return new Response(
      JSON.stringify({
        error: "NETWORK_POLICY_DENIED",
        message: "Admin/agent endpoints are loopback-only by default.",
      }),
      {
        status: 403,
        headers: {
          "Content-Type": "application/json",
          ...privateCorsHeaders(req),
        },
      },
    );
  }

  try {
    const parsed = await readJsonBodyLimited<{
      config?: ConnectionConfig;
      messages?: ChatMessage[];
    }>(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const baseCheck = validateOllamaBaseUrl(
      body.config?.mode ?? "demo",
      body.config?.baseUrl,
    );
    if (!baseCheck.ok) {
      return new Response(JSON.stringify({ error: baseCheck.reason }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          ...privateCorsHeaders(req),
        },
      });
    }

    const config: ConnectionConfig = {
      mode: body.config?.mode ?? "demo",
      // Prefer server env; browser may pass session-only key (not persisted)
      apiKey: body.config?.apiKey || process.env.OLLAMA_API_KEY,
      baseUrl: baseCheck.base,
      model: body.config?.model || "glm-5.3",
    };

    const messages = body.messages ?? [];
    if (!messages.some((m) => m.role === "user")) {
      return new Response(JSON.stringify({ error: "No user message" }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          ...privateCorsHeaders(req),
        },
      });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (obj: unknown) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        };
        try {
          for await (const event of runAgent({ config, messages })) {
            send(event);
          }
        } catch (err) {
          send({
            type: "error",
            message: safeErrorMessage(err) || "Agent failed",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        ...privateCorsHeaders(req),
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: safeErrorMessage(err) || "Bad request",
      }),
      {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          ...privateCorsHeaders(req),
        },
      },
    );
  }
}
