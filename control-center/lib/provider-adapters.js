/**
 * Stage C income provider adapters — read-only framework.
 * No invented APIs. No spend/publish. No raw secrets in CC state.
 */
export const INCOME_PROVIDER_WRITE_AUTHORITY = false;
export const RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB = false;
export const RAW_PROVIDER_SECRETS_IN_LOGS = false;
export const RAW_PROVIDER_SECRETS_IN_CLIENT = false;
export const UNVERIFIED_CURRENCY_CONVERSION_ALLOWED = false;
export const STALE_PROVIDER_DATA_MARKED_STALE = true;
export const LIVE_SPEND_EXECUTION = false;
export const LIVE_PUBLISH_EXECUTION = false;

/** @typedef {'CONNECTED'|'NOT_CONNECTED'|'NOT_CONFIGURED'|'AUTH_REQUIRED'|'SYNCING'|'ERROR'|'UNSUPPORTED'|'MANUAL_ONLY'|'WAITING_FOR_HUMAN_CONFIGURATION'} ProviderUxStatus */

/**
 * Classify each catalog source for Stage C honesty.
 * @type {Record<string, { posture: string, liveCapable: boolean, note: string }>}
 */
export const PROVIDER_POSTURE = {
  youtube_ads: {
    posture: "READ_ONLY_ADAPTER",
    liveCapable: true,
    note: "YouTube Analytics read-only when Google/YouTube OAuth tokens present; revenue unknown unless provider returns it",
  },
  books_kdp: {
    posture: "IMPORT_OR_MANUAL",
    liveCapable: false,
    note: "No live KDP Retail API in repo — MANUAL TRACKING AVAILABLE / CSV import future",
  },
  affiliate: {
    posture: "MANUAL_ONLY",
    liveCapable: false,
    note: "NO SUPPORTED LIVE CONNECTION — MANUAL TRACKING AVAILABLE",
  },
  merch_store: {
    posture: "READ_ONLY_ADAPTER",
    liveCapable: true,
    note: "Etsy-like store read-only when ETSY_* credentials present; otherwise NOT_CONFIGURED",
  },
  creator_brand: {
    posture: "MANUAL_ONLY",
    liveCapable: false,
    note: "NO SUPPORTED LIVE CONNECTION — MANUAL TRACKING AVAILABLE",
  },
  websites: {
    posture: "MANUAL_ONLY",
    liveCapable: false,
    note: "NO SUPPORTED LIVE CONNECTION — MANUAL TRACKING AVAILABLE",
  },
  sponsorships: {
    posture: "MANUAL_ONLY",
    liveCapable: false,
    note: "NO SUPPORTED LIVE CONNECTION — MANUAL TRACKING AVAILABLE",
  },
  digital_products: {
    posture: "MANUAL_ONLY",
    liveCapable: false,
    note: "NO SUPPORTED LIVE CONNECTION — MANUAL TRACKING AVAILABLE",
  },
  manual: {
    posture: "MANUAL_ONLY",
    liveCapable: false,
    note: "MANUAL entry form — not provider-verified",
  },
};

function youtubeCredsPresent() {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.YOUTUBE_CLIENT_ID || "";
  const access = process.env.YOUTUBE_ACCESS_TOKEN || process.env.GOOGLE_ACCESS_TOKEN || "";
  const refresh = process.env.YOUTUBE_REFRESH_TOKEN || process.env.GOOGLE_REFRESH_TOKEN || "";
  const secret = process.env.GOOGLE_CLIENT_SECRET || "";
  return {
    hasClient: Boolean(clientId),
    hasToken: Boolean(access || (refresh && secret)),
    // never return secret values
  };
}

function etsyCredsPresent() {
  const id = process.env.ETSY_CLIENT_ID || "";
  const token = process.env.ETSY_ACCESS_TOKEN || "";
  const shop = process.env.ETSY_SHOP_ID || "";
  return { hasClient: Boolean(id), hasToken: Boolean(token), hasShop: Boolean(shop) };
}

/**
 * Resolve UX connection status without calling external APIs.
 * @param {string} sourceId
 * @returns {{ connectionStatus: ProviderUxStatus, configured: boolean, adapterReady: boolean, accountLabel: string|null, scopeSummary: string, actions: object, connectionNote: string }}
 */
export function resolveProviderUx(sourceId) {
  const posture = PROVIDER_POSTURE[sourceId];
  if (!posture) {
    return {
      connectionStatus: "UNSUPPORTED",
      configured: false,
      adapterReady: false,
      accountLabel: null,
      scopeSummary: "",
      actions: { connect: false, reconnect: false, syncNow: false, viewDetails: true },
      connectionNote: "UNSUPPORTED provider",
    };
  }

  if (sourceId === "manual") {
    return {
      connectionStatus: "MANUAL_ONLY",
      configured: true,
      adapterReady: true,
      accountLabel: "Manual ledger",
      scopeSummary: "manual entry only",
      actions: { connect: false, reconnect: false, syncNow: false, viewDetails: true, addEntry: true },
      connectionNote: posture.note,
    };
  }

  if (posture.posture === "MANUAL_ONLY" || posture.posture === "IMPORT_OR_MANUAL") {
    return {
      connectionStatus: sourceId === "books_kdp" ? "UNSUPPORTED" : "MANUAL_ONLY",
      configured: false,
      adapterReady: false,
      accountLabel: null,
      scopeSummary: "no live write; manual tracking available",
      actions: {
        connect: false,
        reconnect: false,
        syncNow: false,
        viewDetails: true,
        addEntry: true,
      },
      connectionNote:
        sourceId === "books_kdp"
          ? "NO SUPPORTED LIVE CONNECTION — MANUAL TRACKING AVAILABLE (KDP CSV import not wired in CC)"
          : posture.note,
    };
  }

  if (sourceId === "youtube_ads") {
    const c = youtubeCredsPresent();
    if (!c.hasClient) {
      return {
        connectionStatus: "WAITING_FOR_HUMAN_CONFIGURATION",
        configured: false,
        adapterReady: true,
        accountLabel: null,
        scopeSummary: "youtube.readonly + yt-analytics.readonly (planned)",
        actions: { connect: false, reconnect: false, syncNow: false, viewDetails: true },
        connectionNote:
          "PROVIDER NOT CONFIGURED — set Google/YouTube OAuth in process env (never paste secrets in chat)",
      };
    }
    if (!c.hasToken) {
      return {
        connectionStatus: "AUTH_REQUIRED",
        configured: true,
        adapterReady: true,
        accountLabel: "YouTube (client configured)",
        scopeSummary: "read analytics / read revenue if API returns it",
        actions: { connect: false, reconnect: false, syncNow: false, viewDetails: true },
        connectionNote: "PROVIDER AUTHORIZATION REQUIRED — OAuth tokens missing",
      };
    }
    return {
      connectionStatus: "CONNECTED",
      configured: true,
      adapterReady: true,
      accountLabel: "YouTube (env-linked)",
      scopeSummary: "READ analytics · NO publish/upload",
      actions: { connect: false, reconnect: false, syncNow: true, viewDetails: true },
      connectionNote: "Credentials present — Sync Now is read-only; revenue may remain UNKNOWN",
    };
  }

  if (sourceId === "merch_store") {
    const c = etsyCredsPresent();
    if (!c.hasClient) {
      return {
        connectionStatus: "WAITING_FOR_HUMAN_CONFIGURATION",
        configured: false,
        adapterReady: true,
        accountLabel: null,
        scopeSummary: "etsy shop/receipts read-only (planned)",
        actions: { connect: false, reconnect: false, syncNow: false, viewDetails: true },
        connectionNote:
          "PROVIDER NOT CONFIGURED — ETSY_* credentials not in process env",
      };
    }
    if (!c.hasToken || !c.hasShop) {
      return {
        connectionStatus: "AUTH_REQUIRED",
        configured: true,
        adapterReady: true,
        accountLabel: "Store (client configured)",
        scopeSummary: "read receipts · NO listing mutation",
        actions: { connect: false, reconnect: false, syncNow: false, viewDetails: true },
        connectionNote: c.hasShop
          ? "PROVIDER AUTHORIZATION REQUIRED"
          : "ETSY_SHOP_ID required before Sync Now can read this shop",
      };
    }
    return {
      connectionStatus: "CONNECTED",
      configured: true,
      adapterReady: true,
      accountLabel: "Store (env-linked)",
      scopeSummary: "READ receipts · NO ads purchase",
      actions: { connect: false, reconnect: false, syncNow: true, viewDetails: true },
      connectionNote: "Credentials present — Sync Now is read-only",
    };
  }

  return {
    connectionStatus: "UNSUPPORTED",
    configured: false,
    adapterReady: false,
    accountLabel: null,
    scopeSummary: "",
    actions: { connect: false, reconnect: false, syncNow: false, viewDetails: true },
    connectionNote: posture.note,
  };
}

/**
 * Deterministic fixture sync for tests — never used as production ACTUAL unless
 * RICK_CC_PROVIDER_FIXTURE=1 and explicitly marked DEMO / estimated.
 */
export function fixtureSyncResult(sourceId) {
  return {
    sourceId,
    result: "OK",
    recordsReceived: 1,
    periodCovered: "fixture",
    // Revenue intentionally unknown — do not invent settled cash
    actualSettled: null,
    pending: null,
    estimated: null,
    expenses: null,
    isDemo: true,
    freshness: "FRESH",
    note: "DEMO DATA / fixture — not production settled revenue",
  };
}
