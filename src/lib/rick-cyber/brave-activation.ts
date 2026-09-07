/**
 * Brave Activation Stage 1 — provider status, security gate, health/usage (no secrets).
 *
 * Network/Host milestone for this stage: >= 90 (project target).
 * Action Safety milestone: >= 95.
 * Does NOT require REAL_ENFORCED host firewall (still tracked separately in Security95).
 */
import type { SecurityHealthReport } from "@/lib/rick-cyber/security-health";
import {
  canActivateProvider,
  type ProviderActivationResult,
  type ProviderGateExtras,
} from "@/lib/rick-cyber/provider-gate";
import { getBraveApiKey } from "@/lib/rick-research/adapters/brave-search";
import { PROVIDER_REGISTRY } from "@/lib/rick-cyber/providers";
import fs from "node:fs/promises";
import path from "node:path";

export type BraveProviderState =
  | "NOT_CONFIGURED"
  | "MISSING_CREDENTIALS"
  | "SECURITY_BLOCKED"
  | "READY"
  | "ACTIVE"
  | "DEGRADED"
  | "RATE_LIMITED"
  | "FAILED";

export type BraveFailureType =
  | "MISSING_CREDENTIALS"
  | "SECURITY_BLOCKED"
  | "AUTH_FAILURE"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE"
  | "QUERY_REJECTED"
  | "NONE";

export type BraveProviderHealth = {
  provider: "brave";
  state: BraveProviderState;
  configured: boolean;
  credentialsPresent: boolean;
  securityReady: boolean;
  rateLimited: boolean;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  failureType: BraveFailureType;
  requestCount: number;
  successCount: number;
  failureCount: number;
  rateLimitCount: number;
  consecutiveFailures: number;
  gateCode?: string;
  gateReason?: string;
  updatedAt: string;
};

export type BraveUsageRecord = {
  provider: "brave";
  runId?: string;
  timestamp: string;
  outcome: "success" | "failure" | "rate_limited" | "blocked";
  failureType?: BraveFailureType;
  /** Headers Brave actually returned — never invent quota. */
  remainingQuota?: string;
  resetInfo?: string;
};

export type BraveAuditEventKind =
  | "BRAVE_REQUEST_STARTED"
  | "BRAVE_REQUEST_SUCCEEDED"
  | "BRAVE_REQUEST_FAILED"
  | "BRAVE_RATE_LIMITED"
  | "BRAVE_SECURITY_BLOCKED";

const HEALTH_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-brave-provider-health.json",
);
const USAGE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-brave-provider-usage.json",
);
const AUDIT_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-brave-provider-audit.json",
);

const DEGRADED_AFTER_FAILURES = 3;
const RATE_LIMIT_COOLDOWN_MS = 60_000;

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
}

function emptyHealth(): BraveProviderHealth {
  return {
    provider: "brave",
    state: "NOT_CONFIGURED",
    configured: false,
    credentialsPresent: false,
    securityReady: false,
    rateLimited: false,
    failureType: "NONE",
    requestCount: 0,
    successCount: 0,
    failureCount: 0,
    rateLimitCount: 0,
    consecutiveFailures: 0,
    updatedAt: new Date().toISOString(),
  };
}

export async function loadBraveProviderHealth(): Promise<BraveProviderHealth> {
  return readJson(HEALTH_PATH, emptyHealth());
}

export async function recordBraveAuditEvent(opts: {
  kind: BraveAuditEventKind;
  detail?: string;
  runId?: string;
}): Promise<void> {
  const store = await readJson<{ events: Array<Record<string, unknown>> }>(
    AUDIT_PATH,
    { events: [] },
  );
  store.events.unshift({
    kind: opts.kind,
    at: new Date().toISOString(),
    runId: opts.runId,
    detail: opts.detail?.slice(0, 240),
  });
  store.events = store.events.slice(0, 200);
  await writeJson(AUDIT_PATH, store);
  console.info(
    JSON.stringify({
      event: opts.kind,
      provider: "brave",
      runId: opts.runId ?? null,
      detail: opts.detail?.slice(0, 120) ?? null,
    }),
  );
}

export async function recordBraveUsage(rec: BraveUsageRecord): Promise<void> {
  const store = await readJson<{ records: BraveUsageRecord[] }>(USAGE_PATH, {
    records: [],
  });
  store.records.unshift(rec);
  store.records = store.records.slice(0, 500);
  await writeJson(USAGE_PATH, store);
}

/**
 * Evaluate Brave Stage 1 activation using health + milestones.
 * Key presence alone never overrides CRITICAL/security denials.
 */
export function evaluateBraveActivationGate(
  health: SecurityHealthReport,
  opts?: ProviderGateExtras & {
    networkHostScore?: number;
    actionSafetyScore?: number;
  },
): ProviderActivationResult {
  return canActivateProvider("brave", health, {
    ...opts,
    braveActivationStage: 1,
    networkHostScore: opts?.networkHostScore ?? 90,
    actionSafetyScore: opts?.actionSafetyScore ?? 95,
  });
}

export type BraveStatusSnapshot = {
  state: BraveProviderState;
  health: BraveProviderHealth;
  gate: ProviderActivationResult;
  configured: boolean;
  credentialsPresent: boolean;
};

/**
 * Explicit provider state — never a vague boolean.
 */
export async function getBraveProviderStatus(opts?: {
  health?: SecurityHealthReport;
  gateExtras?: ProviderGateExtras & {
    networkHostScore?: number;
    actionSafetyScore?: number;
  };
  /** When true, treat an in-flight request as ACTIVE if otherwise READY. */
  inFlight?: boolean;
}): Promise<BraveStatusSnapshot> {
  const { runSecurityHealthCheck } = await import(
    "@/lib/rick-cyber/security-health"
  );
  const health = opts?.health ?? (await runSecurityHealthCheck());
  const stored = await loadBraveProviderHealth();
  const def = PROVIDER_REGISTRY.brave;
  const configured = Boolean(
    def &&
      def.allowedHosts.includes("api.search.brave.com") &&
      def.credentialEnvVar === "BRAVE_SEARCH_API_KEY" &&
      def.requireHttps,
  );
  const credentialsPresent = Boolean(getBraveApiKey());
  const gate = evaluateBraveActivationGate(health, {
    hasKeyPresent: credentialsPresent,
    securityRegressionPassed: opts?.gateExtras?.securityRegressionPassed ?? true,
    sandboxLabel: opts?.gateExtras?.sandboxLabel,
    lockdownBlocksEgress: opts?.gateExtras?.lockdownBlocksEgress,
    cloudAttestationStatus: opts?.gateExtras?.cloudAttestationStatus,
    networkHostScore: opts?.gateExtras?.networkHostScore ?? 90,
    actionSafetyScore: opts?.gateExtras?.actionSafetyScore ?? 95,
    ...opts?.gateExtras,
  });

  let state: BraveProviderState;
  if (!configured) {
    state = "NOT_CONFIGURED";
  } else if (!gate.allowed) {
    state = "SECURITY_BLOCKED";
  } else if (!credentialsPresent) {
    state = "MISSING_CREDENTIALS";
  } else if (
    stored.rateLimited &&
    stored.lastFailureAt &&
    Date.now() - Date.parse(stored.lastFailureAt) < RATE_LIMIT_COOLDOWN_MS
  ) {
    state = "RATE_LIMITED";
  } else if (stored.consecutiveFailures >= DEGRADED_AFTER_FAILURES) {
    state = "DEGRADED";
  } else if (
    stored.failureType !== "NONE" &&
    stored.consecutiveFailures > 0 &&
    !stored.lastSuccessAt
  ) {
    state = "FAILED";
  } else if (opts?.inFlight) {
    state = "ACTIVE";
  } else {
    state = "READY";
  }

  const healthOut: BraveProviderHealth = {
    ...stored,
    state,
    configured,
    credentialsPresent,
    securityReady: gate.allowed,
    rateLimited: state === "RATE_LIMITED",
    gateCode: gate.code,
    gateReason: gate.reason,
    updatedAt: new Date().toISOString(),
  };
  await writeJson(HEALTH_PATH, healthOut);
  return { state, health: healthOut, gate, configured, credentialsPresent };
}

export async function noteBraveRequestOutcome(opts: {
  ok: boolean;
  failureType?: BraveFailureType;
  runId?: string;
  remainingQuota?: string;
  resetInfo?: string;
}): Promise<void> {
  const h = await loadBraveProviderHealth();
  const now = new Date().toISOString();
  h.requestCount += 1;
  if (opts.ok) {
    h.successCount += 1;
    h.consecutiveFailures = 0;
    h.lastSuccessAt = now;
    h.failureType = "NONE";
    h.rateLimited = false;
    h.state = "READY";
  } else {
    h.failureCount += 1;
    h.consecutiveFailures += 1;
    h.lastFailureAt = now;
    h.failureType = opts.failureType ?? "PROVIDER_ERROR";
    if (opts.failureType === "RATE_LIMIT") {
      h.rateLimitCount += 1;
      h.rateLimited = true;
      h.state = "RATE_LIMITED";
    } else if (h.consecutiveFailures >= DEGRADED_AFTER_FAILURES) {
      h.state = "DEGRADED";
    } else {
      h.state = "FAILED";
    }
  }
  h.updatedAt = now;
  await writeJson(HEALTH_PATH, h);
  await recordBraveUsage({
    provider: "brave",
    runId: opts.runId,
    timestamp: now,
    outcome: opts.ok
      ? "success"
      : opts.failureType === "RATE_LIMIT"
        ? "rate_limited"
        : opts.failureType === "SECURITY_BLOCKED"
          ? "blocked"
          : "failure",
    failureType: opts.failureType,
    remainingQuota: opts.remainingQuota,
    resetInfo: opts.resetInfo,
  });
}

/** Map adapter error codes → failure type for health. */
export function mapBraveFailureType(code: string): BraveFailureType {
  switch (code) {
    case "MISSING_CREDENTIALS":
      return "MISSING_CREDENTIALS";
    case "SECURITY_BLOCKED":
    case "BRAVE_ACTIVATION_DENIED":
      return "SECURITY_BLOCKED";
    case "AUTHENTICATION_FAILED":
      return "AUTH_FAILURE";
    case "RATE_LIMITED":
      return "RATE_LIMIT";
    case "NETWORK_ERROR":
      return /timeout|aborted|AbortError/i.test(code)
        ? "TIMEOUT"
        : "NETWORK_ERROR";
    case "INVALID_RESPONSE":
      return "INVALID_RESPONSE";
    case "INVALID_QUERY":
    case "QUERY_REJECTED":
      return "QUERY_REJECTED";
    default:
      return "PROVIDER_ERROR";
  }
}
