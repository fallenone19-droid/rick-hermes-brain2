/**
 * Coding-worker provider order + fallback eligibility + circuit breaker.
 *
 * Fallback ONLY on: quota/limit, unavailable/auth failure, launch failure.
 * NOT on normal code/test failure (those use repair cycles).
 *
 * Default order: cursor-cloud → claude-code → ollama-cloud
 * Config: RICK_CODING_WORKER_PROVIDER_ORDER=comma,separated,ids
 */
import { AUTO_REPAIR_MAX_CYCLES } from "./types";

export const DEFAULT_CODING_PROVIDER_ORDER = [
  "cursor-cloud",
  "claude-code",
  "ollama-cloud",
] as const;

export type FallbackReason =
  | "QUOTA_OR_LIMIT"
  | "UNAVAILABLE_OR_AUTH"
  | "LAUNCH_FAILURE"
  | "PROVIDER_DISABLED"
  | "ALL_PROVIDERS_EXHAUSTED"
  | "CIRCUIT_BREAKER";

/** Error types that authorize trying the next provider (not repair-cycle code fails). */
export const PROVIDER_FALLBACK_ERROR_TYPES = new Set([
  "LIVE_LAUNCH_DISABLED",
  "NO_COMPATIBLE_WORKER_AVAILABLE",
  "PROVIDER_DISABLED",
  "CURSOR_API_KEY_MISSING",
  "CLAUDE_CLI_NOT_FOUND",
  "CLAUDE_AUTH_FAILED",
  "CLAUDE_QUOTA_EXCEEDED",
  "OLLAMA_API_KEY_MISSING",
  "OLLAMA_UNAVAILABLE",
  "OLLAMA_AUTH_FAILED",
  "OLLAMA_QUOTA_EXCEEDED",
  "HTTP_401",
  "HTTP_403",
  "HTTP_429",
  "HTTP_502",
  "HTTP_503",
  "AGENT_BUSY",
  "SPAWN_FAILED",
  "LAUNCH_FAILURE",
  "LAUNCH_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
]);

export function isProviderFallbackError(errorType: string | null | undefined): boolean {
  if (!errorType) return false;
  if (PROVIDER_FALLBACK_ERROR_TYPES.has(errorType)) return true;
  const u = errorType.toUpperCase();
  if (u.includes("QUOTA") || u.includes("RATE_LIMIT") || u.includes("LIMIT")) {
    return true;
  }
  if (
    u.includes("AUTH") ||
    u.includes("UNAUTHORIZED") ||
    u.includes("FORBIDDEN") ||
    u.includes("UNAVAILABLE")
  ) {
    return true;
  }
  if (u.startsWith("HTTP_4") || u.startsWith("HTTP_5")) {
    // 4xx/5xx launch/infra — not test failure
    return true;
  }
  return false;
}

export function classifyFallbackReason(
  errorType: string | null | undefined,
): FallbackReason {
  const u = (errorType || "").toUpperCase();
  if (u.includes("QUOTA") || u.includes("RATE_LIMIT") || u.includes("429")) {
    return "QUOTA_OR_LIMIT";
  }
  if (
    u.includes("AUTH") ||
    u.includes("401") ||
    u.includes("403") ||
    u.includes("UNAVAILABLE") ||
    u.includes("NOT_FOUND") ||
    u.includes("DISABLED")
  ) {
    return "UNAVAILABLE_OR_AUTH";
  }
  return "LAUNCH_FAILURE";
}

export function resolveCodingProviderOrder(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const raw = env.RICK_CODING_WORKER_PROVIDER_ORDER?.trim();
  if (raw) {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const order = [...DEFAULT_CODING_PROVIDER_ORDER];
  // Opt-in stub / local-process (tests set preferLocalProcess separately).
  if (env.RICK_LOCAL_PROCESS_WORKER_ENABLED === "1") {
    order.push("local-process");
  }
  if (env.RICK_ALLOW_LOCAL_MOCK_WORKER === "1") {
    order.push("local-mock");
  }
  return order;
}

export const CIRCUIT_BREAKER_FAILURE_THRESHOLD = AUTO_REPAIR_MAX_CYCLES; // 3

export type ProviderAttemptRecord = {
  provider: string;
  adapter_id: string;
  started_at: string;
  finished_at: string | null;
  outcome: "LAUNCHED" | "LAUNCH_FAILED" | "SUCCEEDED" | "FAILED" | "SKIPPED";
  fallback_reason: FallbackReason | null;
  error_type: string | null;
  duration_ms: number | null;
  worker_job_id: string | null;
};

/** A launch that has not produced a running worker after this long counts as a failed launch. */
export const LAUNCH_STUCK_MS = 5 * 60 * 1000;

/**
 * A provider that failed a launch is skipped for this long, then tried again (credits may be back).
 * This bounds retries to one per provider per hour instead of one every pass.
 */
export const PROVIDER_RETRY_COOLDOWN_MS = 60 * 60 * 1000;

/** Plain-English reason for a failed launch, for the phone alert and the log. */
export function plainLaunchReason(errorType: string | null | undefined, message: string | null | undefined): string {
  const text = `${errorType || ""} ${message || ""}`.toLowerCase();
  if (text.includes("hard limit") || text.includes("out of credits") || text.includes("spend limit") || text.includes("quota")) {
    return "out of credits (raise the spend limit)";
  }
  if (text.includes("not available or invalid") && text.includes("model")) return "the chosen model was refused";
  if (text.includes("401") || text.includes("unauthorized") || text.includes("auth")) return "login or key was refused";
  if (text.includes("launch_timeout")) return "the worker never started";
  const raw = (message || errorType || "launch failed").replace(/\s+/g, " ").trim();
  return raw.length > 120 ? `${raw.slice(0, 117)}...` : raw;
}
