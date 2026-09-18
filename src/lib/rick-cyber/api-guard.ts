/**
 * API request helpers — loopback preference, rate limit, body size.
 */
import { checkRateLimit, API_RATE_LIMITS, MAX_JSON_BODY_BYTES } from "@/lib/rick-cyber/rate-limit";
import { safeErrorMessage } from "@/lib/rick-cyber/redact";

export function clientKeyFromRequest(_req: Request): string {
  void _req;
  // Prefer loopback identity; X-Forwarded-For ignored for security (not trusted)
  return "local";
}

export function enforceRateLimit(
  route: keyof typeof API_RATE_LIMITS | "default",
  req: Request,
): Response | null {
  const cfg = API_RATE_LIMITS[route] ?? API_RATE_LIMITS.default;
  const result = checkRateLimit({
    key: `${route}:${clientKeyFromRequest(req)}`,
    limit: cfg.limit,
    windowMs: cfg.windowMs,
  });
  if (!result.ok) {
    return new Response(
      JSON.stringify({
        error: "RATE_LIMIT_TRIGGERED",
        message: "Too many requests. Slow down.",
        retryAfterMs: result.retryAfterMs,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(Math.ceil(result.retryAfterMs / 1000)),
        },
      },
    );
  }
  return null;
}

export async function readJsonBodyLimited<T>(
  req: Request,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const cl = req.headers.get("content-length");
  if (cl && Number(cl) > maxBytes) {
    return {
      ok: false,
      response: new Response(
        JSON.stringify({ error: "Request body too large" }),
        { status: 413, headers: { "Content-Type": "application/json" } },
      ),
    };
  }
  try {
    const buf = Buffer.from(await req.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      return {
        ok: false,
        response: new Response(
          JSON.stringify({ error: "Request body too large" }),
          { status: 413, headers: { "Content-Type": "application/json" } },
        ),
      };
    }
    const data = JSON.parse(buf.toString("utf8")) as T;
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      response: new Response(
        JSON.stringify({ error: safeErrorMessage(err) || "Bad JSON" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    };
  }
}

/** Restrict CORS for private endpoints — same-origin / loopback only. */
export function privateCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allow =
    !origin ||
    origin.startsWith("http://127.0.0.1") ||
    origin.startsWith("http://localhost");
  if (!allow) {
    return {
      "Access-Control-Allow-Origin": "null",
      Vary: "Origin",
    };
  }
  return {
    "Access-Control-Allow-Origin": origin || "http://127.0.0.1:3847",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

export function isLoopbackRequest(req: Request): boolean {
  // Next.js on 127.0.0.1 — Host header check
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return (
    host.startsWith("127.0.0.1") ||
    host.startsWith("localhost") ||
    host.startsWith("[::1]")
  );
}
