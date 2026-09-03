import { runAgent } from "@/lib/agent";
import type { ChatMessage, ConnectionConfig } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      config?: ConnectionConfig;
      messages?: ChatMessage[];
    };

    const config: ConnectionConfig = {
      mode: body.config?.mode ?? "demo",
      apiKey: body.config?.apiKey || process.env.OLLAMA_API_KEY,
      baseUrl: body.config?.baseUrl,
      model: body.config?.model || "qwen3.5:cloud",
    };

    const messages = body.messages ?? [];
    if (!messages.some((m) => m.role === "user")) {
      return new Response(JSON.stringify({ error: "No user message" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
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
            message: err instanceof Error ? err.message : "Agent failed",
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
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Bad request",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }
}
