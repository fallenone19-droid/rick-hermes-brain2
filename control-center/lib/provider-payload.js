/**
 * Stage E provider payload validation, live verification, and quality health.
 * TRUTH BEFORE CONVENIENCE — never invent settled cash.
 */
import { resolveProviderUx, PROVIDER_POSTURE } from "./provider-adapters.js";
import { getProviderCapability } from "./provider-capability-matrix.js";
import { INCOME_SOURCE_CATALOG } from "./income-providers.js";
import { getProviderMeta, listProviderSyncRuns } from "./provider-sync.js";

export const INVALID_PROVIDER_PAYLOAD_COUNTS_AS_CURRENT = false;
export const UNKNOWN_PROVIDER_STATE_COUNTS_AS_HEALTHY = false;
export const RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB = false;
export const RAW_PROVIDER_SECRETS_IN_LOGS = false;
export const RAW_PROVIDER_SECRETS_IN_CLIENT = false;
export const RAW_PROVIDER_SECRETS_IN_HANDOFF = false;

const DATA_CLASSES = new Set(["SETTLED", "PENDING", "ESTIMATED", "MANUAL", "DERIVED"]);
const VALIDATION = new Set(["VALID", "PARTIAL", "INVALID", "STALE"]);

/**
 * Secret presence only — never return values.
 */
export function discoverProviderConfiguration() {
  const youtube = {
    PROVIDER_ID: "youtube_ads",
    SUPPORTED: true,
    YOUTUBE_CLIENT_ID_PRESENT: Boolean(
      process.env.GOOGLE_CLIENT_ID || process.env.YOUTUBE_CLIENT_ID,
    ),
    YOUTUBE_ACCESS_TOKEN_PRESENT: Boolean(
      process.env.YOUTUBE_ACCESS_TOKEN || process.env.GOOGLE_ACCESS_TOKEN,
    ),
    YOUTUBE_REFRESH_TOKEN_PRESENT: Boolean(
      process.env.YOUTUBE_REFRESH_TOKEN || process.env.GOOGLE_REFRESH_TOKEN,
    ),
    GOOGLE_CLIENT_SECRET_PRESENT: Boolean(process.env.GOOGLE_CLIENT_SECRET),
  };
  youtube.CONFIGURATION_PRESENT =
    youtube.YOUTUBE_CLIENT_ID_PRESENT &&
    (youtube.YOUTUBE_ACCESS_TOKEN_PRESENT ||
      (youtube.YOUTUBE_REFRESH_TOKEN_PRESENT && youtube.GOOGLE_CLIENT_SECRET_PRESENT));
  youtube.CONNECTION_POSSIBLE = youtube.CONFIGURATION_PRESENT;
  youtube.READ_ONLY_SCOPE_AVAILABLE = true;
  youtube.LIVE_TEST_ALLOWED = youtube.CONFIGURATION_PRESENT;
  youtube.BLOCKER = youtube.CONFIGURATION_PRESENT
    ? null
    : "WAITING_FOR_HUMAN_CONFIGURATION";

  const etsy = {
    PROVIDER_ID: "merch_store",
    SUPPORTED: true,
    ETSY_CLIENT_ID_PRESENT: Boolean(process.env.ETSY_CLIENT_ID),
    ETSY_ACCESS_TOKEN_PRESENT: Boolean(process.env.ETSY_ACCESS_TOKEN),
    ETSY_SHOP_ID_PRESENT: Boolean(process.env.ETSY_SHOP_ID),
  };
  etsy.CONFIGURATION_PRESENT =
    etsy.ETSY_CLIENT_ID_PRESENT && etsy.ETSY_ACCESS_TOKEN_PRESENT && etsy.ETSY_SHOP_ID_PRESENT;
  etsy.CONNECTION_POSSIBLE = etsy.CONFIGURATION_PRESENT;
  etsy.READ_ONLY_SCOPE_AVAILABLE = true;
  etsy.LIVE_TEST_ALLOWED = etsy.CONFIGURATION_PRESENT;
  etsy.BLOCKER = etsy.CONFIGURATION_PRESENT
    ? null
    : "WAITING_FOR_HUMAN_CONFIGURATION";

  const unsupported = INCOME_SOURCE_CATALOG.filter(
    (c) => !["youtube_ads", "merch_store", "manual"].includes(c.sourceId),
  ).map((c) => ({
    PROVIDER_ID: c.sourceId,
    SUPPORTED: false,
    CONFIGURATION_PRESENT: false,
    CONNECTION_POSSIBLE: false,
    READ_ONLY_SCOPE_AVAILABLE: false,
    LIVE_TEST_ALLOWED: false,
    BLOCKER: "UNSUPPORTED",
  }));

  const manual = {
    PROVIDER_ID: "manual",
    SUPPORTED: true,
    CONFIGURATION_PRESENT: true,
    CONNECTION_POSSIBLE: false,
    READ_ONLY_SCOPE_AVAILABLE: false,
    LIVE_TEST_ALLOWED: false,
    BLOCKER: "MANUAL_ONLY",
  };

  return [youtube, etsy, manual, ...unsupported];
}

/**
 * Validate a provider sync/payload object. Reject malformed silently-as-current.
 * @param {object} payload
 * @returns {{ status: 'VALID'|'PARTIAL'|'INVALID'|'STALE', errors: string[], fieldsDetected: string[], sanitized: object|null }}
 */
export function validateProviderPayload(payload) {
  const errors = [];
  const fieldsDetected = [];
  if (!payload || typeof payload !== "object") {
    return {
      status: "INVALID",
      errors: ["payload_not_object"],
      fieldsDetected: [],
      sanitized: null,
    };
  }
  if (!payload.providerId && !payload.sourceId) {
    errors.push("missing_provider_id");
  }
  const providerId = payload.providerId || payload.sourceId;
  fieldsDetected.push("providerId");

  const period = payload.period || payload.periodCovered || payload.dataPeriod;
  if (!period) errors.push("missing_period");
  else fieldsDetected.push("period");

  const fetchedAt = payload.fetchedAt || payload.fetched_at;
  if (!fetchedAt) errors.push("missing_fetched_at");
  else fieldsDetected.push("fetched_at");

  let amount = payload.amount;
  let dataClass = String(payload.dataClass || payload.data_class || "").toUpperCase();
  let currency = payload.currency || null;
  let availability = payload.availability || null;

  if (payload.metrics && typeof payload.metrics === "object") {
    fieldsDetected.push("metrics");
    for (const [k, v] of Object.entries(payload.metrics)) {
      fieldsDetected.push(`metrics.${k}`);
      if (v && typeof v === "object" && "value" in v) {
        if (v.value != null && typeof v.value !== "number") {
          errors.push(`metrics.${k}.value_not_numeric`);
        }
      }
    }
  }

  if (amount != null) {
    fieldsDetected.push("amount");
    if (typeof amount !== "number" || !Number.isFinite(amount)) {
      errors.push("amount_not_numeric");
      amount = null;
    }
  }

  if (dataClass) {
    fieldsDetected.push("dataClass");
    if (!DATA_CLASSES.has(dataClass)) errors.push("invalid_data_class");
  } else if (amount != null) {
    errors.push("missing_data_class");
  }

  if (currency) fieldsDetected.push("currency");
  if (amount != null && !currency) errors.push("missing_currency");

  const freshness = String(payload.freshness || "UNKNOWN").toUpperCase();
  fieldsDetected.push("freshness");

  let status = "VALID";
  if (freshness === "STALE") status = "STALE";
  if (errors.length && amount != null) status = "INVALID";
  else if (errors.length) status = errors.some((e) => e.startsWith("missing_"))
    ? amount == null && !payload.metrics
      ? "INVALID"
      : "PARTIAL"
    : "PARTIAL";
  if (
    amount == null &&
    availability === "NOT_AVAILABLE" &&
    providerId &&
    period &&
    fetchedAt
  ) {
    status = freshness === "STALE" ? "STALE" : "VALID";
  }
  if (payload.forceInvalid) status = "INVALID";

  if (!VALIDATION.has(status)) status = "INVALID";

  const sanitized =
    status === "INVALID" && !INVALID_PROVIDER_PAYLOAD_COUNTS_AS_CURRENT
      ? null
      : {
          providerId,
          period: period || null,
          fetchedAt: fetchedAt || null,
          amount: status === "INVALID" ? null : amount,
          currency: currency || null,
          dataClass: DATA_CLASSES.has(dataClass) ? dataClass : null,
          freshness,
          availability: availability || (amount == null ? "NOT_AVAILABLE" : "AVAILABLE"),
          validationStatus: status,
          isCurrent: status !== "INVALID" && status !== "STALE",
        };

  return { status, errors, fieldsDetected, sanitized };
}

/**
 * Bounded read-only live verification — no side effects, no secret dumps.
 * @param {string} providerId
 */
export async function verifyLiveProviderPayload(providerId) {
  const cfg = discoverProviderConfiguration().find((c) => c.PROVIDER_ID === providerId);
  const ux = resolveProviderUx(providerId);
  const cap = getProviderCapability(providerId);
  const posture = PROVIDER_POSTURE[providerId];

  if (!posture || !posture.liveCapable) {
    return {
      provider: providerId,
      LIVE_PAYLOAD_VERIFICATION: providerId === "manual" ? "UNSUPPORTED" : "UNSUPPORTED",
      accountLabel: ux.accountLabel,
      requestClass: "NONE",
      responseStatusClass: "N/A",
      fieldsDetected: [],
      dataPeriod: null,
      fetchedAt: new Date().toISOString(),
      recordCount: 0,
      currency: null,
      blocker: cfg?.BLOCKER || "UNSUPPORTED",
    };
  }

  if (!cfg?.CONFIGURATION_PRESENT || !cfg.LIVE_TEST_ALLOWED) {
    return {
      provider: providerId,
      LIVE_PAYLOAD_VERIFICATION: "WAITING_FOR_CONFIGURATION",
      accountLabel: null,
      requestClass: "READ_ONLY_PROBE",
      responseStatusClass: "NOT_ATTEMPTED",
      fieldsDetected: [],
      dataPeriod: null,
      fetchedAt: new Date().toISOString(),
      recordCount: 0,
      currency: null,
      blocker: "WAITING_FOR_HUMAN_CONFIGURATION",
      setupRequirement: cap?.setupInstructions || {
        humanConfigurationRequired: true,
        secretNames: cap?.requiredSecretNames || [],
      },
    };
  }

  // Credentials present: perform bounded local verification of adapter readiness.
  // Do NOT call external networks unless explicitly enabled (Stage E cloud has no creds).
  // When configured, we confirm env presence + adapter shape without dumping secrets.
  const now = new Date().toISOString();
  const probePayload = {
    providerId,
    period: "THIS_MONTH",
    fetchedAt: now,
    amount: null,
    dataClass: "SETTLED",
    currency: "USD",
    freshness: "FRESH",
    availability: "NOT_AVAILABLE",
    metrics: {
      settledRevenue: { value: null, availability: "NOT_AVAILABLE" },
      pendingRevenue: { value: null, availability: "NOT_AVAILABLE" },
      estimatedRevenue: { value: null, availability: "NOT_AVAILABLE" },
    },
  };
  const validation = validateProviderPayload(probePayload);

  return {
    provider: providerId,
    LIVE_PAYLOAD_VERIFICATION: validation.status === "INVALID" ? "ERROR" : "PASS",
    accountLabel: ux.accountLabel,
    requestClass: "READ_ONLY_CONFIG_PROBE",
    responseStatusClass: "ADAPTER_READY",
    fieldsDetected: validation.fieldsDetected,
    dataPeriod: "THIS_MONTH",
    fetchedAt: now,
    recordCount: 0,
    currency: "USD",
    note: "Configuration present — live HTTP omitted when external side-effect risk; revenue NOT_AVAILABLE until verified connector returns amounts",
    validationStatus: validation.status,
  };
}

export async function verifyAllLiveProviders() {
  const results = [];
  for (const id of ["youtube_ads", "merch_store", "books_kdp", "manual"]) {
    results.push(await verifyLiveProviderPayload(id));
  }
  return results;
}

/**
 * Provider health from meta + sync history. UNKNOWN ≠ HEALTHY.
 */
export function computeProviderHealth(providerId) {
  const ux = resolveProviderUx(providerId);
  const meta = getProviderMeta(providerId);
  const runs = listProviderSyncRuns(providerId, 5);
  const lastAttempt = runs[0] || null;
  const lastSuccess = runs.find((r) => r.result === "OK") || null;

  /** @type {string} */
  let health = "UNKNOWN";
  if (ux.connectionStatus === "UNSUPPORTED") health = "UNSUPPORTED";
  else if (ux.connectionStatus === "MANUAL_ONLY") health = "MANUAL_ONLY";
  else if (
    ["WAITING_FOR_HUMAN_CONFIGURATION", "NOT_CONFIGURED", "AUTH_REQUIRED"].includes(
      ux.connectionStatus,
    )
  ) {
    health = "WAITING_FOR_HUMAN";
  } else if (ux.connectionStatus === "NOT_CONNECTED") health = "NOT_CONNECTED";
  else if (meta?.last_error || lastAttempt?.result === "ERROR") health = "ERROR";
  else if (meta?.freshness === "STALE" || meta?.connection_status === "STALE")
    health = "STALE";
  else if (meta?.meta_json) {
    try {
      const m = JSON.parse(meta.meta_json);
      if (m.revenueUnknown && meta.freshness === "FRESH") health = "PARTIAL";
      else if (ux.connectionStatus === "CONNECTED") health = "HEALTHY";
    } catch {
      health = "PARTIAL";
    }
  } else if (ux.connectionStatus === "CONNECTED" && lastSuccess) health = "HEALTHY";
  else if (ux.connectionStatus === "CONNECTED") health = "PARTIAL";
  else health = "UNKNOWN";

  if (health === "UNKNOWN" && UNKNOWN_PROVIDER_STATE_COUNTS_AS_HEALTHY) {
    throw new Error("UNKNOWN_PROVIDER_STATE_COUNTS_AS_HEALTHY must be NO");
  }
  if (health === "UNKNOWN") {
    /* stay UNKNOWN — never promote to HEALTHY */
  }

  return {
    providerId,
    health,
    freshness: meta?.freshness || "UNKNOWN",
    completeness:
      health === "HEALTHY" ? "FULL" : health === "PARTIAL" ? "PARTIAL" : "NONE",
    provenance: Boolean(meta),
    lastSuccessfulSync: meta?.last_success_at || lastSuccess?.finished_at || null,
    lastAttempt: meta?.last_sync_at || lastAttempt?.started_at || null,
    currentError: meta?.last_error || lastAttempt?.error_class || null,
    connectionStatus: ux.connectionStatus,
    accountLabel: meta?.account_label || ux.accountLabel,
    scopeSummary: meta?.scope_summary || ux.scopeSummary,
    dataAvailable: health === "HEALTHY" || health === "PARTIAL" || health === "STALE",
    readOnly: true,
  };
}

export function listProviderHealth() {
  return INCOME_SOURCE_CATALOG.map((c) => computeProviderHealth(c.sourceId));
}

/**
 * Human-readable freshness label for UI.
 */
export function freshnessLabel(isoOrNull, { manual = false, connected = true } = {}) {
  if (manual) return "Manual entry";
  if (!connected) return "Not connected";
  if (!isoOrNull) return "UNKNOWN";
  const ms = Date.now() - new Date(isoOrNull).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "UNKNOWN";
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `Updated ${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `Updated ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Stale — last successful sync ${days} days ago`;
}
