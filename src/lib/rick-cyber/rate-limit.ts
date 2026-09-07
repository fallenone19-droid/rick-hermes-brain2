/**
 * Simple in-memory rate limiter for Rick API routes.
 */
import { bumpSecurityCounter } from "@/lib/rick-cyber/decision-log";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export type RateLimitResult =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterMs: number };

export function checkRateLimit(opts: {
  key: string;
  limit: number;
  windowMs: number;
}): RateLimitResult {
  const now = Date.now();
  let b = buckets.get(opts.key);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + opts.windowMs };
    buckets.set(opts.key, b);
  }
  if (b.count >= opts.limit) {
    bumpSecurityCounter("RATE_LIMIT_TRIGGERED");
    return { ok: false, retryAfterMs: Math.max(0, b.resetAt - now) };
  }
  b.count += 1;
  return { ok: true, remaining: opts.limit - b.count };
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}

/** Default limits for admin/agent routes (loopback-friendly but bounded). */
export const API_RATE_LIMITS = {
  chat: { limit: 30, windowMs: 60_000 },
  health: { limit: 60, windowMs: 60_000 },
  models: { limit: 60, windowMs: 60_000 },
  command: { limit: 60, windowMs: 60_000 },
  default: { limit: 120, windowMs: 60_000 },
} as const;

export const MAX_JSON_BODY_BYTES = 512_000; // 512 KB
