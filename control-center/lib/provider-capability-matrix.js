/**
 * Stage D provider capability matrix — durable, honest, no invented APIs.
 */
import {
  PROVIDER_POSTURE,
  resolveProviderUx,
  INCOME_PROVIDER_WRITE_AUTHORITY,
  LIVE_SPEND_EXECUTION,
  LIVE_PUBLISH_EXECUTION,
} from "./provider-adapters.js";
import { INCOME_SOURCE_CATALOG } from "./income-providers.js";

export const PROVIDER_SYNC_WRITE_ACTIONS = false;
export const FINANCIAL_DATA_PROVENANCE = true;
export const MANUAL_COUNTS_AS_PROVIDER_VERIFIED = false;
export { INCOME_PROVIDER_WRITE_AUTHORITY, LIVE_SPEND_EXECUTION, LIVE_PUBLISH_EXECUTION };

/** @typedef {'CONNECTED'|'NOT_CONNECTED'|'WAITING_FOR_HUMAN_CONFIGURATION'|'NOT_CONFIGURED'|'UNSUPPORTED'|'MANUAL_ONLY'|'ERROR'|'AUTH_REQUIRED'|'SYNCING'} MatrixStatus */

/**
 * Static capability declarations — only claim what this repo implements.
 */
const CAPABILITY_DEFS = {
  youtube_ads: {
    providerCategory: "ads",
    readOnlyApiSupported: true,
    connectionMethod: "ENV_OAUTH_PRESENCE",
    requiredSecretNames: [
      "GOOGLE_CLIENT_ID|YOUTUBE_CLIENT_ID",
      "YOUTUBE_ACCESS_TOKEN|GOOGLE_ACCESS_TOKEN (or refresh+GOOGLE_CLIENT_SECRET)",
    ],
    requiredScopes: ["youtube.readonly", "yt-analytics.readonly"],
    revenueSupported: false, // Analytics may expose views; AdSense revenue not implemented in-repo
    analyticsSupported: true,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: true,
    manualFallbackAvailable: true,
  },
  books_kdp: {
    providerCategory: "digital",
    readOnlyApiSupported: false,
    connectionMethod: "NONE",
    requiredSecretNames: [],
    requiredScopes: [],
    revenueSupported: false,
    analyticsSupported: false,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: false,
    manualFallbackAvailable: true,
  },
  affiliate: {
    providerCategory: "affiliate",
    readOnlyApiSupported: false,
    connectionMethod: "NONE",
    requiredSecretNames: [],
    requiredScopes: [],
    revenueSupported: false,
    analyticsSupported: false,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: false,
    manualFallbackAvailable: true,
  },
  merch_store: {
    providerCategory: "store",
    readOnlyApiSupported: true,
    connectionMethod: "ENV_OAUTH_PRESENCE",
    requiredSecretNames: ["ETSY_CLIENT_ID", "ETSY_ACCESS_TOKEN", "ETSY_SHOP_ID"],
    requiredScopes: ["shops_r", "transactions_r"],
    revenueSupported: true, // receipts read when configured — amounts only if API returns them
    analyticsSupported: true,
    expenseSupported: false,
    pendingRevenueSupported: true,
    currencySupport: ["USD"],
    liveSyncAvailable: true,
    manualFallbackAvailable: true,
  },
  creator_brand: {
    providerCategory: "brand",
    readOnlyApiSupported: false,
    connectionMethod: "NONE",
    requiredSecretNames: [],
    requiredScopes: [],
    revenueSupported: false,
    analyticsSupported: false,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: false,
    manualFallbackAvailable: true,
  },
  websites: {
    providerCategory: "web",
    readOnlyApiSupported: false,
    connectionMethod: "NONE",
    requiredSecretNames: [],
    requiredScopes: [],
    revenueSupported: false,
    analyticsSupported: false,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: false,
    manualFallbackAvailable: true,
  },
  sponsorships: {
    providerCategory: "sponsor",
    readOnlyApiSupported: false,
    connectionMethod: "NONE",
    requiredSecretNames: [],
    requiredScopes: [],
    revenueSupported: false,
    analyticsSupported: false,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: false,
    manualFallbackAvailable: true,
  },
  digital_products: {
    providerCategory: "digital",
    readOnlyApiSupported: false,
    connectionMethod: "NONE",
    requiredSecretNames: [],
    requiredScopes: [],
    revenueSupported: false,
    analyticsSupported: false,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: false,
    manualFallbackAvailable: true,
  },
  manual: {
    providerCategory: "manual",
    readOnlyApiSupported: false,
    connectionMethod: "MANUAL_FORM",
    requiredSecretNames: [],
    requiredScopes: [],
    revenueSupported: false,
    analyticsSupported: false,
    expenseSupported: false,
    pendingRevenueSupported: false,
    currencySupport: ["USD"],
    liveSyncAvailable: false,
    manualFallbackAvailable: true,
  },
};

/**
 * @returns {Array<object>}
 */
export function buildProviderCapabilityMatrix() {
  return INCOME_SOURCE_CATALOG.map((c) => {
    const def = CAPABILITY_DEFS[c.sourceId] || {
      providerCategory: c.sourceType,
      readOnlyApiSupported: false,
      connectionMethod: "NONE",
      requiredSecretNames: [],
      requiredScopes: [],
      revenueSupported: false,
      analyticsSupported: false,
      expenseSupported: false,
      pendingRevenueSupported: false,
      currencySupport: ["USD"],
      liveSyncAvailable: false,
      manualFallbackAvailable: true,
    };
    const ux = resolveProviderUx(c.sourceId);
    const posture = PROVIDER_POSTURE[c.sourceId];
    /** @type {MatrixStatus} */
    let status = ux.connectionStatus;
    if (status === "SYNCING") status = "NOT_CONNECTED";
    return {
      providerId: c.sourceId,
      providerName: c.sourceName,
      providerCategory: def.providerCategory,
      supported: Boolean(posture?.liveCapable || def.manualFallbackAvailable),
      readOnlyApiSupported: def.readOnlyApiSupported,
      connectionMethod: def.connectionMethod,
      requiredSecretNames: def.requiredSecretNames,
      requiredScopes: def.requiredScopes,
      revenueSupported: def.revenueSupported,
      expenseSupported: def.expenseSupported,
      pendingRevenueSupported: def.pendingRevenueSupported,
      currencySupport: def.currencySupport,
      liveSyncAvailable: def.liveSyncAvailable && Boolean(ux.actions?.syncNow),
      analyticsSupported: def.analyticsSupported && Boolean(ux.actions?.syncNow),
      manualFallbackAvailable: def.manualFallbackAvailable,
      status,
      accountLabel: ux.accountLabel,
      scopeSummary: ux.scopeSummary,
      connectionNote: ux.connectionNote,
      actions: ux.actions,
      setupInstructions:
        status === "WAITING_FOR_HUMAN_CONFIGURATION" || status === "NOT_CONFIGURED"
          ? {
              humanConfigurationRequired: true,
              secretNames: def.requiredSecretNames,
              note: "Configure via approved environment/secret mechanisms — do not paste secrets into chat",
            }
          : null,
    };
  });
}

export function getProviderCapability(providerId) {
  return buildProviderCapabilityMatrix().find((p) => p.providerId === providerId) || null;
}

export function matrixCounts() {
  const rows = buildProviderCapabilityMatrix();
  return {
    connected: rows.filter((r) => r.status === "CONNECTED").length,
    waiting: rows.filter((r) =>
      ["WAITING_FOR_HUMAN_CONFIGURATION", "AUTH_REQUIRED", "NOT_CONFIGURED"].includes(r.status),
    ).length,
    unsupported: rows.filter((r) =>
      ["UNSUPPORTED", "MANUAL_ONLY"].includes(r.status),
    ).length,
    total: rows.length,
  };
}
