/**
 * KDP import path — CSV/TSV only. Source = IMPORT (never LIVE API).
 */
import { emptySyncResult } from "./types.js";

/**
 * Parse a simple KDP royalty/sales export CSV/TSV.
 * Expected headers (flexible): Date, Title, ASIN/ISBN, Marketplace, Units, Royalty/Revenue
 */
export function parseKdpImport(text) {
  const raw = String(text || "").trim();
  if (!raw) return { rows: [], errors: [{ code: "INVALID_RESPONSE", message: "Empty import" }] };

  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  const delim = lines[0].includes("\t") ? "\t" : ",";
  const headers = lines[0].split(delim).map((h) => h.trim().toLowerCase());
  const idx = (names) => headers.findIndex((h) => names.some((n) => h.includes(n)));

  const iDate = idx(["date", "period"]);
  const iTitle = idx(["title", "book"]);
  const iAsin = idx(["asin", "isbn", "sku"]);
  const iMarket = idx(["marketplace", "market"]);
  const iUnits = idx(["units", "sold"]);
  const iRev = idx(["royalty", "revenue", "earnings"]);

  const rows = [];
  const errors = [];
  const seen = new Set();

  for (let li = 1; li < lines.length; li++) {
    const cols = lines[li].split(delim).map((c) => c.trim().replace(/^"|"$/g, ""));
    const asin = iAsin >= 0 ? cols[iAsin] : "";
    const date = iDate >= 0 ? cols[iDate] : "";
    const market = iMarket >= 0 ? cols[iMarket] : "US";
    const key = `${asin}|${date}|${market}`;
    if (seen.has(key)) {
      errors.push({ code: "DUPLICATE", message: `duplicate row ${key}` });
      continue;
    }
    seen.add(key);

    const units = iUnits >= 0 && cols[iUnits] !== "" ? Number(cols[iUnits]) : null;
    const revRaw = iRev >= 0 && cols[iRev] !== "" ? Number(String(cols[iRev]).replace(/[^0-9.-]/g, "")) : null;
    if (revRaw != null && Number.isNaN(revRaw)) {
      errors.push({ code: "INVALID_RESPONSE", message: `bad revenue line ${li + 1}` });
      continue;
    }
    if (!asin && !cols[iTitle >= 0 ? iTitle : 0]) {
      errors.push({ code: "INVALID_RESPONSE", message: `missing book identity line ${li + 1}` });
      continue;
    }

    const revenueCents = revRaw != null ? Math.round(revRaw * 100) : null;
    rows.push({
      kind: "import_row",
      sourceRecordId: key,
      date: (date || new Date().toISOString()).slice(0, 10),
      orders: units != null ? 1 : null,
      units,
      revenueCents,
      feesCents: null,
      fulfillmentCents: null,
      refundsCents: 0,
      currency: "USD",
      productId: asin || undefined,
      title: iTitle >= 0 ? cols[iTitle] : undefined,
      marketplace: market,
      sourceRef: `cd:kdp:import:${key}`,
      upstreamEndpoint: "import://kdp/csv",
    });
  }

  return { rows, errors };
}

export function createKdpConnector() {
  return {
    platform: "KDP",

    async getConnectionStatus() {
      return {
        status: "NOT_SUPPORTED",
        detail: "KDP is import-based (CSV/TSV) — no live API",
        liveConfigured: false,
        liveVerified: false,
        importSupported: true,
      };
    },

    async getAccountIdentity() {
      return { platform: "KDP", mode: "IMPORT", displayName: "KDP Import" };
    },

    async syncMetrics(input = {}) {
      const startedAt = new Date().toISOString();
      if (input.forceFixture || input.importText) {
        const sample =
          input.importText ||
          [
            "Date,Title,ASIN,Marketplace,Units,Royalty",
            "2026-08-01,Fixture Book One,B0FIXTURE01,US,12,48.00",
            "2026-08-15,Fixture Book One,B0FIXTURE01,US,5,20.00",
            "2026-08-15,Fixture Book One,B0FIXTURE01,US,5,20.00", // duplicate
          ].join("\n");
        const { rows, errors } = parseKdpImport(sample);
        const dupes = errors.filter((e) => e.code === "DUPLICATE").length;
        return {
          ...emptySyncResult("KDP", "IMPORT", startedAt, errors.filter((e) => e.code !== "DUPLICATE")),
          recordsReceived: rows.length + dupes,
          recordsAccepted: rows.length,
          recordsDuplicate: dupes,
          records: rows,
        };
      }
      return emptySyncResult("KDP", "UNAVAILABLE", startedAt, [
        { code: "UNSUPPORTED", message: "Provide importText CSV/TSV — no live KDP API" },
      ]);
    },

    async syncSales(input) {
      return this.syncMetrics(input);
    },
  };
}
