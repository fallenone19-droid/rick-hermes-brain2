/**
 * Canonical PlatformReadConnector contract — Stage 2 READ ONLY.
 * No publish/spend/campaign mutation.
 */

export const CONNECTION_STATUSES = [
  "CONNECTED",
  "NOT_CONNECTED",
  "AUTH_REQUIRED",
  "TOKEN_EXPIRED",
  "RATE_LIMITED",
  "DEGRADED",
  "ERROR",
  "NOT_SUPPORTED",
];

export const DATA_MODES = ["LIVE", "FIXTURE", "MANUAL", "IMPORT", "UNAVAILABLE"];

export const ERROR_CODES = [
  "AUTH_REQUIRED",
  "TOKEN_EXPIRED",
  "PERMISSION_DENIED",
  "RATE_LIMITED",
  "PROVIDER_ERROR",
  "NETWORK_ERROR",
  "INVALID_RESPONSE",
  "SYNC_TIMEOUT",
  "UNSUPPORTED",
  "LIVE_SYNC_FAILED",
  "CURRENCY_CONVERSION_REQUIRED",
];

/** @typedef {"LIVE"|"FIXTURE"|"MANUAL"|"IMPORT"|"UNAVAILABLE"} DataMode */
/** @typedef {typeof CONNECTION_STATUSES[number]} ConnectionStatus */

/**
 * @typedef {object} SyncRequest
 * @property {string} [periodStart]
 * @property {string} [periodEnd]
 * @property {string} [updatedSince]
 * @property {string} [cursor]
 * @property {number} [backfillDays] 7|30|90 capped
 * @property {boolean} [forceFixture] test only — never live fallback
 * @property {string} [businessId]
 */

/**
 * @typedef {object} SyncError
 * @property {string} code
 * @property {string} message
 * @property {number} [retryAfterSec]
 */

/**
 * @typedef {object} PlatformSyncResult
 * @property {string} platform
 * @property {DataMode} mode
 * @property {string} startedAt
 * @property {string} completedAt
 * @property {number} recordsReceived
 * @property {number} recordsAccepted
 * @property {number} recordsRejected
 * @property {number} recordsDuplicate
 * @property {SyncError[]} errors
 * @property {string} [cursor]
 * @property {string} [nextSyncHint]
 * @property {object[]} [records] normalized records for persist
 */

/**
 * @typedef {object} PlatformAccountIdentity
 * @property {string} platform
 * @property {string} [accountId]
 * @property {string} [displayName]
 * @property {DataMode} mode
 */

/**
 * @typedef {object} PlatformReadConnector
 * @property {string} platform
 * @property {() => Promise<{status: ConnectionStatus, detail?: string, liveConfigured: boolean, liveVerified: boolean}>} getConnectionStatus
 * @property {() => Promise<PlatformAccountIdentity>} getAccountIdentity
 * @property {(input: SyncRequest) => Promise<PlatformSyncResult>} syncMetrics
 * @property {(input: SyncRequest) => Promise<PlatformSyncResult>} [syncContent]
 * @property {(input: SyncRequest) => Promise<PlatformSyncResult>} [syncSales]
 * @property {(input: SyncRequest) => Promise<PlatformSyncResult>} [syncAds]
 */

export function emptySyncResult(platform, mode, startedAt, errors = []) {
  return {
    platform,
    mode,
    startedAt,
    completedAt: new Date().toISOString(),
    recordsReceived: 0,
    recordsAccepted: 0,
    recordsRejected: 0,
    recordsDuplicate: 0,
    errors,
    records: [],
  };
}

export function clampBackfillDays(days) {
  const n = Number(days) || 30;
  if (n <= 7) return 7;
  if (n <= 30) return 30;
  return 90; // hard cap
}

export function periodFromBackfill(days) {
  const d = clampBackfillDays(days);
  const end = new Date();
  const start = new Date(Date.now() - d * 86400000);
  return {
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    backfillDays: d,
  };
}
