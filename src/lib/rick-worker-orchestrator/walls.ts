/**
 * Authority walls for the worker orchestrator.
 * Worker results never become consequential authority by themselves.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const WORKER_ORCHESTRATOR_WALLS = {
  BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
  AUTHORITY_EXPANSION: "NO" as const,
  NO_SPEND: "YES" as const,
  NO_PUBLISH: "YES" as const,
  NO_SECRET_ROTATION: "YES" as const,
  NO_CREDENTIAL_MUTATION: "YES" as const,
  NO_CUSTOMER_BOUNDARY_EXPANSION: "YES" as const,
  HOURLY_UNATTENDED_POLLING: "OFF" as const,
  CURSOR_IS_REPLACEABLE_WORKER: "YES" as const,
  REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN: "YES" as const,
  CURSOR_MUST_NOT_OWN_DURABLE_ROADMAP_STATE: "YES" as const,
  CURSOR_MUST_NOT_OWN_SCHEDULER_LIVENESS: "YES" as const,
  ORCHESTRATOR_AI_IS_NOT_THE_DURABLE_SCHEDULER: "YES" as const,
  WORKER_RESULT_IS_NOT_AUTHORITY: "YES" as const,
  DISCORD_IS_TRANSPORT_NOT_AUTHORITY: "YES" as const,
  LIVENESS_INVARIANT_ENFORCED: "YES" as const,
  /** Fallback only on quota/auth/launch failure — never on normal code/test fail. */
  CODING_PROVIDER_FALLBACK_ON_INFRA_ONLY: "YES" as const,
  /** Cursor $60+$20 usage hard cap; Claude Pro + Ollama $20 flat; OpenAI Supervisor 1/PR. */
  SPEND_WITHIN_STATED_PLANS_ONLY: "YES" as const,
  MERGE_ONLY_VIA_DISCORD_HUMAN_GATE: "YES" as const,
};

export function assertNoSecretLeak(text: string): string {
  return text
    .replace(/CURSOR_API_KEY\s*=\s*\S+/gi, "CURSOR_API_KEY=[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/sk-[A-Za-z0-9]{10,}/g, "[REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED]");
}

/** Live Cursor launch requires explicit opt-in (NO_SPEND wall). */
export function cursorLiveLaunchEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED === "1";
}

export function globalSafetyStop(env: NodeJS.ProcessEnv = process.env): boolean {
  if (
    env.RICK_GLOBAL_SAFETY_STOP === "1" ||
    env.RICK_WORKER_ORCHESTRATOR_SAFETY_STOP === "1"
  ) {
    return true;
  }
  const file =
    env.RICK_KILL_SWITCH_FILE ||
    (env.HERMES_HOME
      ? path.join(env.HERMES_HOME, "RICK_KILL_SWITCH.json")
      : env.LOCALAPPDATA
        ? path.join(env.LOCALAPPDATA, "hermes", "RICK_KILL_SWITCH.json")
        : "");
  if (!file || !existsSync(file)) return false;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as {
      enabled?: boolean;
    };
    return parsed.enabled === true;
  } catch {
    return false;
  }
}
