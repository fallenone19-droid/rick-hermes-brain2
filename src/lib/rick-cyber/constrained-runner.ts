/**
 * Centralized constrained child-process / env runner for future workers.
 * Stage 3: prepare architecture — no full coding engine.
 */

const BLOCKED_ENV_KEYS = [
  "BRAVE_SEARCH_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_ACCESS_KEY_ID",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "DATABASE_URL",
  "POSTGRES_PASSWORD",
  "MYSQL_PASSWORD",
  "RICK_APPROVAL_TOKEN",
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "NPM_TOKEN",
  "DOCKER_PASSWORD",
  "CLOUD_CREDENTIALS",
] as const;

const PROXY_ENV_KEYS = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "NO_PROXY",
  "no_proxy",
] as const;

export type FilteredEnv = {
  env: Record<string, string>;
  stripped: string[];
  proxyPresent: string[];
};

/** Strip secrets from an env map for untrusted workers. */
export function filterWorkerEnv(
  source: NodeJS.ProcessEnv = process.env,
  opts?: { allowKeys?: string[]; stripProxy?: boolean }
): FilteredEnv {
  const allow = new Set((opts?.allowKeys ?? []).map((k) => k.toUpperCase()));
  const stripProxy = opts?.stripProxy !== false;
  const env: Record<string, string> = {};
  const stripped: string[] = [];
  const proxyPresent: string[] = [];

  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    const upper = key.toUpperCase();

    if (PROXY_ENV_KEYS.includes(key as (typeof PROXY_ENV_KEYS)[number])) {
      proxyPresent.push(key);
      if (stripProxy) {
        stripped.push(key);
        continue;
      }
    }

    const blocked = BLOCKED_ENV_KEYS.some((b) => upper === b || upper.includes(b));
    if (blocked && !allow.has(upper)) {
      stripped.push(key);
      continue;
    }

    // Heuristic: *API_KEY / *SECRET / *TOKEN / *PASSWORD
    if (
      !allow.has(upper) &&
      (/(_API_KEY|_SECRET|_TOKEN|_PASSWORD|_CREDENTIAL)$/i.test(key) ||
        /^(API_KEY|SECRET|TOKEN|PASSWORD)$/i.test(key))
    ) {
      stripped.push(key);
      continue;
    }

    env[key] = value;
  }

  return { env, stripped, proxyPresent };
}

export type ConstrainedRunnerPolicy = {
  networkDenyByDefault: true;
  noProviderSecrets: true;
  cpuLimitHint?: number;
  memoryLimitMb?: number;
  timeoutMs: number;
  restrictedFilesystem: true;
};

export const DEFAULT_CONSTRAINED_RUNNER_POLICY: ConstrainedRunnerPolicy = {
  networkDenyByDefault: true,
  noProviderSecrets: true,
  memoryLimitMb: 512,
  timeoutMs: 30_000,
  restrictedFilesystem: true,
};

/**
 * Prepare spawn options for a future isolated worker.
 * Does NOT execute arbitrary commands — architecture only.
 */
export function prepareConstrainedSpawnEnv(opts?: {
  allowKeys?: string[];
  timeoutMs?: number;
}): {
  policy: ConstrainedRunnerPolicy;
  filtered: FilteredEnv;
  note: string;
} {
  const filtered = filterWorkerEnv(process.env, {
    allowKeys: opts?.allowKeys,
    stripProxy: true,
  });
  return {
    policy: {
      ...DEFAULT_CONSTRAINED_RUNNER_POLICY,
      timeoutMs: opts?.timeoutMs ?? DEFAULT_CONSTRAINED_RUNNER_POLICY.timeoutMs,
    },
    filtered,
    note:
      "Future coding/media workers must use this runner. Main Rick process must not spawn untrusted code with full env.",
  };
}

export function auditProxyEnvironment(source: NodeJS.ProcessEnv = process.env): {
  present: string[];
  hasCredentialsInUrl: boolean;
  severity: "INFO" | "WARNING" | "HIGH";
} {
  const present: string[] = [];
  let hasCredentialsInUrl = false;
  for (const key of PROXY_ENV_KEYS) {
    const v = source[key];
    if (v) {
      present.push(key);
      if (/\/\/[^/@:]+:[^/@]+@/.test(v)) hasCredentialsInUrl = true;
    }
  }
  return {
    present,
    hasCredentialsInUrl,
    severity: hasCredentialsInUrl ? "HIGH" : present.length ? "WARNING" : "INFO",
  };
}

export function assertTlsSecure(): {
  ok: boolean;
  findings: string[];
} {
  const findings: string[] = [];
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    findings.push("NODE_TLS_REJECT_UNAUTHORIZED=0 is set — TLS verification disabled");
  }
  return { ok: findings.length === 0, findings };
}
